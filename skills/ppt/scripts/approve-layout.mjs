import { assertNoCanvasRejections } from '../../_shared/scripts/workbench-feedback.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assert, record, hash, rejectCredentials, readJson, readBytes, optionalJson, writeJson, withWriter, runDirectory, failureCode } from '../../_shared/scripts/run-files.mjs';
import { validDecision } from '../../ppt-research/scripts/research.mjs';
import { fullDeckSnapshotInWriter } from '../../ppt-imagegen/scripts/layout-full-review.mjs';
import { bytesHash } from '../../ppt-imagegen/scripts/images-provider.mjs';

export const layoutLockFile = 'imagegen/layout/layout-lock.json';
export const deckChecks = ['style_continuity', 'density_balance', 'narrative_rhythm', 'material_repetition'];
const ownFile = fileURLToPath(import.meta.url);
const validatorHash = async () => bytesHash(await readBytes(path.dirname(ownFile), path.basename(ownFile)));
const versions = snapshot => Object.fromEntries(snapshot.pages.map(p => [p.page_id, p.composition_hash]));

function validateDecision(decision, snapshot, snapshotHash) {
  rejectCredentials(decision);
  assert(validDecision(decision, 'layout') && decision.approve_layout === true, 'explicit-whole-deck-approval-required');
  assert(decision.snapshot_hash === snapshotHash && hash(decision.selected_versions) === hash(versions(snapshot)), 'stale-layout-approval');
  assert(record(decision.deck_checks) && hash(Object.keys(decision.deck_checks).sort()) === hash([...deckChecks].sort()) &&
    deckChecks.every(k => record(decision.deck_checks[k]) && decision.deck_checks[k].result === 'pass' &&
      typeof decision.deck_checks[k].evidence_ref === 'string' && decision.deck_checks[k].evidence_ref.trim().length > 0 &&
      decision.deck_checks[k].evidence_ref.length <= 2000 && Object.keys(decision.deck_checks[k]).every(key => ['result', 'evidence_ref'].includes(key))), 'whole-deck-observations-required');
}

function previewManifest(snapshot, snapshotHash) {
  assert(snapshot.ready && snapshot.issues.length === 0 && snapshot.pages.every(p => !p.fixture), 'whole-deck-not-ready');
  return { schema_version: 1, run_id: snapshot.run_id, plan_hash: snapshot.plan_hash, calibration_lock_hash: snapshot.calibration_lock_hash,
    upstream: snapshot.upstream, basis: snapshot.basis, snapshot_hash: snapshotHash, page_ids: snapshot.page_ids,
    pages: snapshot.pages.map(p => ({ page_id: p.page_id, composition_hash: p.composition_hash,
      manifest_hash: p.manifest_hash, composite_hash: p.composite_hash, checks_hash: hash(p.checks) })), issue_count: 0 };
}

export async function approveLayout(workspace, runId, decision, options) {
  rejectCredentials(decision);
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    await assertNoCanvasRejections(root);
    const { snapshot, snapshot_hash } = await fullDeckSnapshotInWriter(workspace, runId, options);
    validateDecision(decision, snapshot, snapshot_hash);
    const manifest = previewManifest(snapshot, snapshot_hash);
    const lock = { schema_version: 1, run_id: runId, plan_hash: snapshot.plan_hash, calibration_lock_hash: snapshot.calibration_lock_hash,
      snapshot_hash, upstream: snapshot.upstream, manifest_hash: hash(manifest), validator_hash: await validatorHash(), approval: decision };
    const old = await optionalJson(root, layoutLockFile);
    assert(!old || hash(old) === hash(lock), 'layout-already-locked');
    const immutable = 'imagegen/layout/manifests/' + hash(manifest) + '.json';
    const saved = await optionalJson(root, immutable);
    assert(!saved || hash(saved) === hash(manifest), 'invalid-layout-manifest-history');
    if (old) assert(saved && hash(await readJson(root, 'imagegen/layout/layout-preview-manifest.json')) === hash(manifest), 'invalid-layout-manifest');
    if (!saved) await writeJson(root, immutable, manifest);
    await writeJson(root, 'imagegen/layout/layout-preview-manifest.json', manifest);
    await writeJson(root, layoutLockFile, lock);
    return { status: 'layout_locked', layout_lock_hash: hash(lock), layout_approved: true,
      next_step: 'flow-06-highest-quality-calibration', final_execution_implemented: true };
  });
}

export async function validateLayoutLock(workspace, runId, options) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, () => validateLayoutLockInWriter(workspace, runId, options));
}

export async function validateLayoutLockInWriter(workspace, runId, options) {
  const root = await runDirectory(workspace, runId);
    const { snapshot, snapshot_hash } = await fullDeckSnapshotInWriter(workspace, runId, options);
    const lock = await readJson(root, layoutLockFile);
    assert(record(lock) && lock.schema_version === 1 && lock.run_id === runId && lock.plan_hash === snapshot.plan_hash &&
      lock.calibration_lock_hash === snapshot.calibration_lock_hash && lock.snapshot_hash === snapshot_hash &&
      hash(lock.upstream) === hash(snapshot.upstream) && lock.validator_hash === await validatorHash(), 'invalid-or-stale-layout-lock');
    validateDecision(lock.approval, snapshot, snapshot_hash);
    const expected = previewManifest(snapshot, snapshot_hash);
    assert(lock.manifest_hash === hash(expected) && hash(await readJson(root, 'imagegen/layout/layout-preview-manifest.json')) === hash(expected) &&
      hash(await readJson(root, 'imagegen/layout/manifests/' + hash(expected) + '.json')) === hash(expected), 'invalid-layout-manifest');
    return { valid: true, stage: 'layout_locked', layout_lock_hash: hash(lock), layout_approved: true,
      next_step: 'flow-06-highest-quality-calibration', final_execution_implemented: true };
}

async function main([mode, workspace, runId, inputFile, fontFile]) {
  if (mode === 'validate') fontFile = inputFile;
  assert(['approve', 'validate'].includes(mode) && workspace && runId && fontFile, 'invalid-layout-approval-command');
  const options = { font_file: path.resolve(fontFile), node_modules: process.env.PPT_AGENT_NODE_MODULES };
  if (mode === 'validate') return validateLayoutLock(workspace, runId, options);
  const input = await readJson(path.dirname(path.resolve(inputFile)), path.basename(inputFile));
  return approveLayout(workspace, runId, input.decision, options);
}
if (process.argv[1] && path.resolve(process.argv[1]) === ownFile) {
  main(process.argv.slice(2)).then(x => process.stdout.write(JSON.stringify(x, null, 2) + '\n')).catch(e => {
    process.stderr.write(JSON.stringify({ error: failureCode(e) }) + '\n'); process.exitCode = 1;
  });
}
