import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { initializeRun } from '../skills/ppt/scripts/intake.mjs';
import { startWorkbench, findWorkbenchSession, buildRunWorkbench } from '../skills/ppt/scripts/workbench.mjs';
import { materialIdentity } from '../skills/ppt/scripts/workbench-material.mjs';
import { prepareResearch, aggregateResearch } from '../skills/ppt-research/scripts/research.mjs';
import { canvasReview } from '../skills/ppt/scripts/canvas-review.mjs';
import { workbenchSnapshot } from '../skills/ppt/scripts/workbench-model.mjs';
import { readJson, writeJson, hash } from '../skills/_shared/scripts/run-files.mjs';
import { fixture } from './fixtures/research.mjs';

async function setup(t, research = false) {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'ppt-persistence-'));
  t.after(() => fs.rm(workspace, { recursive: true, force: true }));
  const c = { ...fixture(), workspace, runId: 'sample' };
  await initializeRun({ workspace, runId: c.runId, input: { intent: 'new-deck', text: 'Synthetic persistence test', reason: 'No real user approval' } });
  c.root = await fs.realpath(path.join(workspace, 'openspec/changes/sample'));
  if (research) { await prepareResearch(workspace, c.runId, c.brief, c.plan); await aggregateResearch(workspace, c.runId, c.tracks); }
  const server = await startWorkbench({ ...c, reuse: true });
  t.after(server.close);
  const token = new URL(server.url).hash.slice(1);
  const headers = { Authorization: 'Bearer ' + token, Origin: server.origin, 'Content-Type': 'application/json' };
  const post = (url, body, extra = {}) => fetch(server.origin + url, { method: 'POST', headers: { ...headers, ...extra }, body: JSON.stringify(body) });
  return { ...c, server, token, headers, post };
}
const state = c => ({ schema_version: 1, run_id: c.runId, material_id: materialIdentity(c.root), updated_at: new Date().toISOString(), drafts: {}, submission: null });
async function operation(c) {
  const view = await canvasReview(c.workspace, c.runId, 'research');
  return { id: crypto.randomUUID(), operation: { schema_version: 1, run_id: c.runId, base_snapshot_hash: (await workbenchSnapshot(c.workspace, c.runId)).snapshot_hash,
    type: 'review-opinion', input: { stage: 'research', content_hash: view.content_hash, decision: 'comment', note: 'Synthetic persisted opinion' }, actor: 'user', submitted_at: new Date().toISOString() } };
}

test('autosave replaces bounded draft state, writes no approval or HTML history, and refuses stale/cross-run/cross-origin writes', async t => {
  const c = await setup(t), draft = state(c); let base = hash(null);
  for (let i = 0; i < 25; i++) {
    draft.updated_at = new Date(Date.now() + i).toISOString(); draft.drafts['research/' + 'a'.repeat(64)] = { note: '第 ' + i + ' 次草稿' };
    const response = await c.post('/material-state', { state: draft, base_state_hash: base });
    assert.equal(response.status, 200); const result = await response.json(); base = result.state_hash;
    assert.equal(result.approvals_written, 0);
  }
  assert.equal((await readJson(c.root, 'workbench/material-state.json')).drafts['research/' + 'a'.repeat(64)].note, '第 24 次草稿');
  assert.deepEqual((await fs.readdir(path.join(c.root, 'workbench'))).sort(), ['material-state.json','session.json']);
  assert.equal((await c.post('/material-state', { state: draft, base_state_hash: hash(null) })).status, 409);
  assert.equal((await c.post('/material-state', { state: { ...draft, run_id: 'other' }, base_state_hash: base })).status, 409);
  assert.equal((await c.post('/material-state', { state: draft, base_state_hash: base }, { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await fetch(c.server.origin + '/material-state')).status, 403);
  await assert.rejects(fs.stat(path.join(c.root, 'research-lock.json')), { code: 'ENOENT' });
});

test('all live explicit operations have durable matching receipts, replay idempotently, and block uncertain operations with new IDs', async t => {
  const c = await setup(t, true), submission = await operation(c), body = { material_id: materialIdentity(c.root), submission };
  const first = await c.post('/material-operation', body); assert.equal(first.status, 200);
  const result = await first.json(); assert.equal(result.receipt.status, 'applied'); assert.deepEqual(result.receipt.operation, submission.operation);
  assert.equal((await (await c.post('/material-operation', body)).json()).status, 'already-applied');
  assert.equal((await readJson(c.root, 'workbench/feedback.json')).items.length, 1);
  const uncertain = await operation(c); uncertain.operation.input.note = 'Synthetic uncertain dispatch';
  await writeJson(c.root, 'workbench/material-receipts/' + uncertain.id + '.json', { status: 'applying', operation: uncertain.operation, operation_hash: hash(uncertain.operation) });
  const freshId = { ...uncertain, id: crypto.randomUUID(), operation: { ...uncertain.operation, submitted_at: new Date().toISOString() } };
  const blocked = await c.post('/material-operation', { material_id: materialIdentity(c.root), submission: freshId });
  assert.equal(blocked.status, 409); assert.equal((await blocked.json()).error, 'material-submission-outcome-unknown');
  assert.equal((await readJson(c.root, 'workbench/feedback.json')).items.length, 1);
});

test('live session reuses one origin without persisting an authentication token and expired sessions stop cleanly', async t => {
  const c = await setup(t);
  const other = await startWorkbench({ ...c, reuse: true });
  assert.equal(other.reused, true); assert.equal(other.url, c.server.origin + '/');
  assert.equal((await findWorkbenchSession(c.workspace, c.runId)).origin, c.server.origin);
  assert(!(await fs.readFile(path.join(c.root, 'workbench/session.json'), 'utf8')).includes(c.token));
  assert.equal((await fetch(c.server.origin + '/session')).status, 403);
  const response = await fetch(c.server.origin + '/view', { headers: c.headers });
  const cookie = response.headers.get('set-cookie').split(';')[0]; await response.text();
  const auth = await fetch(c.server.origin + '/session', { headers: { Cookie: cookie } });
  assert.equal((await auth.json()).token, c.token);
  const renewed = await startWorkbench({ ...c, reuse: true, renew: true }); t.after(renewed.close);
  assert.notEqual(renewed.origin, c.server.origin);
  const freshToken = new URL(renewed.url).hash.slice(1);
  assert.equal((await fetch(renewed.origin + '/session', { headers: { Authorization: 'Bearer ' + freshToken } })).status, 200);
  await c.server.close(); await c.server.close();
  assert.equal((await findWorkbenchSession(c.workspace, c.runId)).origin, renewed.origin);
  await renewed.close(); assert.equal(await findWorkbenchSession(c.workspace, c.runId), null);
});

test('browser saves drafts to Run, restores in a new tab, submits explicitly without downloads, and preserves unknown outcomes', async t => {
  const c = await setup(t, true);
  const modules = process.env.PPT_AGENT_NODE_MODULES ?? path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules');
  const { chromium } = createRequire(path.join(modules, '.persistence-browser.cjs'))('playwright');
  const browser = await chromium.launch({ headless: true, channel: 'chrome' }); t.after(() => browser.close());
  const context = await browser.newContext(), page = await context.newPage(); let downloads = 0;
  const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('download', () => downloads++);
  await page.goto(c.server.url); await page.locator('#canvas-review-open').click();
  await page.locator('[data-approve]').click();
  await page.locator('#canvas-review-note').fill('合成自动保存草稿，不是批准');
  await page.waitForFunction(() => document.getElementById('material-status').textContent.includes('草稿已保存到当前任务'));
  assert.match(JSON.stringify(await readJson(c.root, 'workbench/material-state.json')), /合成自动保存草稿/);
  await assert.rejects(fs.stat(path.join(c.root, 'research-lock.json')), { code: 'ENOENT' });
  assert.equal(new URL(page.url()).hash, '');
  const reopened = await context.newPage(); await reopened.goto(c.server.origin + '/');
  await reopened.locator('#canvas-review-open').click();
  assert.equal(await reopened.locator('#canvas-review-note').inputValue(), '合成自动保存草稿，不是批准');
  await reopened.close();
  for (const checkbox of await page.locator('#canvas-review input[type=checkbox]').all()) await checkbox.check();
  await page.getByRole('button', { name: '提交确认', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.canvas-review-status')?.dataset.state === 'approved');
  const receipts = await fs.readdir(path.join(c.root, 'workbench/material-receipts'));
  assert.equal(receipts.length, 1); assert.equal((await readJson(c.root, 'workbench/material-receipts/' + receipts[0])).status, 'applied');
  assert.equal(downloads, 0); assert.deepEqual(errors, []);
  // Network failure is not success and does not automatically replay.
  let calls = 0; await page.route('**/material-operation', route => { calls++; return route.abort(); });
  const pending = await page.evaluate(async () => {
    try { await window.pptWorkbenchMaterial.submit({ type: 'review-opinion', input: { stage: 'style', content_hash: 'a'.repeat(64), decision: 'comment', note: 'synthetic unknown' } }); } catch { /* expected */ }
    return window.pptWorkbenchMaterial.pendingSubmission('style');
  });
  assert.equal(pending.status, 'outcome-unknown'); assert.equal(calls, 1);
  await page.locator('#canvas-review-close').click(); await page.locator('#material-records-open').click();
  await page.locator('#material-reconnect').click(); assert.equal(calls, 1);
  await buildRunWorkbench(c.workspace, c.runId);
  assert(!(await fs.readFile(path.join(c.root, 'workbench/index.html'), 'utf8')).includes(c.token));
});
