import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { compositionFixture, options } from './fixtures/composition.mjs';
import { system } from './fixtures/layout.mjs';
import { prepareLayoutCalibration } from '../skills/ppt-imagegen/scripts/layout-preview.mjs';
import { hash } from '../skills/_shared/scripts/run-files.mjs';
import { composeLayoutPage, validateLayoutComposition } from '../skills/ppt-imagegen/scripts/layout-compose.mjs';
import { planLayoutVisual, executeLayoutVisual, inspectLayoutVisual } from '../skills/ppt-imagegen/scripts/layout-visual.mjs';
import { calibrationChecks, inspectCalibration, recordCalibrationOperation, buildCalibrationReview, smokeDirectory, smokeApprovalFile } from '../skills/ppt-imagegen/scripts/layout-calibration.mjs';
import { approveLayoutCalibration, validateLayoutCalibration, reopenLayoutCalibration } from '../skills/ppt/scripts/approve-layout-calibration.mjs';
import { inspectCheckpoint } from '../skills/ppt/scripts/checkpoint.mjs';

const integration = { skip: !options.font_file ? 'Explicit font and sharp required for calibration tests' : false };
const checks = (failed = '') => Object.fromEntries(calibrationChecks.map(k => [k, { result: k === failed ? 'fail' : 'pass', evidence_ref: 'synthetic:observation:' + k }]));
const decision = (scope, fields = {}) => ({ scope, decision: 'approve', approved_by: 'user', approved_at: new Date().toISOString(),
  user_message_ref: 'synthetic:test-only-not-user-approval', ...fields });
const approval = snapshot => decision('layout-calibration', { approve_calibration: true, snapshot_hash: snapshot.snapshot_hash });
const inspect = c => inspectCalibration(c.workspace, c.runId, c.options);
const record = (c, operation) => recordCalibrationOperation(c.workspace, c.runId, operation, c.options);
const op = (snapshot, type, target_id, value) => ({ schema_version: 1, actor: 'user', timestamp: new Date().toISOString(),
  user_message_ref: 'synthetic:test-only-not-user-observation', reason: 'Synthetic calibration regression', type,
  before_hash: snapshot.snapshot_hash, target_id, value });
const review = async (c, pageId, failed = '') => {
  const s = await inspect(c), page = s.pages.find(p => p.page_id === pageId);
  return record(c, op(s, 'review-page', pageId, { composition_hash: page.composition_hash, checks: checks(failed) }));
};
const issue = (issue_id, kind = 'issue') => ({ issue_id, kind, category: 'composition', observation: '<script>synthetic</script>',
  desired_outcome: 'New composition must be reviewed', regions: [{ x: 0.1, y: 0.2, width: 0.3, height: 0.4 }] });
const json = async (c, file) => JSON.parse(await fs.readFile(path.join(c.root, file), 'utf8'));
const write = (c, file, value) => fs.writeFile(path.join(c.root, file), JSON.stringify(value));
async function setup(t, config = { interceptHttps: true }, count = 3) {
  const c = await compositionFixture(t, config);
  c.inputs = {};
  for (const id of c.prepared.calibration.page_ids.slice(0, count)) {
    c.inputs[id] = { visual_input: await c.generate(id) };
    await composeLayoutPage(c.workspace, c.runId, c.inputs[id], c.options);
  }
  return c;
}
async function reviewAll(c) {
  for (const id of c.prepared.calibration.page_ids) await review(c, id);
  return inspect(c);
}
const approve = (c, d) => approveLayoutCalibration(c.workspace, c.runId, d, c.options);

test('fixture and dimension blockers cannot be waived by seven passing observations', integration, async t => {
  for (const config of [{}, { interceptHttps: true, width: 640, height: 360 }]) {
    const c = await setup(t, config), s = await reviewAll(c);
    assert.equal(s.ready, false);
    assert(s.issues.some(i => i.includes(config.interceptHttps ? 'provider-dimension-mismatch' : 'synthetic-provider-fixture')));
    await assert.rejects(approve(c, approval(s)), /calibration-not-ready/);
    assert.equal(c.calls, 3);
  }
});

test('near-16:9 deterministic normalization remains visible but can pass complete human calibration review', integration, async t => {
  const c = await setup(t, { interceptHttps: true, width: 1672, height: 941 });
  const before = await inspect(c);
  assert(before.pages.every(page => page.issues.includes('provider-near-aspect-normalized')));
  assert(before.ready === false);
  const reviewed = await reviewAll(c);
  assert.equal(reviewed.ready, true);
  assert(reviewed.pages.every(page => page.blockers.length === 0));
  assert.equal(c.calls, 3);
});

test('missing pages and incomplete, stale or failed observations stop calibration', integration, async t => {
  const c = await setup(t, { interceptHttps: true }, 1), s = await inspect(c), page = s.pages[0];
  assert.equal(s.pages.filter(p => p.status === 'missing').length, 2);
  const full = op(s, 'review-page', page.page_id, { composition_hash: page.composition_hash, checks: checks() });
  const incomplete = structuredClone(full);
  delete incomplete.value.checks.glyph_coverage;
  await assert.rejects(record(c, incomplete), /invalid-or-stale-page-review/);
  await assert.rejects(record(c, { ...full, value: { ...full.value, composition_hash: '0'.repeat(64) } }), /invalid-or-stale-page-review/);
  await review(c, page.page_id, 'glyph_coverage');
  await assert.rejects(record(c, full), /stale-calibration-operation/);
  await assert.rejects(review(c, page.page_id), /failed-review-requires-new-composition/);
  const revised = await composeLayoutPage(c.workspace, c.runId, { ...c.inputs[page.page_id], settings: { plate_opacity: 0.7 } }, c.options);
  const stale = await inspect(c);
  assert.notEqual(revised.composition_hash, page.composition_hash);
  assert.equal(stale.pages[0].review_status, 'unreviewed-or-stale');
  await review(c, page.page_id);
  await assert.rejects(approve(c, approval(await inspect(c))), /calibration-not-ready/);
});

test('page issues require a changed target and become open again after further revision', integration, async t => {
  const c = await setup(t), id = c.prepared.calibration.page_ids[0];
  const s = await reviewAll(c);
  assert.equal(s.ready, true);
  const invalid = issue('bad-region');
  invalid.regions[0].width = 1;
  await assert.rejects(record(c, op(s, 'add-issue', id, invalid)), /invalid-normalized-issue-region/);
  await record(c, op(s, 'add-issue', id, issue('contrast')));
  const blocked = await inspect(c);
  assert(blocked.issues.includes('open-annotation:contrast'));
  await assert.rejects(record(c, op(blocked, 'resolve-issue', 'contrast', { target_hash: blocked.pages[0].composition_hash,
    evidence_ref: 'synthetic:no-change' })), /issue-resolution-requires-new-composition/);
  await composeLayoutPage(c.workspace, c.runId, { ...c.inputs[id], settings: { plate_opacity: 0.8 } }, c.options);
  const changed = await inspect(c);
  await assert.rejects(record(c, op(changed, 'resolve-issue', 'contrast', { target_hash: s.pages[0].composition_hash,
    evidence_ref: 'synthetic:wrong-version' })), /issue-resolution-requires-new-composition/);
  await record(c, op(changed, 'resolve-issue', 'contrast', { target_hash: changed.pages[0].composition_hash, evidence_ref: 'synthetic:recheck' }));
  await review(c, id);
  assert.equal((await inspect(c)).ready, true);
  await composeLayoutPage(c.workspace, c.runId, { ...c.inputs[id], settings: { plate_opacity: 0.6 } }, c.options);
  const newer = await inspect(c);
  assert.equal(newer.annotations[0].current_status, 'open');
  assert(newer.issues.includes('open-annotation:contrast'));
});

test('deck issues bind the three-page selection; suggestions remain visible and nonblocking', integration, async t => {
  const c = await setup(t), id = c.prepared.calibration.page_ids[0];
  await record(c, op(await reviewAll(c), 'add-issue', 'deck', issue('optional', 'suggestion')));
  assert.equal((await inspect(c)).ready, true);
  await record(c, op(await inspect(c), 'add-issue', 'deck', issue('rhythm')));
  await composeLayoutPage(c.workspace, c.runId, { ...c.inputs[id], settings: { plate_opacity: 0.8 } }, c.options);
  const s = await inspect(c);
  await record(c, op(s, 'resolve-issue', 'rhythm', { target_hash: s.basis.selection_hash, evidence_ref: 'synthetic:deck-recheck' }));
  await review(c, id);
  const result = await buildCalibrationReview(c.workspace, c.runId, c.options);
  assert.equal(result.ready, true);
  const html = await fs.readFile(result.review, 'utf8');
  assert(html.includes('&lt;script&gt;synthetic&lt;/script&gt;'));
  assert(!html.includes('<script>synthetic</script>'));
  for (const page of result.pages) assert(html.includes('../compositions/' + page.composition_hash + '/composite.png'));
});

test('approval locks exact three-page evidence while allowing read-only replay and rejecting mutations', integration, async t => {
  const c = await setup(t), s = await reviewAll(c), d = approval(s), id = s.pages[0].page_id;
  await assert.rejects(approve(c, { ...d, snapshot_hash: '0'.repeat(64) }), /stale-calibration-approval/);
  await assert.rejects(approve(c, { ...d, approved_by: 'assistant' }), /explicit-calibration-approval-required/);
  const result = await approve(c, d);
  assert.equal(result.layout_approved, false);
  assert.equal(result.full_deck_execution_implemented, true);
  assert.equal((await approve(c, d)).calibration_lock_hash, result.calibration_lock_hash);
  assert.equal((await validateLayoutCalibration(c.workspace, c.runId, c.options)).valid, true);
  assert.equal((await inspectCheckpoint(c.workspace, c.runId)).next_step, 'validate-layout-calibration');
  assert.equal((await validateLayoutComposition(c.workspace, c.runId, c.inputs[id], c.options)).valid, true);
  assert.equal((await inspectLayoutVisual(c.workspace, c.runId, c.inputs[id].visual_input, c.options)).status, 'visual_layer_saved');
  await assert.rejects(review(c, id), /calibration-revision-required/);
  await assert.rejects(composeLayoutPage(c.workspace, c.runId, c.inputs[id], c.options), /calibration-revision-required/);
  await assert.rejects(prepareLayoutCalibration(c.workspace, c.runId, system, c.options), /calibration-revision-required/);
  await assert.rejects(planLayoutVisual(c.workspace, c.runId, c.inputs[id].visual_input, c.options), /calibration-execution-scope-closed/);
  await assert.rejects(executeLayoutVisual(c.workspace, c.runId, c.inputs[id].visual_input, {}, c.options), /calibration-execution-scope-closed/);
  assert.equal(c.calls, 3);
});

test('review state, operation receipts, approval and image tampering fail revalidation', integration, async t => {
  const c = await setup(t), s = await reviewAll(c);
  await approve(c, approval(s));
  const stateFile = smokeDirectory + '/review-state.json', original = await json(c, stateFile);
  await write(c, stateFile, { ...original, issues: {}, revision: 0 });
  await assert.rejects(inspect(c), /unrecorded-calibration-review-state/);
  await write(c, stateFile, original);
  const receiptFile = smokeDirectory + '/operations/' + original.last_operation_hash + '.json', receipt = await json(c, receiptFile);
  await write(c, receiptFile, { ...receipt, after_hash: '0'.repeat(64) });
  await assert.rejects(inspect(c), /invalid-calibration-review-history/);
  await write(c, receiptFile, receipt);
  const forged = structuredClone(original);
  const otherId = s.pages.find(p => p.page_id !== receipt.operation.target_id).page_id;
  forged.pages[otherId].checks.style_match.evidence_ref = 'synthetic:unrecorded-change';
  await write(c, stateFile, forged);
  await write(c, receiptFile, { ...receipt, after_state: forged, after_hash: hash(forged) });
  await assert.rejects(inspect(c), /calibration-review-transition-mismatch/);
  await write(c, stateFile, original);
  await write(c, receiptFile, receipt);
  const lock = await json(c, smokeApprovalFile);
  await write(c, smokeApprovalFile, { ...lock, validator_hash: '0'.repeat(64) });
  await assert.rejects(validateLayoutCalibration(c.workspace, c.runId, c.options), /invalid-or-stale-calibration-lock/);
  await write(c, smokeApprovalFile, lock);
  const manifestFile = smokeDirectory + '/layout-smoke-manifest.json', manifest = await json(c, manifestFile);
  await write(c, manifestFile, { ...manifest, issue_count: 1 });
  await assert.rejects(approve(c, lock.approval), /invalid-calibration-manifest/);
  assert.equal((await json(c, manifestFile)).issue_count, 1);
  await write(c, manifestFile, manifest);
  const immutableFile = smokeDirectory + '/manifests/' + lock.manifest_hash + '.json';
  await write(c, immutableFile, { ...manifest, issue_count: 1 });
  await assert.rejects(validateLayoutCalibration(c.workspace, c.runId, c.options), /invalid-calibration-manifest-history/);
  await write(c, immutableFile, manifest);
  const imageFile = 'imagegen/layout/compositions/' + s.pages[0].composition_hash + '/composite.png';
  await fs.writeFile(path.join(c.root, imageFile), 'corrupted');
  await assert.rejects(validateLayoutCalibration(c.workspace, c.runId, c.options), /composition-artifact-changed/);
});

test('explicit reopening archives the old lock, rejects replay and does not authorize requests', integration, async t => {
  const c = await setup(t), s = await reviewAll(c), d = approval(s);
  const approved = await approve(c, d), lock = await json(c, smokeApprovalFile);
  const reopen = decision('layout-calibration-reopen', { before_lock_hash: approved.calibration_lock_hash });
  await assert.rejects(reopenLayoutCalibration(c.workspace, c.runId, { ...reopen, before_lock_hash: '0'.repeat(64) }), /stale-calibration-reopen/);
  await write(c, 'imagegen/layout/layout-lock.json', { synthetic: true });
  await assert.rejects(reopenLayoutCalibration(c.workspace, c.runId, reopen), /downstream-calibration-revision-not-supported/);
  await fs.unlink(path.join(c.root, 'imagegen/layout/layout-lock.json'));
  await reopenLayoutCalibration(c.workspace, c.runId, reopen);
  assert.equal(await json(c, smokeApprovalFile), null);
  assert.deepEqual(await json(c, smokeDirectory + '/history/approvals/' + hash(lock) + '.json'), lock);
  const opened = await inspect(c);
  assert.notEqual(opened.snapshot_hash, s.snapshot_hash);
  assert.equal(opened.ready, true);
  await assert.rejects(approve(c, d), /stale-calibration-approval/);
  // Replaying a prior lock, including the interrupted-reopen state, must fail closed.
  await write(c, smokeApprovalFile, lock);
  await assert.rejects(validateLayoutCalibration(c.workspace, c.runId, c.options), /invalid-or-stale-calibration-lock/);
  await write(c, smokeApprovalFile, null);
  const next = await approve(c, approval(opened));
  assert.notEqual(next.calibration_lock_hash, approved.calibration_lock_hash);
  assert.equal(hash(await json(c, smokeDirectory + '/manifests/' + lock.manifest_hash + '.json')), lock.manifest_hash);
  assert.equal(c.calls, 3);
});

test('stale upstream calibration can reopen for repair without bypassing dependency checks', integration, async t => {
  const c = await setup(t), s = await reviewAll(c), approved = await approve(c, approval(s));
  await fs.writeFile(path.join(c.workspace, 'public.txt'), 'Changed upstream source');
  await assert.rejects(validateLayoutCalibration(c.workspace, c.runId, c.options), /material-input-changed/);
  await reopenLayoutCalibration(c.workspace, c.runId, decision('layout-calibration-reopen', { before_lock_hash: approved.calibration_lock_hash }));
  assert.equal(await json(c, smokeApprovalFile), null);
  await assert.rejects(approve(c, approval(s)), /material-input-changed/);
  assert.equal(c.calls, 3);
});
