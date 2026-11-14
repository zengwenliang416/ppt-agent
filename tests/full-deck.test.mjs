import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { compositionFixture, options } from './fixtures/composition.mjs';
import { hash } from '../skills/_shared/scripts/run-files.mjs';
import { composeLayoutPage } from '../skills/ppt-imagegen/scripts/layout-compose.mjs';
import { planLayoutVisual, executeLayoutVisual, inspectLayoutVisual } from '../skills/ppt-imagegen/scripts/layout-visual.mjs';
import { inspectCalibration, recordCalibrationOperation, calibrationChecks } from '../skills/ppt-imagegen/scripts/layout-calibration.mjs';
import { approveLayoutCalibration, validateLayoutCalibration, reopenLayoutCalibration } from '../skills/ppt/scripts/approve-layout-calibration.mjs';
import { prepareFullDeck, fullPlanDirectory } from '../skills/ppt-imagegen/scripts/layout-full-plan.mjs';
import { inspectFullDeck, recordFullDeckOperation, buildFullDeckReview } from '../skills/ppt-imagegen/scripts/layout-full-review.mjs';
import { approveLayout, validateLayoutLock, deckChecks, layoutLockFile } from '../skills/ppt/scripts/approve-layout.mjs';
import { prepareFinalRenderPlan, validateFinalRenderPlan } from '../skills/ppt-imagegen/scripts/final-render-plan.mjs';
import { inspectCheckpoint } from '../skills/ppt/scripts/checkpoint.mjs';
import { canvasReview, approveCanvasReview } from '../skills/ppt/scripts/canvas-review.mjs';

const integration = { skip: !options.font_file ? 'Explicit font and sharp required for full deck tests' : false };
const decision = (scope, fields = {}) => ({ scope, decision: 'approve', approved_by: 'user', approved_at: new Date().toISOString(),
  user_message_ref: 'synthetic:full-deck-test-not-user-approval', ...fields });
const checks = names => Object.fromEntries(names.map(k => [k, { result: 'pass', evidence_ref: 'synthetic:observation:' + k }]));
const op = (s, type, target_id, value) => ({ schema_version: 1, actor: 'user', timestamp: new Date().toISOString(),
  user_message_ref: 'synthetic:full-deck-observation', reason: 'Synthetic regression only', before_hash: s.snapshot_hash, type, target_id, value });
const reviewOp = (s, page) => op(s, 'review-page', page.page_id, { composition_hash: page.composition_hash, checks: checks(calibrationChecks) });
const inspect = c => inspectFullDeck(c.workspace, c.runId, c.options);
const record = (c, operation) => recordFullDeckOperation(c.workspace, c.runId, operation, c.options);
const approve = (c, d) => approveLayout(c.workspace, c.runId, d, c.options);
const approval = s => decision('layout', { approve_layout: true, snapshot_hash: s.snapshot_hash,
  selected_versions: Object.fromEntries(s.pages.map(p => [p.page_id, p.composition_hash])), deck_checks: checks(deckChecks) });
const json = async (c, file) => JSON.parse(await fs.readFile(path.join(c.root, file), 'utf8'));
const write = (c, file, value) => fs.writeFile(path.join(c.root, file), JSON.stringify(value));

async function calibrated(t) {
  const c = await compositionFixture(t, { interceptHttps: true });
  c.inputs = {};
  for (const id of c.prepared.calibration.page_ids) {
    c.inputs[id] = { visual_input: await c.generate(id) };
    await composeLayoutPage(c.workspace, c.runId, c.inputs[id], c.options);
  }
  for (const id of c.prepared.calibration.page_ids) {
    const s = await inspectCalibration(c.workspace, c.runId, c.options);
    await recordCalibrationOperation(c.workspace, c.runId, reviewOp(s, s.pages.find(p => p.page_id === id)), c.options);
  }
  const s = await inspectCalibration(c.workspace, c.runId, c.options);
  c.smoke = await approveLayoutCalibration(c.workspace, c.runId, decision('layout-calibration', { approve_calibration: true, snapshot_hash: s.snapshot_hash }), c.options);
  return c;
}
async function generateRemaining(c, plan) {
  for (const id of plan.remaining_page_ids) {
    c.inputs[id] = { visual_input: await c.generate(id, 'initial', plan.plan_hash) };
    await composeLayoutPage(c.workspace, c.runId, c.inputs[id], c.options);
  }
}
async function reviewAll(c) {
  let s = await inspect(c);
  for (const page of s.pages) {
    await record(c, reviewOp(s, page));
    s = await inspect(c);
  }
  return s;
}

test('full-deck planning is calibration-gated, credential-free and cannot authorize or replace smoke pages', integration, async t => {
  const c = await compositionFixture(t, { interceptHttps: true });
  await assert.rejects(prepareFullDeck(c.workspace, c.runId, c.options));
  assert.equal(c.calls, 0);
  const ready = await calibrated(t), before = await json(ready, 'imagegen/layout/composition-state.json');
  const plan = await prepareFullDeck(ready.workspace, ready.runId, ready.options);
  assert.equal(plan.remaining_page_ids.length, 2);
  assert.deepEqual(plan.page_ids, ready.pages.map(p => p.page_id));
  assert.equal(plan.provider_requests, 0);
  assert.equal((await prepareFullDeck(ready.workspace, ready.runId, ready.options)).reused, true);
  const s = await inspect(ready);
  assert.equal(s.pages.filter(p => p.status === 'missing').length, 2);
  assert.equal(s.ready, false);
  await assert.rejects(approve(ready, approval(s)), /whole-deck-not-ready/);
  const smokeInput = ready.inputs[plan.reused_calibration_page_ids[0]].visual_input;
  await assert.rejects(planLayoutVisual(ready.workspace, ready.runId, { ...smokeInput, deck_plan_hash: plan.plan_hash }, ready.options), /remaining-deck-page-required/);
  const input = { ...smokeInput, page_id: plan.remaining_page_ids[0], deck_plan_hash: plan.plan_hash };
  const job = await planLayoutVisual(ready.workspace, ready.runId, input, ready.options);
  assert.equal(job.job.payload.quality, 'low');
  assert.equal(job.job.calibration_lock_hash, ready.smoke.calibration_lock_hash);
  await assert.rejects(executeLayoutVisual(ready.workspace, ready.runId, input, {}, ready.options), /exact-visual-execution-authorization-required/);
  assert.equal(ready.calls, 3);
  assert.deepEqual(await json(ready, 'imagegen/layout/composition-state.json'), before);
  assert.equal((await inspectCheckpoint(ready.workspace, ready.runId)).next_step, 'review-full-deck-layout');
});

test('five-page low-quality deck reuses calibration, requires exact selection and deck observations, then locks read-only', integration, async t => {
  const c = await calibrated(t), before = await json(c, 'imagegen/layout/composition-state.json');
  const plan = await prepareFullDeck(c.workspace, c.runId, c.options);
  await generateRemaining(c, plan);
  assert.equal(c.calls, 5);
  assert.deepEqual(await json(c, 'imagegen/layout/composition-state.json'), before);
  assert.equal((await validateLayoutCalibration(c.workspace, c.runId, c.options)).valid, true);
  const first = await inspect(c);
  assert.deepEqual(first.page_ids, c.pages.map(p => p.page_id));
  assert.equal(first.pages.filter(p => p.calibration_reused).length, 3);
  assert.equal(first.ready, false);
  const s = await reviewAll(c), d = approval(s);
  assert.equal(s.ready, true);
  const missing = structuredClone(d); delete missing.deck_checks.narrative_rhythm;
  await assert.rejects(approve(c, missing), /whole-deck-observations-required/);
  await assert.rejects(approve(c, { ...d, selected_versions: {} }), /stale-layout-approval/);
  await assert.rejects(approve(c, { ...d, snapshot_hash: first.snapshot_hash }), /stale-layout-approval/);
  const html = await buildFullDeckReview(c.workspace, c.runId, c.options);
  assert.equal((await fs.readFile(html.review, 'utf8')).match(/<article>/g).length, 5);
  const native=await canvasReview(c.workspace,c.runId,'layout',c.options);assert(native.can_approve,JSON.stringify(native.blockers));
  const locked = (await approveCanvasReview(c.workspace,c.runId,{stage:'layout',content_hash:native.content_hash,decision:'approve',checks:Object.fromEntries(native.checks.map(c=>[c.id,true])),accepted:[],choice:null,note:'Synthetic full-deck canvas review'},c.options)).result;
  assert.equal(locked.layout_approved, true);
  assert.equal(locked.final_execution_implemented, true);
  assert.equal((await approve(c, (await json(c,layoutLockFile)).approval)).layout_lock_hash, locked.layout_lock_hash);
  assert.equal((await validateLayoutLock(c.workspace, c.runId, c.options)).valid, true);
  const finalPlan = await prepareFinalRenderPlan(c.workspace, c.runId, c.options);
  assert.equal(finalPlan.page_count, 5);
  assert.equal(finalPlan.provider_requests, 0);
  assert.equal((await prepareFinalRenderPlan(c.workspace, c.runId, c.options)).reused, true);
  assert.equal((await validateFinalRenderPlan(c.workspace, c.runId, c.options)).valid, true);
  assert.equal((await inspectCheckpoint(c.workspace, c.runId)).next_step, 'validate-final-render-plan');
  const input = c.inputs[plan.remaining_page_ids[0]];
  assert.equal((await inspectLayoutVisual(c.workspace, c.runId, input.visual_input, c.options)).status, 'model_page_saved');
  await assert.rejects(composeLayoutPage(c.workspace, c.runId, input, c.options), /calibration-revision-required/);
  await assert.rejects(record(c, reviewOp(s, s.pages[0])), /layout-already-locked/);
  await assert.rejects(prepareFullDeck(c.workspace, c.runId, c.options), /layout-already-locked/);
  await assert.rejects(planLayoutVisual(c.workspace, c.runId, input.visual_input, c.options), /calibration-execution-scope-closed/);
  await assert.rejects(reopenLayoutCalibration(c.workspace, c.runId, decision('layout-calibration-reopen', { before_lock_hash: c.smoke.calibration_lock_hash })), /downstream-calibration-revision-not-supported/);
  assert.equal(c.calls, 5);
});

test('new model page versions reopen deck issues and invalidate observations', integration, async t => {
  const c = await calibrated(t), plan = await prepareFullDeck(c.workspace, c.runId, c.options);
  await generateRemaining(c, plan);
  let s = await reviewAll(c);
  const staleOperation = reviewOp(s, s.pages[0]);
  await record(c, op(s, 'add-issue', 'deck', { issue_id: 'rhythm', kind: 'issue', category: 'rhythm',
    observation: '<script>synthetic</script>', desired_outcome: 'Review changed plate in sequence', regions: [] }));
  await assert.rejects(record(c, staleOperation), /stale-calibration-operation/);
  s = await inspect(c);
  await assert.rejects(record(c, op(s, 'resolve-issue', 'rhythm', { target_hash: s.basis.selection_hash, evidence_ref: 'synthetic:unchanged' })), /issue-resolution-requires-new-composition/);
  const id = plan.remaining_page_ids[0];
  await composeLayoutPage(c.workspace, c.runId, { visual_input: await c.generate(id, 'revision-08', plan.plan_hash) }, c.options);
  s = await inspect(c);
  assert.equal(s.pages.find(p => p.page_id === id).review_status, 'unreviewed-or-stale');
  await record(c, op(s, 'resolve-issue', 'rhythm', { target_hash: s.basis.selection_hash, evidence_ref: 'synthetic:changed-reviewed' }));
  s = await inspect(c);
  await record(c, reviewOp(s, s.pages.find(p => p.page_id === id)));
  assert.equal((await inspect(c)).ready, true);
  await composeLayoutPage(c.workspace, c.runId, { visual_input: await c.generate(id, 'revision-07', plan.plan_hash) }, c.options);
  const html = await buildFullDeckReview(c.workspace, c.runId, c.options);
  assert.equal(html.ready, false);
  assert(html.issues.includes('open-annotation:rhythm'));
  assert((await fs.readFile(html.review, 'utf8')).includes('&lt;script&gt;synthetic&lt;/script&gt;'));
  assert.equal(c.calls, 7);
});

test('reopened calibration and changed preparation reject previous full-deck jobs and content', integration, async t => {
  const c = await calibrated(t), plan = await prepareFullDeck(c.workspace, c.runId, c.options);
  const smoke = await json(c, 'imagegen/layout/composition-state.json');
  const smokeEntry = Object.values(smoke.pages)[0];
  const smokeFile = 'imagegen/layout/compositions/' + smokeEntry.composition_hash + '/manifest.json';
  const originalSmoke = await json(c, smokeFile), forgedSmoke = structuredClone(originalSmoke);
  forgedSmoke.input.visual_input.deck_plan_hash = plan.plan_hash;
  await write(c, smokeFile, forgedSmoke);
  await assert.rejects(inspect(c), /calibration-composition-scope-mismatch/);
  await write(c, smokeFile, originalSmoke);
  const manifest = await json(c, fullPlanDirectory(plan.plan_hash) + '/preparation.json');
  const content = manifest.pages[0].files.content, original = await fs.readFile(path.join(c.root, content));
  await fs.writeFile(path.join(c.root, content), 'corrupted');
  await assert.rejects(prepareFullDeck(c.workspace, c.runId, c.options), /full-deck-content-changed/);
  await fs.writeFile(path.join(c.root, content), original);
  await reopenLayoutCalibration(c.workspace, c.runId, decision('layout-calibration-reopen', { before_lock_hash: c.smoke.calibration_lock_hash }));
  const s = await inspectCalibration(c.workspace, c.runId, c.options);
  await approveLayoutCalibration(c.workspace, c.runId, decision('layout-calibration', { approve_calibration: true, snapshot_hash: s.snapshot_hash }), c.options);
  await assert.rejects(inspect(c), /stale-full-deck-plan/);
  const newPlan = await prepareFullDeck(c.workspace, c.runId, c.options);
  assert.notEqual(newPlan.plan_hash, plan.plan_hash);
  assert.equal((await inspect(c)).pages.filter(p => p.status === 'missing').length, 2);
  const input = { ...c.inputs[c.prepared.calibration.page_ids[0]].visual_input, page_id: plan.remaining_page_ids[0], deck_plan_hash: plan.plan_hash };
  await assert.rejects(planLayoutVisual(c.workspace, c.runId, input, c.options), /stale-full-deck-plan/);
  assert.equal(c.calls, 3);
});

test('selection, preparation and final manifest tampering cannot turn current artifacts into a different deck', integration, async t => {
  const c = await calibrated(t), plan = await prepareFullDeck(c.workspace, c.runId, c.options);
  await generateRemaining(c, plan);
  const stateFile = fullPlanDirectory(plan.plan_hash) + '/composition-state.json', state = await json(c, stateFile);
  const ids = plan.remaining_page_ids;
  await write(c, stateFile, { ...state, pages: { ...state.pages, [ids[0]]: state.pages[ids[1]] } });
  await assert.rejects(inspect(c), /full-deck-composition-selection-changed/);
  await write(c, stateFile, state);
  const s = await reviewAll(c), d = approval(s);
  await approve(c, d);
  const lock = await json(c, layoutLockFile);
  const file = 'imagegen/layout/layout-preview-manifest.json', manifest = await json(c, file);
  await write(c, file, { ...manifest, page_ids: [...manifest.page_ids].reverse() });
  await assert.rejects(validateLayoutLock(c.workspace, c.runId, c.options), /invalid-layout-manifest/);
  await assert.rejects(approve(c, d), /invalid-layout-manifest/);
  assert.notEqual(hash(await json(c, file)), lock.manifest_hash);
  await write(c, file, manifest);
  await fs.writeFile(path.join(c.workspace, 'public.txt'), 'Changed source');
  await assert.rejects(validateLayoutLock(c.workspace, c.runId, c.options), /material-input-changed/);
  assert.equal(c.calls, 5);
});

test('full-deck request revalidates after transport and a changed upstream never becomes cached success', integration, async t => {
  const c = await calibrated(t), plan = await prepareFullDeck(c.workspace, c.runId, c.options);
  const original = await fs.readFile(path.join(c.workspace, 'public.txt'));
  const input = { ...c.inputs[c.prepared.calibration.page_ids[0]].visual_input,
    page_id: plan.remaining_page_ids[0], deck_plan_hash: plan.plan_hash };
  const planned = await planLayoutVisual(c.workspace, c.runId, input, c.options);
  const d = decision('layout-visual-execution', { job_hash: planned.job_hash, max_requests: 1,
    max_cost: 1, data_scope: planned.job.data_scope });
  const interceptedFetch = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async (...args) => {
    const response = await interceptedFetch(...args);
    await fs.writeFile(path.join(c.workspace, 'public.txt'), 'Changed during synthetic transport');
    return response;
  });
  await assert.rejects(executeLayoutVisual(c.workspace, c.runId, input, d, c.options), /material-input-changed/);
  const state = await json(c, 'imagegen/layout/visual-jobs/' + planned.job_hash + '/state.json');
  assert.equal(state.status, 'requires-review');
  await fs.writeFile(path.join(c.workspace, 'public.txt'), original);
  await assert.rejects(executeLayoutVisual(c.workspace, c.runId, input, d, c.options), /visual-attempt-already-dispatched-no-auto-retry/);
  assert.equal(c.calls, 4);
});
