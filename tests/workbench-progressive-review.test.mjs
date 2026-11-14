import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { layoutFixture, system } from './fixtures/layout.mjs';
import { prepareLayoutCalibration } from '../skills/ppt-imagegen/scripts/layout-preview.mjs';
import { startWorkbench } from '../skills/ppt/scripts/workbench.mjs';
import { approveCanvasReview } from '../skills/ppt/scripts/canvas-review.mjs';

const options = { node_modules: process.env.PPT_AGENT_NODE_MODULES, font_file: process.env.PPT_AGENT_TEST_FONT };
const integration = { timeout: 90000, skip: !options.font_file ? 'Set PPT_AGENT_TEST_FONT for progressive layout review integration' : false };
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };

async function preparedWorkbench(t) {
  const c = await layoutFixture(t);
  const prepared = await prepareLayoutCalibration(c.workspace, c.runId, system, options);
  const server = await startWorkbench({ workspace: c.workspace, runId: c.runId, ...options });
  t.after(server.close);
  const headers = { Authorization: 'Bearer ' + new URL(server.url).hash.slice(1) };
  return { ...c, prepared, server, headers };
}

async function browserPage(t, server) {
  const { chromium } = createRequire(path.join(options.node_modules, '.progressive-review.cjs'))('playwright');
  const browser = await chromium.launch({ headless: true, channel: process.env.PPT_AGENT_TEST_BROWSER_CHANNEL ?? 'chrome' });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  const page = await context.newPage(), errors = [], posts = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (request.method() === 'POST') posts.push(new URL(request.url()).pathname); });
  await page.goto(server.url);
  await page.locator('#canvas-review-open').waitFor();
  return { page, errors, posts };
}

async function assertReadonlyImages(page) {
  await page.locator('.canvas-page-view img').waitFor();
  await page.waitForFunction(() => { const image = document.querySelector('.canvas-page-view img'); return image?.complete && image.naturalWidth > 0; });
  assert.equal(await page.locator('.canvas-filmstrip button').count(), 3);
  assert.equal(await page.locator('[data-approve]:enabled').count(), 0);
  assert.equal(await page.getByRole('button', { name: '提意见', exact: true }).count(), 0);
  assert.equal(await page.getByRole('button', { name: '退回修改', exact: true }).count(), 0);
  assert.equal(await page.locator('#canvas-image-mark').isVisible(), false);
  const first = await page.locator('.canvas-page-view img').getAttribute('src');
  await page.locator('.canvas-filmstrip button').last().click();
  assert.notEqual(await page.locator('.canvas-page-view img').getAttribute('src'), first);
}

test('layout preview requires authentication, verifies stored images, and cannot approve', integration, async t => {
  const c = await preparedWorkbench(t), url = c.server.origin + '/review-preview/layout';
  assert.equal((await fetch(url)).status, 403);
  assert.equal((await fetch(url, { headers: { ...c.headers, Origin: 'https://evil.example' } })).status, 403);
  // Preview must not enter the Run writer or run the authoritative validator.
  const marker = path.join(c.root, '.research-write-lock');
  await fs.mkdir(marker);
  let response;
  try { response = await fetch(url, { headers: c.headers }); } finally { await fs.rmdir(marker); }
  assert.equal(response.status, 200);
  const preview = await response.json();
  assert.equal(preview.stage, 'layout');
  assert.equal(preview.validation_pending, true);
  assert.equal(preview.can_approve, false);
  assert.equal(preview.locked, false);
  assert.equal(preview.approval, null);
  assert.match(preview.snapshot_hash, /^[a-f0-9]{64}$/);
  assert.equal(preview.images.length, 3);
  assert.deepEqual(preview.images.map(image => image.page_id).sort(), c.prepared.calibration.page_ids.slice().sort());
  await assert.rejects(fs.stat(path.join(c.root, 'workbench/material-state.json')), { code: 'ENOENT' });
  await assert.rejects(approveCanvasReview(c.workspace, c.runId, {
    stage: 'layout', content_hash: preview.content_hash, decision: 'approve', checks: {}, accepted: [], choice: null, note: '',
  }, options), /stale-canvas-review|canvas-review-not-ready/);
  for (const file of ['imagegen/layout/layout-lock.json', 'imagegen/layout/smoke/layout-smoke-approval.json'])
    await assert.rejects(fs.stat(path.join(c.root, file)), { code: 'ENOENT' });
  const imageUrl = c.server.origin + '/artifact/' + encodeURIComponent(preview.images[0].file);
  assert.equal((await fetch(imageUrl, { headers: c.headers })).status, 200);
  const concurrent = await Promise.all([0, 1].map(async () => {
    const full = await fetch(c.server.origin + '/review/layout', { headers: c.headers });
    assert.equal(full.status, 200);
    return full.json();
  }));
  assert.equal(concurrent[0].content_hash, concurrent[1].content_hash);
  assert(concurrent.every(view => !view.blockers.some(code => code.includes('research-writer-active'))));
  await fs.writeFile(path.join(c.root, preview.images[0].file), 'corrupted isolated fixture image');
  const corrupted = await fetch(url, { headers: c.headers });
  assert.notEqual(corrupted.status, 200);
  assert.match((await corrupted.json()).error, /layout-artifact-changed|workbench-file-changed/);
  assert.notEqual((await fetch(imageUrl, { headers: c.headers })).status, 200);
  assert.notEqual((await fetch(c.server.origin + '/review/layout', { headers: c.headers })).status, 200,
    'a completed full review must not be cached across later requests');
});

test('layout images and pagination remain available while validation waits; completed and late responses stay scoped', integration, async t => {
  const c = await preparedWorkbench(t), { page, errors, posts } = await browserPage(t, c.server);
  let gate = deferred(), received = deferred();
  t.after(() => gate.resolve());
  await page.route('**/review/layout', async route => { const held = gate; received.resolve(); await held.promise; await route.continue(); });
  await page.evaluate(() => { void window.pptWorkbenchReview.open('layout'); });
  await received.promise;
  await assertReadonlyImages(page);
  gate.resolve();
  await page.getByRole('button', { name: '提意见', exact: true }).waitFor();
  assert.equal(await page.locator('[data-approve]').isDisabled(), true, 'preparation-only fixture must remain unapprovable after real validation');
  assert.equal(await page.locator('.canvas-page-view img').isVisible(), true);
  gate = deferred(); received = deferred();
  await page.evaluate(() => { void window.pptWorkbenchReview.open('layout'); });
  await received.promise;
  await assertReadonlyImages(page);
  await page.locator('.canvas-review-nav [data-stage="style"]').click();
  await page.waitForFunction(() => document.querySelector('#canvas-review-title').textContent === '风格选择');
  const finished = page.waitForResponse(response => new URL(response.url()).pathname === '/review/layout');
  gate.resolve();
  await (await finished).finished();
  // Flush the delivered response and rendering callbacks before checking scope.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await page.locator('#canvas-review-title').textContent(), '风格选择');
  assert.equal(await page.locator('.canvas-filmstrip').count(), 0);
  assert.deepEqual(errors, []);
  assert.deepEqual(posts, []);
});

test('failed layout validation preserves the preview and only retries when requested', integration, async t => {
  const c = await preparedWorkbench(t), { page, errors, posts } = await browserPage(t, c.server);
  let requests = 0;
  await page.route('**/review/layout', async route => {
    requests += 1;
    if (requests === 1) await route.abort('failed');
    else await route.continue();
  });
  await page.evaluate(() => { void window.pptWorkbenchReview.open('layout'); });
  const retry = page.getByRole('button', { name: /重试.*校验|重新.*校验|重试/ });
  await retry.waitFor();
  await assertReadonlyImages(page);
  assert.equal(requests, 1);
  await retry.click();
  await page.getByRole('button', { name: '提意见', exact: true }).waitFor();
  assert.equal(requests, 2);
  assert.deepEqual(errors, []);
  assert.deepEqual(posts, []);
});
