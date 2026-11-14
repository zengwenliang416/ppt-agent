import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { initializeRun } from '../skills/ppt/scripts/intake.mjs';
import { workbenchSnapshot, digest } from '../skills/ppt/scripts/workbench-model.mjs';
import { submitFeedback, resolveFeedback } from '../skills/ppt/scripts/workbench-actions.mjs';
import { applyMaterialSubmission } from '../skills/ppt/scripts/workbench-material.mjs';
import { hash, readJson, writeJson, writeBytes } from '../skills/_shared/scripts/run-files.mjs';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWAAAAABJRU5ErkJggg==', 'base64');
async function selectImage(c, bytes) {
  const composition = digest(bytes), folder = 'imagegen/final/compositions/' + composition;
  const manifest = { page_id: 'p1', files: { composite: folder + '/composite.png' }, hashes: { composite: digest(bytes) } };
  await writeBytes(c.root, manifest.files.composite, bytes);
  await writeJson(c.root, folder + '/manifest.json', manifest);
  await writeJson(c.root, 'imagegen/final/composition-selections/p1.json', { composition_hash: composition, manifest_hash: hash(manifest) });
}
async function setup(t) {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'ppt-resolve-preflight-'));
  t.after(() => fs.rm(workspace, { recursive: true, force: true }));
  const runId = 'synthetic-resolve';
  await initializeRun({ workspace, runId, input: { intent: 'new-deck', text: 'Synthetic resolution receipt regression', reason: 'No business approval or provider request' } });
  const c = { workspace, runId, root: await fs.realpath(path.join(workspace, 'openspec/changes', runId)) };
  // Minimal image selection graph for the feedback adapter; no stage locks or
  // real generation results are created by this synthetic fixture.
  await writeJson(c.root, 'narrative/narrative-plan.json', { sections: [{ section_id: 'main', title: 'Synthetic' }], pages: [{ page_id: 'p1', section_id: 'main', conclusion: 'Synthetic image feedback' }] });
  await selectImage(c, png);
  const snapshot = await workbenchSnapshot(workspace, runId);
  c.feedback = await submitFeedback(workspace, runId, { kind: 'mark', review_hash: snapshot.snapshot_hash, page_id: 'p1', stage: 'final', region_id: 'visual', image_hash: digest(png), box: { x: .1, y: .1, width: .2, height: .2 }, note: 'Synthetic repair request' });
  return c;
}
async function submission(c, evidence) {
  const snapshot = await workbenchSnapshot(c.workspace, c.runId);
  return { id: crypto.randomUUID(), operation: { schema_version: 1, run_id: c.runId, actor: 'user', submitted_at: new Date().toISOString(), base_snapshot_hash: snapshot.snapshot_hash, type: 'resolve', input: { id: c.feedback.id, review_hash: snapshot.snapshot_hash, decision: 'resolve', evidence } } };
}
const receiptFile = s => 'workbench/material-receipts/' + s.id + '.json';

test('resolve preflight rejects blank evidence before dispatch without changing feedback or creating resolutions', async t => {
  const c = await setup(t), before = await readJson(c.root, 'workbench/feedback.json');
  for (const evidence of ['', '  \n\t']) {
    const s = await submission(c, evidence);
    await assert.rejects(applyMaterialSubmission(c.workspace, c.runId, s), /explicit-feedback-resolution-required/);
    const receipt = await readJson(c.root, receiptFile(s));
    assert.equal(receipt.status, 'conflict');
    assert.equal(receipt.dispatched, false);
    assert.deepEqual(receipt.operation, s.operation);
    assert.deepEqual(await readJson(c.root, 'workbench/feedback.json'), before);
    await assert.rejects(fs.stat(path.join(c.root, 'workbench/resolutions')), { code: 'ENOENT' });
    await assert.rejects(resolveFeedback(c.workspace, c.runId, s.operation.input), /explicit-feedback-resolution-required/);
  }
});

test('resolve preflight never rewrites or replays an existing unknown receipt, including a new submission ID', async t => {
  const c = await setup(t), s = await submission(c, ''), before = await readJson(c.root, 'workbench/feedback.json');
  const prior = { status: 'outcome-unknown', operation: s.operation, operation_hash: hash(s.operation), error: 'explicit-feedback-resolution-required', automatic_retry: false };
  await writeJson(c.root, receiptFile(s), prior);
  await assert.rejects(applyMaterialSubmission(c.workspace, c.runId, s), /material-submission-outcome-unknown/);
  const replay = { ...s, id: crypto.randomUUID(), operation: { ...s.operation, submitted_at: new Date(Date.now() + 1000).toISOString() } };
  await assert.rejects(applyMaterialSubmission(c.workspace, c.runId, replay), /material-submission-outcome-unknown/);
  assert.deepEqual(await readJson(c.root, receiptFile(s)), prior);
  await assert.rejects(readJson(c.root, receiptFile(replay)), { code: 'ENOENT' });
  assert.deepEqual(await readJson(c.root, 'workbench/feedback.json'), before);
});

test('resolve with evidence still requires a new image and records the original evidence when the new image is accepted', async t => {
  const c = await setup(t), oldImage = await submission(c, 'Synthetic review of unchanged pixels');
  await assert.rejects(applyMaterialSubmission(c.workspace, c.runId, oldImage), /feedback-resolution-requires-new-image/);
  const unknown = await readJson(c.root, receiptFile(oldImage));
  assert.equal(unknown.status, 'outcome-unknown');
  assert.equal((await readJson(c.root, 'workbench/feedback.json')).items[0].status, 'open');
  await selectImage(c, Buffer.concat([png, Buffer.from('synthetic changed pixels fixture')]));
  const evidence = '  用户核对新版本，指定区域已修正。  ', s = await submission(c, evidence);
  const result = await applyMaterialSubmission(c.workspace, c.runId, s);
  assert.equal(result.status, 'material-applied');
  assert.equal(result.receipt.status, 'applied');
  const item = (await readJson(c.root, 'workbench/feedback.json')).items[0];
  assert.equal(item.status, 'resolved');
  const resolution = await readJson(c.root, 'workbench/resolutions/' + item.resolution_hash + '.json');
  assert.equal(resolution.evidence, evidence);
  assert.equal(resolution.target_hash, digest(Buffer.concat([png, Buffer.from('synthetic changed pixels fixture')])));
  assert.deepEqual(await readJson(c.root, receiptFile(oldImage)), unknown);
  const replay = await applyMaterialSubmission(c.workspace, c.runId, s);
  assert.equal(replay.status, 'already-applied');
});

test('live feedback UI requires nonblank evidence before queuing a resolution and preserves entered text', async t => {
  const modules = process.env.PPT_AGENT_NODE_MODULES ?? path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules');
  const { chromium } = createRequire(path.join(modules, '.resolve-browser.cjs'))('playwright');
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const runtime = { run_id: 'synthetic-resolve', stage: 'final', snapshot_hash: 'a'.repeat(64), feedback: [{ id: 'b'.repeat(64), kind: 'mark', stage: 'final', status: 'open', note: 'Synthetic feedback' }] };
  await page.setContent('<script id="workbench-data" type="application/json">' + JSON.stringify({ live: true, runtime }) + '</script>');
  await page.evaluate(() => {
    window.resolutionSubmissions = [];
    window.pptWorkbenchMaterial = { submit: async action => { window.resolutionSubmissions.push(action); throw Error('Synthetic interception; no operation dispatched'); } };
  });
  await page.addScriptTag({ content: await fs.readFile(new URL('../skills/_shared/assets/workbench-live.js', import.meta.url), 'utf8') });
  await page.evaluate(() => document.getElementById('live-feedback-panel').showModal());
  const input = page.getByRole('textbox', { name: '核对依据' }), button = page.getByRole('button', { name: '确认已解决', exact: true });
  for (const evidence of ['', '   ']) {
    await input.fill(evidence); await button.click();
    assert.equal(await page.evaluate(() => window.resolutionSubmissions.length), 0);
    assert.match(await page.locator('#live-status').textContent(), /请填写.*尚未提交/);
    assert.equal(await input.evaluate(node => node.validity.valid), false);
  }
  const evidence = '  Synthetic reviewed replacement  ';
  await input.fill(evidence); await button.click();
  assert.deepEqual(await page.evaluate(() => window.resolutionSubmissions), [{ type: 'resolve', input: { id: 'b'.repeat(64), review_hash: 'a'.repeat(64), decision: 'resolve', evidence } }]);
});
