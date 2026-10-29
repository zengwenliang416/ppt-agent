import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { hash, writeJson, readJson, writeBytes } from '../skills/_shared/scripts/run-files.mjs';
import { assertNoWorkbenchMarks } from '../skills/_shared/scripts/workbench-feedback.mjs';
import { initializeRun } from '../skills/ppt/scripts/intake.mjs';
import { workbenchSnapshot, digest } from '../skills/ppt/scripts/workbench-model.mjs';
import { workbenchAction } from '../skills/ppt/scripts/workbench-actions.mjs';
import { buildRunWorkbench, startWorkbench } from '../skills/ppt/scripts/workbench.mjs';
import { inspectCheckpoint } from '../skills/ppt/scripts/checkpoint.mjs';
import { setup } from './fixtures/material.mjs';
import { buildMaterialPack } from '../skills/ppt-content/scripts/material-pack.mjs';
import { saveNarrative, readNarrativeDraft, narrativeContext, approveNarrative } from '../skills/ppt-content/scripts/narrative.mjs';

async function empty(t) {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'ppt-live-'));
  t.after(() => fs.rm(workspace, { recursive: true, force: true }));
  await initializeRun({ workspace, runId: 'sample', input: { intent: 'new-deck', text: '真实任务入口的合成测试', reason: 'Synthetic test' } });
  return { workspace, runId: 'sample', root: path.join(workspace, 'openspec/changes/sample') };
}
async function narrative(t) {
  const c = await setup(t); await buildMaterialPack(c.workspace, c.runId, c.input);
  const plan = { candidate_id: 'main', framework: 'pyramid', rationale: 'synthetic', core_message: 'Test real Run adapter',
    sections: [{ section_id: 'main', title: 'Main' }], pages: ['setup','proof','climax','resolution','action'].map((role,i) => ({
      page_id: 'p' + i, section_id: 'main', role, conclusion: 'Conclusion ' + i, seconds: 60, module_ids: ['core'] })) };
  await saveNarrative(c.workspace, c.runId, { candidates: [plan], selected_candidate_id: 'main' }); return c;
}
const response = s => ({ schema_version: 1, stage: 'narrative-canvas', decision: 'adjust-structure', approvals_written: false,
  submitted_at: new Date().toISOString(), review_hash: s.snapshot_hash, section_order: s.model.chapters.map(c => c.id), page_orders: null,
  nodes: [{ kind: 'page', id: 'p1', title: 'Changed supported conclusion', summary: '讲述重点' }], style_id: null, marks: [] });

test('empty Run canvas uses real missing fields, direct brief writes and stale replay rejection', async t => {
  const c = await empty(t), s = await workbenchSnapshot(c.workspace, c.runId);
  assert.equal(s.model.demo, false); assert.equal(s.model.chapters.length, 0);
  const fields = Object.fromEntries(s.model.intake.fields.filter(f => f.required).map(f => [f.name, { value: f.kind === 'number' ? 5 : f.kind === 'select' ? 'public' : '用户填写' }]));
  const action = { type: 'brief', input: { schema_version: 1, stage: 'brief', decision: 'provide-fields', approvals_written: false, review_hash: s.model.intake.review_hash, fields } };
  assert.equal((await workbenchAction(c.workspace, c.runId, action)).approvals_written, 0);
  assert.equal((await readJson(c.root, 'brief-draft.json')).fields.audience.origin, 'user_explicit');
  await assert.rejects(workbenchAction(c.workspace, c.runId, action), /stale-brief/);
  const output = await buildRunWorkbench(c.workspace, c.runId);
  assert((await fs.readFile(output.output, 'utf8')).includes('用户填写'));
  await assert.rejects(fs.stat(path.join(c.root, 'research-lock.json')), { code: 'ENOENT' });
});

test('canvas changes go through canonical operation history and reject stale or invalid batches', async t => {
  const c = await narrative(t), s = await workbenchSnapshot(c.workspace, c.runId), input = response(s);
  await workbenchAction(c.workspace, c.runId, { type: 'structure', input });
  const draft = await readNarrativeDraft(await narrativeContext(c.workspace, c.runId));
  assert.equal(draft.plan.pages[1].conclusion, input.nodes[0].title);
  assert.equal(draft.plan.pages[1].summary, '讲述重点');
  assert(draft.plan.revision.operation_hash);
  await assert.rejects(workbenchAction(c.workspace, c.runId, { type: 'structure', input }), /stale-workbench/);
  const fresh = await workbenchSnapshot(c.workspace, c.runId), bad = response(fresh);
  bad.page_orders = { main: ['p4', 'p3', 'p2', 'p1', 'p0'] };
  const before = await fs.readFile(path.join(c.root, 'narrative/narrative-plan.json'));
  await assert.rejects(workbenchAction(c.workspace, c.runId, { type: 'structure', input: bad }), /narrative-operation-invalid/);
  assert.deepEqual(await fs.readFile(path.join(c.root, 'narrative/narrative-plan.json')), before);
});

test('locked structure requires exact impact confirmation and never silently approves the replacement', async t => {
  const c = await narrative(t), plan = await readJson(c.root, 'narrative/narrative-plan.json');
  await approveNarrative(c.workspace, c.runId, { scope: 'narrative', decision: 'approve', approved_by: 'user', approved_at: new Date().toISOString(), user_message_ref: 'synthetic', plan_hash: hash(plan) });
  const s = await workbenchSnapshot(c.workspace, c.runId), input = response(s), action = { type: 'structure', input };
  const preview = await workbenchAction(c.workspace, c.runId, action);
  assert.equal(preview.status, 'revision-confirmation-required');
  assert(await readJson(c.root, 'narrative/narrative-lock.json'));
  await assert.rejects(workbenchAction(c.workspace, c.runId, { ...action, confirmation: { decision: 'apply-revision', review_hash: 'bad' } }), /confirmation-required/);
  await workbenchAction(c.workspace, c.runId, { ...action, confirmation: { decision: 'apply-revision', review_hash: preview.review_hash } });
  assert.equal(await readJson(c.root, 'narrative/narrative-lock.json'), null);
  assert.equal((await readNarrativeDraft(await narrativeContext(c.workspace, c.runId))).plan.pages[1].conclusion, input.nodes[0].title);
});

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWAAAAABJRU5ErkJggg==','base64');
async function selectedImage(c, bytes = png) {
  const id = digest(bytes), folder = 'imagegen/final/compositions/' + id;
  const manifest = { page_id: 'p1', composition_hash: id, files: { composite: folder + '/composite.png' }, hashes: { composite: digest(bytes) } };
  await writeBytes(c.root, manifest.files.composite, bytes); await writeJson(c.root, folder + '/manifest.json', manifest);
  await writeJson(c.root, 'imagegen/final/composition-selections/p1.json', { composition_hash: id, manifest_hash: hash(manifest) });
}
test('pixel-bound marks enter resume/gates; old pixels cannot resolve and new pixels require explicit review', async t => {
  const c = await narrative(t); await selectedImage(c);
  const s = await workbenchSnapshot(c.workspace, c.runId);
  const input = { kind: 'mark', review_hash: s.snapshot_hash, page_id: 'p1', stage: 'final', region_id: 'visual', image_hash: digest(png), box: { x: .2, y: .2, width: .3, height: .3 }, note: '修改此区域' };
  const result = await workbenchAction(c.workspace, c.runId, { type: 'feedback', input });
  assert.equal((await inspectCheckpoint(c.workspace, c.runId)).next_step, 'process-workbench-feedback');
  await assert.rejects(assertNoWorkbenchMarks(c.root), /unresolved/);
  let fresh = await workbenchSnapshot(c.workspace, c.runId);
  await assert.rejects(workbenchAction(c.workspace, c.runId, { type: 'resolve', input: { id: result.id, review_hash: fresh.snapshot_hash, decision: 'resolve', evidence: '用户核对' } }), /new-image/);
  await selectedImage(c, Buffer.concat([png, Buffer.from('new test version')]));
  fresh = await workbenchSnapshot(c.workspace, c.runId);
  await workbenchAction(c.workspace, c.runId, { type: 'resolve', input: { id: result.id, review_hash: fresh.snapshot_hash, decision: 'resolve', evidence: '用户核对新图已修正' } });
  await assertNoWorkbenchMarks(c.root);
  await assert.rejects(workbenchAction(c.workspace, c.runId, { type: 'feedback', input: { ...input, review_hash: (await workbenchSnapshot(c.workspace, c.runId)).snapshot_hash } }), /current-workbench-image/);
});

test('style choice persists candidate identity but never creates a style approval', async t => {
  const c = await empty(t);
  const plan = { candidates: [{ direction: { candidate_id: 'calm', name: '安静', rationale: '测试候选' } }] };
  const receipt = { image_hash: digest(png) };
  await writeJson(c.root, 'imagegen/style/plan.json', plan);
  await writeJson(c.root, 'imagegen/style/candidates/calm/receipt.json', receipt);
  await writeJson(c.root, 'imagegen/style/candidates/calm/state.json', { status: 'succeeded', plan_hash: hash(plan), receipt_hash: hash(receipt) });
  await writeBytes(c.root, 'imagegen/style/candidates/calm/image.png', png);
  const s = await workbenchSnapshot(c.workspace, c.runId);
  await workbenchAction(c.workspace, c.runId, { type: 'feedback', input: { kind: 'style', review_hash: s.snapshot_hash, candidate_id: 'calm' } });
  assert.equal((await inspectCheckpoint(c.workspace, c.runId)).feedback[0].candidate_id, 'calm');
  await assert.rejects(fs.stat(path.join(c.root, 'style-lock.json')), { code: 'ENOENT' });
});

test('material image marks validate the entire batch before recording and enter the canonical feedback gate', async t => {
  const c=await narrative(t);await selectedImage(c);const s=await workbenchSnapshot(c.workspace,c.runId);
  const mark={page_id:'p1',stage:'final',region_id:'visual',image_hash:digest(png),box:{x:.1,y:.1,width:.2,height:.2},note:'合成图片修改意见'};
  await assert.rejects(workbenchAction(c.workspace,c.runId,{type:'feedback-marks',input:{review_hash:s.snapshot_hash,marks:[mark,{...mark,image_hash:'0'.repeat(64)}]}}),/current-workbench-image/);
  assert.equal((await workbenchSnapshot(c.workspace,c.runId)).feedback.items.length,0);
  const result=await workbenchAction(c.workspace,c.runId,{type:'feedback-marks',input:{review_hash:s.snapshot_hash,marks:[mark,{...mark,note:'另一区域',box:{x:.6,y:.6,width:.2,height:.2}}]}});
  assert.equal(result.ids.length,2);assert.equal(result.approvals_written,0);
  assert.equal((await inspectCheckpoint(c.workspace,c.runId)).next_step,'process-workbench-feedback');
});

test('live service denies unauthenticated, cross-origin, traversal and unknown operations; submits real brief', async t => {
  const c = await empty(t), server = await startWorkbench(c); t.after(server.close);
  const token = new URL(server.url).hash.slice(1), headers = { Authorization: 'Bearer ' + token };
  assert.equal((await fetch(server.origin + '/view')).status, 403);
  const view = await fetch(server.origin + '/view', { headers }); assert.equal(view.status, 200);
  const html = await view.text(); assert(html.includes('workbench-live') || html.includes('pptWorkbenchLive')); assert(html.includes("connect-src 'self'"));
  assert.equal((await fetch(server.origin + '/snapshot', { headers: { ...headers, Origin: 'https://evil.example' } })).status, 403);
  assert.equal((await fetch(server.origin + '/artifact/%2e%2e%2fauth.json', { headers })).status, 409);
  const s = await workbenchSnapshot(c.workspace, c.runId);
  const fields = Object.fromEntries(s.model.intake.fields.filter(f => f.required).map(f => [f.name, { value: f.kind === 'number' ? 5 : f.kind === 'select' ? 'public' : 'HTTP用户输入' }]));
  const action = { type: 'brief', input: { schema_version: 1, stage: 'brief', decision: 'provide-fields', approvals_written: false, review_hash: s.model.intake.review_hash, fields } };
  const result = await fetch(server.origin + '/operation', { method: 'POST', headers: { ...headers, Origin: server.origin, 'Content-Type': 'application/json' }, body: JSON.stringify(action) });
  assert.equal(result.status, 200); assert.equal((await readJson(c.root, 'brief-draft.json')).fields.purpose.value, 'HTTP用户输入');
});

test('symlinked media and changed selected bytes are refused before rendering', async t => {
  const c = await narrative(t); await selectedImage(c);
  const s = await workbenchSnapshot(c.workspace, c.runId), file = s.media['final:p1'].file;
  await fs.writeFile(path.join(c.root, file), 'changed');
  await assert.rejects(workbenchSnapshot(c.workspace, c.runId), /hash-mismatch/);
  await fs.unlink(path.join(c.root, file)); await fs.symlink('/etc/hosts', path.join(c.root, file));
  await assert.rejects(workbenchSnapshot(c.workspace, c.runId), e => e.code === 'ELOOP');
});
