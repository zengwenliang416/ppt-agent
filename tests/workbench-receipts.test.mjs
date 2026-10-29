import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fixture } from './fixtures/research.mjs';
import { initializeRun } from '../skills/ppt/scripts/intake.mjs';
import { prepareResearch, aggregateResearch } from '../skills/ppt-research/scripts/research.mjs';
import { canvasReview, approveCanvasReview } from '../skills/ppt/scripts/canvas-review.mjs';
import { workbenchSnapshot } from '../skills/ppt/scripts/workbench-model.mjs';
import { buildRunWorkbench } from '../skills/ppt/scripts/workbench.mjs';
import { materialIdentity, captureMaterial, applyMaterial, materialSubmissions, materialReceiptProjection, validateMaterialState } from '../skills/ppt/scripts/workbench-material.mjs';
import { hash, readJson, writeJson } from '../skills/_shared/scripts/run-files.mjs';

async function setup(t) {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'ppt-material-receipts-'));
  t.after(() => fs.rm(workspace, { recursive: true, force: true }));
  const c = { ...fixture(), workspace, runId: 'sample' };
  await initializeRun({ workspace, runId: c.runId, input: { intent: 'new-deck', text: 'Synthetic receipt test', reason: 'Synthetic input; no real approval' } });
  c.root = await fs.realpath(path.join(workspace, 'openspec/changes/sample'));
  await prepareResearch(workspace, c.runId, c.brief, c.plan);
  await aggregateResearch(workspace, c.runId, c.tracks);
  return c;
}
async function submission(c, stage = 'research', type = 'review-opinion') {
  const view = await canvasReview(c.workspace, c.runId, stage);
  const input = type === 'approve-review' ? { stage, content_hash: view.content_hash, decision: 'approve',
    checks: Object.fromEntries(view.checks.map(c => [c.id, true])), accepted: view.accept.map(a => a.id), choice: null, note: 'Synthetic explicit decision only' }
    : { stage, content_hash: view.content_hash, decision: 'comment', note: 'Synthetic comment for ' + stage };
  return { id: crypto.randomUUID(), operation: { schema_version: 1, run_id: c.runId, base_snapshot_hash: (await workbenchSnapshot(c.workspace, c.runId)).snapshot_hash,
    actor: 'user', submitted_at: new Date().toISOString(), type, input } };
}
function state(c, submissions, extra = {}) {
  return { schema_version: 1, material_id: materialIdentity(c.root), run_id: c.runId, updated_at: new Date().toISOString(),
    drafts: {}, submission: submissions[0] ?? null, submissions: submissions.slice(1), ...extra };
}
async function save(c, data) {
  const file = path.join(c.workspace, crypto.randomUUID() + '.json');
  await fs.writeFile(file, JSON.stringify(data)); return file;
}
const receipt = (c, id) => readJson(c.root, 'workbench/material-receipts/' + id + '.json');

test('material receipts: independent stage queue applies unchanged review hashes, preserves original snapshot and replays idempotently', async t => {
  const c = await setup(t), first = await submission(c), second = await submission(c, 'style');
  const file = await save(c, state(c, [first, second]));
  const result = await applyMaterial(c.workspace, c.runId, file);
  assert.equal(result.status, 'material-batch-processed');
  assert.deepEqual(result.results.map(r => r.status), ['material-applied','material-applied']);
  assert.equal((await readJson(c.root, 'workbench/feedback.json')).items.length, 2);
  const secondReceipt = await receipt(c, second.id);
  assert.equal(secondReceipt.preflight.scoped_revalidation, true);
  assert.deepEqual(secondReceipt.operation, second.operation);
  const replay = await applyMaterial(c.workspace, c.runId, file);
  assert.deepEqual(replay.results.map(r => r.status), ['already-applied','already-applied']);
  assert.equal((await readJson(c.root, 'workbench/feedback.json')).items.length, 2);
});

test('material receipts: actual content changes are stale before dispatch and never become an unknown outcome', async t => {
  const c = await setup(t), original = await submission(c, 'research', 'approve-review');
  const file = await save(c, state(c, [original]));
  const brief = await readJson(c.root, 'brief-draft.json'); brief.fields.audience.value = 'Changed content';
  await writeJson(c.root, 'brief-draft.json', brief);
  await assert.rejects(applyMaterial(c.workspace, c.runId, file), /stale-workbench-operation/);
  const r = await receipt(c, original.id);
  assert.equal(r.status, 'stale'); assert.equal(r.dispatched, false); assert.deepEqual(r.operation, original.operation);
  await assert.rejects(applyMaterial(c.workspace, c.runId, file), /stale-workbench-operation/);
  await assert.rejects(fs.stat(path.join(c.root, 'research-lock.json')), { code: 'ENOENT' });
  const html = await fs.readFile((await buildRunWorkbench(c.workspace, c.runId)).output, 'utf8');
  const model = JSON.parse(html.match(/<script id="workbench-data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(model.material.receipts[original.id].status, 'stale');
});

test('material receipts: older captures merge independent pending submissions without silently applying them', async t => {
  const c = await setup(t), first = await submission(c), second = await submission(c, 'style');
  const a = state(c, [first], { updated_at: '2026-10-28T12:00:00.000Z', drafts: { ['research/' + first.operation.input.content_hash]: { note: 'newer note' } } });
  const b = state(c, [second], { updated_at: '2026-10-28T11:00:00.000Z', drafts: { ['style/' + second.operation.input.content_hash]: { note: 'older independent note' } } });
  await captureMaterial(c.workspace, c.runId, await save(c, a));
  const secondFile = await save(c, b), merged = (await captureMaterial(c.workspace, c.runId, secondFile)).state;
  assert.equal(materialSubmissions(merged).length, 2); assert.equal(Object.keys(merged.drafts).length, 2);
  await applyMaterial(c.workspace, c.runId, secondFile);
  assert.equal((await receipt(c, second.id)).status, 'applied');
  await assert.rejects(receipt(c, first.id), { code: 'ENOENT' });
});

test('material receipts: same-id variants remain visible conflicts and independent queue items still apply', async t => {
  const c = await setup(t), first = await submission(c), variant = structuredClone(first), independent = await submission(c, 'style');
  variant.operation.input.note = 'Conflicting browser variant';
  const file = await save(c, state(c, [first, variant, independent]));
  const result = await applyMaterial(c.workspace, c.runId, file);
  assert.deepEqual(result.results.map(r => r.error ?? r.status), ['material-submission-changed','material-submission-changed','material-applied']);
  const merged = await readJson(c.root, 'workbench/material-state.json');
  assert.equal(materialSubmissions(merged).length, 3);
  const projected = await materialReceiptProjection(c.root, merged);
  assert.equal(projected[first.id].status, 'conflict'); assert.equal(projected[first.id].conflicts.length, 2);
  assert.equal((await readJson(c.root, 'workbench/feedback.json')).items.length, 1);
  assert((await fs.readdir(path.join(c.root, 'workbench/material-conflicts', first.id))).length > 0);
});

test('material receipts: unknown dispatch remains blocked, exact legacy receipt projection is safe, and browser withdrawal cannot clear it', async t => {
  const c = await setup(t), s = await submission(c), initial = state(c, [s]);
  const legacy = { status: 'applying', operation_hash: hash(s.operation) };
  await writeJson(c.root, 'workbench/material-receipts/' + s.id + '.json', legacy);
  await assert.rejects(applyMaterial(c.workspace, c.runId, await save(c, initial)), /material-submission-outcome-unknown/);
  const withdrawal = state(c, [], { submission_history: [{ ...s, status: 'withdrawn', recorded_at: new Date().toISOString() }] });
  const merged = (await captureMaterial(c.workspace, c.runId, await save(c, withdrawal))).state;
  assert.equal(materialSubmissions(merged).length, 1);
  const projected = await materialReceiptProjection(c.root, merged);
  assert.equal(projected[s.id].status, 'applying'); assert.deepEqual(projected[s.id].operation, s.operation);
  assert.deepEqual(await receipt(c, s.id), legacy);
  await assert.rejects(fs.stat(path.join(c.root, 'workbench/feedback.json')), { code: 'ENOENT' });
});

test('material receipts: changed payload never consumes or overwrites an already-applied receipt', async t => {
  const c = await setup(t), original = await submission(c, 'research', 'approve-review');
  await applyMaterial(c.workspace, c.runId, await save(c, state(c, [original])));
  const r = await receipt(c, original.id), variant = structuredClone(original); variant.operation.input.note = 'Changed payload';
  await assert.rejects(applyMaterial(c.workspace, c.runId, await save(c, state(c, [variant]))), /material-submission-changed/);
  assert.deepEqual(await receipt(c, original.id), r);
  const projected = await materialReceiptProjection(c.root, await readJson(c.root, 'workbench/material-state.json'));
  assert.equal(projected[original.id].status, 'applied'); assert.equal(projected[original.id].conflicts.length, 2);
});

test('material receipts: identical approval applied through the direct canvas path yields a truthful receipt without reapproval', async t => {
  const c = await setup(t), s = await submission(c, 'research', 'approve-review');
  await approveCanvasReview(c.workspace, c.runId, s.operation.input);
  const lock = await fs.readFile(path.join(c.root, 'research-lock.json'));
  const result = await applyMaterial(c.workspace, c.runId, await save(c, state(c, [s])));
  assert.equal(result.status, 'already-satisfied'); assert.equal(result.result.status, 'decision-already-recorded');
  assert.deepEqual(await fs.readFile(path.join(c.root, 'research-lock.json')), lock);
});

test('material receipts: old global style request matches exact chat authorization only, without applying a style choice', async t => {
  const c = await setup(t);
  // This fixture models only the immutable authorization contract; no provider
  // request, image, synthetic stage lock or real user approval is involved.
  const plan = { max_requests: 4, max_cost: null, pricing_status: 'unknown', data_scope: 'shared-sample-and-style-directions-only-no-attachments', candidates: [] };
  const planHash = hash(plan), file = 'workbench/execution-approvals/' + planHash + '.json';
  await writeJson(c.root, 'imagegen/style/plan.json', plan);
  const s = { id: crypto.randomUUID(), operation: { schema_version: 1, run_id: c.runId, base_snapshot_hash: '1'.repeat(64), actor: 'user',
    submitted_at: new Date().toISOString(), type: 'approve-review', input: { stage: 'requests', content_hash: '2'.repeat(64), decision: 'approve',
      checks: { execution: true, 'unknown-cost': true }, accepted: [], choice: planHash, note: 'Synthetic browser authorization before chat receipt' } } };
  const record = { stage: 'style', request_hash: planHash, canvas_submission: false, recorded_from: 'synthetic-direct-chat',
    decision: { scope: 'style-preview-execution', decision: 'approve', approved_by: 'user', approved_at: new Date().toISOString(),
      user_message_ref: 'synthetic explicit chat authorization', plan_hash: planHash, max_requests: 4, max_cost: null,
      acknowledge_unknown_cost: true, data_scope: plan.data_scope } };
  await writeJson(c.root, 'workbench/execution-authorizations.json', { schema_version: 1, items: [{ stage: 'style', request_hash: planHash, file }] });
  await writeJson(c.root, file, { ...record, decision: { ...record.decision, max_requests: 5 } });
  assert.equal((await materialReceiptProjection(c.root, state(c, [s])))[s.id], undefined);
  await writeJson(c.root, file, record);
  const projected = await materialReceiptProjection(c.root, state(c, [s]));
  assert.equal(projected[s.id].status, 'already-satisfied'); assert.deepEqual(projected[s.id].operation, s.operation);
  const result = await applyMaterial(c.workspace, c.runId, await save(c, state(c, [s])));
  assert.equal(result.status, 'already-satisfied'); assert.equal(result.result.request_hash, planHash);
  assert.deepEqual(await readJson(c.root, file), record);
  await assert.rejects(fs.stat(path.join(c.root, 'style-lock.json')), { code: 'ENOENT' });
});

test('material receipts: portable state accepts bounded explicit history but cannot add arbitrary history fields', async t => {
  const c = await setup(t), s = await submission(c), historical = { ...s, status: 'withdrawn', recorded_at: new Date().toISOString() };
  assert(validateMaterialState(state(c, [], { submission_history: [historical] }), c.root, c.runId));
  assert.throws(() => validateMaterialState(state(c, [], { submission_history: [{ ...historical, approved: true }] }), c.root, c.runId), /invalid-material-submission/);
});

test('material receipts: capture never steals a writer lock or loses an independently captured submission', async t => {
  const c = await setup(t), first = await submission(c), second = await submission(c, 'style');
  await captureMaterial(c.workspace, c.runId, await save(c, state(c, [first])));
  const marker = path.join(c.root, '.material-state-lock'); await fs.mkdir(marker);
  const file = await save(c, state(c, [second]));
  await assert.rejects(captureMaterial(c.workspace, c.runId, file), /material-writer-active/);
  assert((await fs.stat(marker)).isDirectory());
  assert.equal(materialSubmissions(await readJson(c.root, 'workbench/material-state.json')).length, 1);
  await fs.rmdir(marker);
  assert.equal(materialSubmissions((await captureMaterial(c.workspace, c.runId, file)).state).length, 2);
});

test('material receipts: mismatched receipt payload hash projects a conflict and never replays as already applied', async t => {
  const c = await setup(t), s = await submission(c), changed = structuredClone(s.operation); changed.input.note = 'Receipt changed';
  const r = { status: 'applied', operation_hash: hash(s.operation), operation: changed, result: { status: 'synthetic' } };
  await writeJson(c.root, 'workbench/material-receipts/' + s.id + '.json', r);
  const projected = await materialReceiptProjection(c.root, state(c, [s]));
  assert.equal(projected[s.id].status, 'conflict'); assert.equal(projected[s.id].error, 'material-receipt-changed');
  await assert.rejects(applyMaterial(c.workspace, c.runId, await save(c, state(c, [s]))), /material-receipt-changed/);
  assert.deepEqual(await receipt(c, s.id), r);
});

test('material receipts: missing approval observations fail before dispatch', async t => {
  const c = await setup(t), s = await submission(c, 'research', 'approve-review'); s.operation.input.checks = {};
  await assert.rejects(applyMaterial(c.workspace, c.runId, await save(c, state(c, [s]))), /canvas-observations-required/);
  const r = await receipt(c, s.id); assert.equal(r.status, 'conflict'); assert.equal(r.dispatched, false);
  await assert.rejects(fs.stat(path.join(c.root, 'research-lock.json')), { code: 'ENOENT' });
});

test('material receipts: failure after a stage write is durable unknown and cannot replay the decision', async t => {
  const c = await setup(t), s = await submission(c, 'research', 'approve-review'), file = await save(c, state(c, [s]));
  const rename = fs.rename;
  const mock = t.mock.method(fs, 'rename', async (source, destination) => {
    if (destination.startsWith(path.join(c.root, 'workbench/approvals/'))) throw Error('synthetic-after-stage-write');
    return rename(source, destination);
  });
  await assert.rejects(applyMaterial(c.workspace, c.runId, file), /synthetic-after-stage-write/);
  mock.mock.restore();
  const lock = await fs.readFile(path.join(c.root, 'research-lock.json'));
  const r = await receipt(c, s.id); assert.equal(r.status, 'outcome-unknown'); assert.equal(r.automatic_retry, false);
  await assert.rejects(applyMaterial(c.workspace, c.runId, file), /material-submission-outcome-unknown/);
  assert.deepEqual(await fs.readFile(path.join(c.root, 'research-lock.json')), lock);
  assert.deepEqual(await receipt(c, s.id), r);
});

test('material receipts: reimporting an old HTML submission cannot revive an explicitly withdrawn decision', async t => {
  const c = await setup(t), original = await submission(c, 'research', 'approve-review');
  const originalFile = await save(c, state(c, [original]));
  await captureMaterial(c.workspace, c.runId, originalFile);
  await captureMaterial(c.workspace, c.runId, await save(c, state(c, [], { submission_history: [{ ...original, status: 'withdrawn', recorded_at: new Date().toISOString() }] })));
  await assert.rejects(applyMaterial(c.workspace, c.runId, originalFile), /material-submission-withdrawn/);
  assert.equal(materialSubmissions(await readJson(c.root, 'workbench/material-state.json')).length, 0);
  await assert.rejects(fs.stat(path.join(c.root, 'research-lock.json')), { code: 'ENOENT' });
  await assert.rejects(receipt(c, original.id), { code: 'ENOENT' });
});

test('material receipts: reusing an id with changed content conflicts even when the original survives only in history', async t => {
  const c = await setup(t), original = await submission(c), variant = structuredClone(original);
  variant.operation.input.note = 'Reused historical id with changed contents';
  await captureMaterial(c.workspace, c.runId, await save(c, state(c, [], { submission_history: [{ ...original, status: 'withdrawn', recorded_at: new Date().toISOString() }] })));
  await assert.rejects(applyMaterial(c.workspace, c.runId, await save(c, state(c, [variant]))), /material-submission-changed/);
  const merged = await readJson(c.root, 'workbench/material-state.json');
  assert.equal(materialSubmissions(merged).length, 1); assert.equal(merged.submission_history.length, 1);
  assert.equal((await materialReceiptProjection(c.root, merged))[original.id].conflicts.length, 2);
  await assert.rejects(fs.stat(path.join(c.root, 'workbench/feedback.json')), { code: 'ENOENT' });
});
