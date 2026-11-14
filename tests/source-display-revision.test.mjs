import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { layoutFixture, system } from './fixtures/layout.mjs';
import { hash, readJson, optionalJson } from '../skills/_shared/scripts/run-files.mjs';
import { approveNarrative, approvePageSpecs, applyPageOperation, validateNarrativeLock } from '../skills/ppt-content/scripts/narrative.mjs';
import { previewNarrativeRevision, applyNarrativeRevision, recoverNarrativeRevision, previewPageReuse, restorePageSpecs } from '../skills/ppt/scripts/amend-narrative.mjs';
import { prepareLayoutCalibration } from '../skills/ppt-imagegen/scripts/layout-preview.mjs';
import { inspectCheckpoint } from '../skills/ppt/scripts/checkpoint.mjs';

const decision = (scope, extra) => ({ scope, decision: 'approve', approved_by: 'user', approved_at: new Date().toISOString(),
  user_message_ref: 'synthetic:source-display-revision-only', ...extra });
const write = async (c, file, value) => { await fs.mkdir(path.dirname(path.join(c.root, file)), { recursive: true }); await fs.writeFile(path.join(c.root, file), JSON.stringify(value)); };
const absent = (c, file) => assert.rejects(fs.lstat(path.join(c.root, file)), { code: 'ENOENT' });
async function request(c) {
  return { schema_version: 1, kind: 'narrative', operation: { schema_version: 1, actor: 'user', timestamp: new Date().toISOString(),
    reason: 'Synthetic display revision', before_hash: hash(await readJson(c.root, 'narrative/narrative-plan.json')),
    type: 'set-source-display', value: { source_display: 'hide' } } };
}
async function seeded(t) {
  const c = await layoutFixture(t);
  const artifacts = {
    'imagegen/layout/smoke/layout-smoke-approval.json': { approval: 'synthetic-old-smoke' },
    'imagegen/layout/layout-lock.json': { approval: 'synthetic-old-layout' },
    'imagegen/layout/visual-jobs/old/job.json': { request: 'synthetic-old-request' },
    'imagegen/layout/visual-jobs/old/state.json': { status: 'dispatched', job_hash: 'synthetic-unknown-outcome' },
    'imagegen/layout/visual-jobs/old/authorization.json': { approved: 'synthetic-once' },
    'imagegen/final/final-image-lock.json': { approval: 'synthetic-old-final' },
    'imagegen/final/jobs/old/receipt.json': { response: 'synthetic-old-response' },
    'editable-ppt/editable-ppt-lock.json': { approval: 'synthetic-old-editable' },
    'delivery/delivery-lock.json': { approval: 'synthetic-old-delivery' },
    'output/delivery-manifest.json': { files: ['synthetic-old-ppt'] },
    '.output-staging-synthetic/delivery-manifest.json': { pending: 'synthetic-old-output' },
    '.output-rollback-synthetic/delivery-manifest.json': { prior: 'synthetic-old-output' },
    'layout-lock.json': { approval: 'synthetic-root-lock' },
    'workbench/execution-authorizations.json': { items: [{ request_hash: 'synthetic-old-request' }] },
    'workbench/execution-approvals/old.json': { approved: 'synthetic-old-request' },
  };
  for (const [file, value] of Object.entries(artifacts)) await write(c, file, value);
  await write(c, 'imagegen/style/synthetic-evidence.json', { retain: true });
  await fs.writeFile(path.join(c.root, 'imagegen/layout/old-image.png'), Buffer.from([0, 1, 2, 3, 255]));
  return { ...c, artifacts };
}
async function apply(c, operation = null) {
  const input = operation ?? await request(c), preview = await previewNarrativeRevision(c.workspace, c.runId, input);
  const result = await applyNarrativeRevision(c.workspace, c.runId, input, decision('narrative-revision', { review_hash: preview.review_hash }));
  return { preview, result, history: 'narrative/downstream-history/' + result.revision_hash };
}

test('source display revision binds all downstream bytes, preserves evidence and invalidates old authorizations', async t => {
  const c = await seeded(t), input = await request(c), preview = await previewNarrativeRevision(c.workspace, c.runId, input);
  assert.equal(preview.review.impact.review_required_page_ids.length, c.pages.length);
  assert.deepEqual(preview.review.impact.reusable_page_ids, []);
  assert(preview.review.impact.invalidated_locks.includes('layout-smoke'));
  assert(preview.review.impact.downstream.history_path.includes('<revision_hash>'));
  const layout = preview.review.impact.downstream.paths.find(x => x.source === 'imagegen/layout');
  assert(layout.snapshot.entries.some(x => x.path === 'old-image.png' && x.bytes === 5 && /^[a-f0-9]{64}$/.test(x.sha256)));
  assert.deepEqual(layout.snapshot.provider_states.map(s => [s.status, s.outcome_unknown, s.automatic_retry]), [['dispatched', true, false]]);
  const upstream = await fs.readFile(path.join(c.root, 'requirements-lock.json'));
  await assert.rejects(applyNarrativeRevision(c.workspace, c.runId, input, decision('narrative-revision', { review_hash: 'stale' })), /stale-revision-decision/);
  for (const [file, value] of Object.entries(c.artifacts)) assert.deepEqual(await readJson(c.root, file), value);
  const { result, history } = await apply(c, input);
  for (const [file, value] of Object.entries(c.artifacts)) { await absent(c, file); assert.deepEqual(await readJson(c.root, history + '/' + file), value); }
  assert.deepEqual(await fs.readFile(path.join(c.root, history, 'imagegen/layout/old-image.png')), Buffer.from([0, 1, 2, 3, 255]));
  assert.deepEqual(await fs.readFile(path.join(c.root, 'requirements-lock.json')), upstream);
  assert.deepEqual(await readJson(c.root, 'imagegen/style/synthetic-evidence.json'), { retain: true });
  assert.equal((await readJson(c.root, history + '/manifest.json')).transfer_hash, preview.review.impact.downstream.transfer_hash);
  assert((await fs.readFile(path.join(c.root, history, 'index.html'), 'utf8')).includes('不得自动重发'));
  assert.equal(result.status, 'narrative_review');
  assert.equal((await inspectCheckpoint(c.workspace, c.runId)).stage, 'narrative_review');
  assert.equal((await recoverNarrativeRevision(c.workspace, c.runId)).already_complete, true);
});

test('other operations remain bounded even when explicitly approved', async t => {
  const c = await seeded(t), input = await request(c);
  input.operation.type = 'reorder-pages'; input.operation.value = c.pages.map(p => p.page_id).reverse();
  await assert.rejects(previewNarrativeRevision(c.workspace, c.runId, input), /downstream-revision-not-supported/);
  assert.deepEqual(await readJson(c.root, 'imagegen/layout/layout-lock.json'), c.artifacts['imagegen/layout/layout-lock.json']);
});

test('new downstream evidence after preview rejects the exact old confirmation before journaling', async t => {
  const c = await seeded(t), input = await request(c), preview = await previewNarrativeRevision(c.workspace, c.runId, input);
  await write(c, 'imagegen/layout/visual-jobs/old/state.json', { status: 'succeeded', job_hash: 'synthetic-unknown-outcome' });
  await assert.rejects(applyNarrativeRevision(c.workspace, c.runId, input, decision('narrative-revision', { review_hash: preview.review_hash })), /stale-revision-decision/);
  assert.equal(await optionalJson(c.root, 'narrative/revision-state.json'), null);
  assert.equal((await readJson(c.root, 'imagegen/layout/visual-jobs/old/state.json')).status, 'succeeded');
});

async function interrupted(t) {
  const c = await seeded(t), input = await request(c), preview = await previewNarrativeRevision(c.workspace, c.runId, input);
  const rename = fs.rename;
  const root = await fs.realpath(c.root);
  const fault = t.mock.method(fs, 'rename', async (from, to) => {
    if (from === path.join(root, 'imagegen/final')) throw Object.assign(new Error('synthetic-move-failure'), { code: 'EIO' });
    return rename(from, to);
  });
  await assert.rejects(applyNarrativeRevision(c.workspace, c.runId, input, decision('narrative-revision', { review_hash: preview.review_hash })), { code: 'EIO' });
  fault.mock.restore();
  const state = await readJson(c.root, 'narrative/revision-state.json');
  assert.equal(state.status, 'pending');
  await absent(c, 'imagegen/layout');
  assert.equal((await inspectCheckpoint(c.workspace, c.runId)).next_step, 'recover-narrative-revision');
  await assert.rejects(validateNarrativeLock(c.workspace, c.runId), /narrative-revision-recovery-required/);
  return { ...c, history: 'narrative/downstream-history/' + state.revision_hash };
}

test('interrupted atomic history transfers recover without replaying provider requests', async t => {
  const c = await interrupted(t);
  assert.equal((await recoverNarrativeRevision(c.workspace, c.runId)).status, 'narrative_review');
  assert.equal((await recoverNarrativeRevision(c.workspace, c.runId)).already_complete, true);
  for (const [file, value] of Object.entries(c.artifacts)) { await absent(c, file); assert.deepEqual(await readJson(c.root, c.history + '/' + file), value); }
});

test('recovery refuses intervening source edits, duplicated paths and history tampering before more moves', async t => {
  for (const scenario of ['source', 'duplicate', 'history', 'new-path', 'new-staging']) {
    const c = await interrupted(t);
    if (scenario === 'source') await write(c, 'imagegen/final/intervening.json', { external: true });
    if (scenario === 'duplicate') await write(c, 'imagegen/layout/new.json', { external: true });
    if (scenario === 'history') await write(c, c.history + '/imagegen/layout/visual-jobs/old/job.json', { tampered: true });
    if (scenario === 'new-path') await write(c, 'delivery-lock.json', { external: true });
    if (scenario === 'new-staging') await write(c, '.output-staging-new/external.json', { external: true });
    await assert.rejects(recoverNarrativeRevision(c.workspace, c.runId), /downstream-revision-recovery-conflict/);
    assert.deepEqual(await readJson(c.root, 'editable-ppt/editable-ppt-lock.json'), c.artifacts['editable-ppt/editable-ppt-lock.json']);
    assert.equal((await readJson(c.root, 'narrative/revision-state.json')).status, 'pending');
  }
});

test('downstream symlinks are rejected without moving the link or its target', async t => {
  const c = await seeded(t), target = path.join(c.workspace, 'private-evidence.txt');
  await fs.writeFile(target, 'retained'); await fs.symlink(target, path.join(c.root, 'imagegen/layout/unsafe.txt'));
  await assert.rejects(previewNarrativeRevision(c.workspace, c.runId, await request(c)), /unsafe-downstream-artifact/);
  assert.equal(await fs.readFile(target, 'utf8'), 'retained');
});

test('history manifest or entry edits block recovery without being overwritten', async t => {
  for (const file of ['manifest.json', 'index.html']) {
    const c = await interrupted(t), target = path.join(c.root, c.history, file);
    await fs.writeFile(target, 'external history edit');
    await assert.rejects(recoverNarrativeRevision(c.workspace, c.runId), /downstream-history-manifest-conflict/);
    assert.equal(await fs.readFile(target, 'utf8'), 'external history edit');
    assert.deepEqual(await readJson(c.root, 'imagegen/final/final-image-lock.json'), c.artifacts['imagegen/final/final-image-lock.json']);
  }
});

const options = { node_modules: process.env.PPT_AGENT_NODE_MODULES, font_file: process.env.PPT_AGENT_TEST_FONT };
test('new preparation requires fresh narrative/pages approval and does not inherit old smoke', { skip: !options.font_file }, async t => {
  const c = await layoutFixture(t);
  const initial = await prepareLayoutCalibration(c.workspace, c.runId, system, options);
  await write(c, 'imagegen/layout/smoke/layout-smoke-approval.json', { synthetic: true });
  await write(c, 'workbench/execution-authorizations.json', { items: [{ request_hash: 'old' }] });
  const { result, history } = await apply(c);
  await assert.rejects(prepareLayoutCalibration(c.workspace, c.runId, system, options), /narrative-approval-required/);
  await approveNarrative(c.workspace, c.runId, decision('narrative', { plan_hash: result.plan_hash }));
  const reuse = await previewPageReuse(c.workspace, c.runId);
  assert.deepEqual(reuse.reusable_page_hashes, {});
  const plan = await readJson(c.root, 'narrative/narrative-plan.json');
  const replacements = c.pages.map(p => ({ ...p, visual_plan: plan.pages.find(n => n.page_id === p.page_id).visual_plan }));
  await restorePageSpecs(c.workspace, c.runId, { reuse_hash: reuse.reuse_hash, replacements });
  for (const p of replacements) await applyPageOperation(c.workspace, c.runId, {
    schema_version: 1, type: 'set-review-status', actor: 'user', timestamp: new Date().toISOString(), reason: 'Synthetic fresh review',
    page_id: p.page_id, before_hash: hash(await readJson(c.root, 'narrative/page-specs.json')), value: 'ready',
  });
  await approvePageSpecs(c.workspace, c.runId, decision('page-specs', { page_specs_hash: hash(await readJson(c.root, 'narrative/page-specs.json')) }));
  const prepared = await prepareLayoutCalibration(c.workspace, c.runId, system, options);
  assert.notEqual(prepared.plan_hash, initial.plan_hash);
  assert.equal(prepared.pages.length, 3);
  assert(prepared.pages.every(p => p.status === 'placeholder'));
  await absent(c, 'imagegen/layout/smoke/layout-smoke-approval.json');
  await absent(c, 'workbench/execution-authorizations.json');
  assert.deepEqual(await readJson(c.root, history + '/imagegen/layout/smoke/layout-smoke-approval.json'), { synthetic: true });
});
