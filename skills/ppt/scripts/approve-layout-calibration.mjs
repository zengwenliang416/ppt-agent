import { assertNoCanvasRejections } from '../../_shared/scripts/workbench-feedback.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assert, record, hash, rejectCredentials, readJson, optionalJson, readBytes, writeJson, withWriter, runDirectory, failureCode } from '../../_shared/scripts/run-files.mjs';
import { validDecision } from '../../ppt-research/scripts/research.mjs';
import { laterWorkflowLocks } from '../../ppt-content/scripts/narrative-revision-files.mjs';
import { bytesHash } from '../../ppt-imagegen/scripts/images-provider.mjs';
import { calibrationSnapshotInWriter, smokeDirectory, smokeApprovalFile } from '../../ppt-imagegen/scripts/layout-calibration.mjs';
import { assertNoWorkbenchMarks } from '../../_shared/scripts/workbench-feedback.mjs';

const ownFile = fileURLToPath(import.meta.url);
const validatorHash = async () => bytesHash(await readBytes(path.dirname(ownFile), path.basename(ownFile)));

export async function approveLayoutCalibration(workspace, runId, decision, options) {
  rejectCredentials(decision);
  assert(validDecision(decision, 'layout-calibration') && decision.approve_calibration === true, 'explicit-calibration-approval-required');
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    await assertNoCanvasRejections(root);
    await assertNoWorkbenchMarks(root, 'layout');
    const { snapshot, snapshot_hash } = await calibrationSnapshotInWriter(workspace, runId, options);
    assert(decision.snapshot_hash === snapshot_hash, 'stale-calibration-approval');
    assert(snapshot.ready && snapshot.issues.length === 0 && snapshot.pages.every(p => !p.fixture), 'calibration-not-ready');
    const manifest = { schema_version: 1, run_id: runId, preparation_hash: snapshot.preparation_hash,
      snapshot_hash, basis: snapshot.basis, page_ids: snapshot.page_ids,
      pages: snapshot.pages.map(p => ({ page_id: p.page_id, composition_hash: p.composition_hash, manifest_hash: p.manifest_hash,
        composite_hash: p.composite_hash, checks_hash: hash(p.checks) })), issue_count: 0 };
    const lock = { schema_version: 1, run_id: runId, preparation_hash: snapshot.preparation_hash, snapshot_hash,
      basis: snapshot.basis, manifest_hash: hash(manifest), validator_hash: await validatorHash(), approval: decision };
    const old = await optionalJson(root, smokeApprovalFile);
    assert(!old || hash(old) === hash(lock), 'calibration-already-approved');
    if (old) assert(hash(await readJson(root, smokeDirectory + '/layout-smoke-manifest.json')) === hash(manifest), 'invalid-calibration-manifest');
    const versionFile = smokeDirectory + '/manifests/' + hash(manifest) + '.json';
    const saved = await optionalJson(root, versionFile);
    assert(!saved || hash(saved) === hash(manifest), 'invalid-calibration-manifest-history');
    if (old) assert(saved, 'missing-calibration-manifest-history');
    if (!saved) await writeJson(root, versionFile, manifest);
    await writeJson(root, smokeDirectory + '/layout-smoke-manifest.json', manifest);
    await writeJson(root, smokeApprovalFile, lock);
    return { status: 'layout_calibration_approved', calibration_lock_hash: hash(lock), layout_approved: false,
      full_deck_execution_implemented: true, next_step: 'flow-05-full-deck-planning' };
  });
}

export async function validateLayoutCalibration(workspace, runId, options) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, () => validateLayoutCalibrationInWriter(workspace, runId, options));
}

export async function validateLayoutCalibrationInWriter(workspace, runId, options) {
  const root = await runDirectory(workspace, runId);
    const { snapshot, snapshot_hash } = await calibrationSnapshotInWriter(workspace, runId, options);
    const lock = await readJson(root, smokeApprovalFile);
    const manifest = await readJson(root, smokeDirectory + '/layout-smoke-manifest.json');
    assert(snapshot.ready && snapshot.pages.every(p => !p.fixture), 'calibration-not-ready');
    assert(record(lock) && lock.schema_version === 1 && lock.run_id === runId && lock.snapshot_hash === snapshot_hash &&
      lock.preparation_hash === snapshot.preparation_hash && hash(lock.basis) === hash(snapshot.basis) &&
      lock.validator_hash === await validatorHash() && lock.manifest_hash === hash(manifest) &&
      validDecision(lock.approval, 'layout-calibration') && lock.approval.approve_calibration === true &&
      lock.approval.snapshot_hash === snapshot_hash, 'invalid-or-stale-calibration-lock');
    const expected = { schema_version: 1, run_id: runId, preparation_hash: snapshot.preparation_hash,
      snapshot_hash, basis: snapshot.basis, page_ids: snapshot.page_ids,
      pages: snapshot.pages.map(p => ({ page_id: p.page_id, composition_hash: p.composition_hash, manifest_hash: p.manifest_hash,
        composite_hash: p.composite_hash, checks_hash: hash(p.checks) })), issue_count: 0 };
    assert(hash(manifest) === hash(expected), 'invalid-calibration-manifest');
    assert(hash(await readJson(root, smokeDirectory + '/manifests/' + lock.manifest_hash + '.json')) === hash(expected), 'invalid-calibration-manifest-history');
    return { valid: true, stage: 'layout_calibration_approved', calibration_lock_hash: hash(lock), layout_approved: false,
      next_step: 'flow-05-full-deck-planning', full_deck_execution_implemented: true };
}

export async function reopenLayoutCalibration(workspace, runId, decision) {
  rejectCredentials(decision);
  assert(validDecision(decision, 'layout-calibration-reopen'), 'explicit-calibration-reopen-required');
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    for (const file of laterWorkflowLocks) assert(!(await optionalJson(root, file)), 'downstream-calibration-revision-not-supported');
    const old = await readJson(root, smokeApprovalFile);
    assert(record(old) && old.schema_version === 1 && old.run_id === runId && decision.before_lock_hash === hash(old), 'stale-calibration-reopen');
    await writeJson(root, smokeDirectory + '/history/approvals/' + hash(old) + '.json', old);
    // Epoch changes first: an interrupted reopen invalidates the old approval instead of reviving it.
    await writeJson(root, smokeDirectory + '/epoch.json', { schema_version: 1, run_id: runId, previous_approval_hash: hash(old), decision });
    await writeJson(root, smokeApprovalFile, null);
    return { status: 'calibration_review_reopened', previous_lock_hash: hash(old), layout_approved: false };
  });
}

async function main([mode, workspace, runId, inputFile, fontFile, flag]) {
  if (mode === 'validate') { flag = fontFile; fontFile = inputFile; }
  assert(['approve', 'validate', 'reopen'].includes(mode) && workspace && runId && inputFile &&
    (mode === 'reopen' || fontFile) && (flag === undefined || flag === '--fixture'), 'invalid-calibration-approval-command');
  if (mode === 'reopen') {
    const input = await readJson(path.dirname(path.resolve(inputFile)), path.basename(inputFile));
    return reopenLayoutCalibration(workspace, runId, input.decision);
  }
  const options = { font_file: path.resolve(fontFile), node_modules: process.env.PPT_AGENT_NODE_MODULES, fixture: flag === '--fixture' };
  if (mode === 'validate') return validateLayoutCalibration(workspace, runId, options);
  const input = await readJson(path.dirname(path.resolve(inputFile)), path.basename(inputFile));
  return approveLayoutCalibration(workspace, runId, input.decision, options);
}
if (process.argv[1] && path.resolve(process.argv[1]) === ownFile) {
  main(process.argv.slice(2)).then(x => process.stdout.write(JSON.stringify(x, null, 2) + '\n')).catch(e => {
    process.stderr.write(JSON.stringify({ error: failureCode(e) }) + '\n'); process.exitCode = 1;
  });
}
