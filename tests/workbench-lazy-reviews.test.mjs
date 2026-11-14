import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import { initializeRun } from '../skills/ppt/scripts/intake.mjs';
import { startWorkbench } from '../skills/ppt/scripts/workbench.mjs';
import { canvasStages, canvasSubstages } from '../skills/ppt/scripts/canvas-review.mjs';
import { hash, writeJson } from '../skills/_shared/scripts/run-files.mjs';

const model = html => JSON.parse(html.match(/<script id="workbench-data" type="application\/json">([\s\S]*?)<\/script>/)[1]);

test('live connection defers stage validation; explicit backup remains complete and works offline', async t => {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'ppt-lazy-reviews-'));
  t.after(() => fs.rm(workspace, { recursive: true, force: true }));
  await initializeRun({ workspace, runId: 'sample', input: { intent: 'new-deck', text: 'Synthetic lazy review test', reason: 'Engineering only' } });
  const root = path.join(workspace, 'openspec/changes/sample');
  // Attribution of an uncertain request must not depend on opening its stage.
  // This incomplete synthetic plan is deliberately not approval-ready.
  const plan = { candidates: [] }, pending = { schema_version: 1, run_id: 'sample', actor: 'user', type: 'approve-review',
    base_snapshot_hash: 'a'.repeat(64), submitted_at: new Date().toISOString(), input: { stage: 'requests', choice: hash(plan) } };
  await writeJson(root, 'imagegen/style/plan.json', plan);
  await writeJson(root, 'workbench/material-receipts/' + crypto.randomUUID() + '.json', { status: 'applying', operation: pending, operation_hash: hash(pending) });
  const server = await startWorkbench({ workspace, runId: 'sample' });
  t.after(server.close);
  const headers = { Authorization: 'Bearer ' + new URL(server.url).hash.slice(1) };
  assert.equal((await fetch(server.origin + '/export')).status, 403);
  assert.equal((await fetch(server.origin + '/export', { headers: { ...headers, Origin: 'https://evil.example' } })).status, 403);
  const live = model(await (await fetch(server.origin + '/view', { headers })).text());
  assert.deepEqual(live.material.reviews, {});
  assert.equal(live.material.request_scopes[hash(plan)], 'style-requests');
  assert.equal(live.live, true);

  const modules = process.env.PPT_AGENT_NODE_MODULES ?? path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules');
  const { chromium } = createRequire(path.join(modules, '.lazy-review.cjs'))('playwright');
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  t.after(() => browser.close());
  const context = await browser.newContext(), page = await context.newPage(), errors = [], requests = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => requests.push(new URL(r.url()).pathname));
  await page.goto(server.url);
  await page.locator('#canvas-review-open').waitFor();
  assert.equal(requests.filter(p => p.startsWith('/review/')).length, 0);
  assert.equal(await page.evaluate(() => window.pptWorkbenchMaterial.pendingSubmission('requests')), null);
  assert.equal(await page.evaluate(() => window.pptWorkbenchMaterial.pendingSubmission('style-requests').status), 'outcome-unknown');
  await page.locator('#canvas-review-open').click();
  await page.locator('#canvas-brief-edit').waitFor();
  assert(requests.includes('/review/research'));
  await page.locator('#canvas-review-close').click();
  const download = page.waitForEvent('download');
  await page.locator('#material-save').click();
  const file = path.join(workspace, 'backup.html');
  await (await download).saveAs(file);
  assert(requests.includes('/export'));
  const exported = model(await fs.readFile(file, 'utf8'));
  assert(!exported.live);
  assert.deepEqual(Object.keys(exported.material.reviews).sort(), [...Object.keys(canvasStages), ...Object.keys(canvasSubstages)].sort());
  const offline = await browser.newContext({ offline: true }), offlinePage = await offline.newPage();
  await offlinePage.goto('file://' + file);
  await offlinePage.locator('#canvas-review-open').click();
  await offlinePage.locator('.canvas-review-nav [data-stage="style"]').click();
  await offlinePage.getByRole('heading', { name: '风格选择', exact: true }).waitFor();
  assert.deepEqual(errors, []);
  // A page retains only reviews already loaded when the service ends.
  await server.close();
  // First try an uncached stage: disconnection must be recorded even when no
  // fallback review exists, so local drafts can still be backed up.
  await page.evaluate(() => window.pptWorkbenchReview.open('style'));
  await page.waitForFunction(() => document.querySelector('.canvas-review-status').textContent.includes('尚未包含该环节'));
  assert.equal(await page.evaluate(() => window.pptWorkbenchMaterial.disconnected), true);
  await page.locator('.canvas-review-nav [data-stage="research"]').click();
  await page.locator('#canvas-brief-edit').waitFor();
  await page.locator('.canvas-review-nav [data-stage="style"]').click();
  await page.waitForFunction(() => document.querySelector('.canvas-review-status').textContent.includes('尚未包含该环节'));
  await page.locator('#canvas-review-close').click();
  const partial = page.waitForEvent('download');
  await page.locator('#material-save').click();
  const partialFile = path.join(workspace, 'partial.html');
  await (await partial).saveAs(partialFile);
  assert.deepEqual(Object.keys(model(await fs.readFile(partialFile, 'utf8')).material.reviews), ['research']);
  assert.match(await page.locator('#material-status').innerText(), /未加载环节/);
  await assert.rejects(fs.stat(path.join(workspace, 'openspec/changes/sample/requirements-lock.json')), { code: 'ENOENT' });
});
