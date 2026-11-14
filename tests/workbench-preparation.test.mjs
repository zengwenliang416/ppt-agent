import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { layoutFixture, system } from './fixtures/layout.mjs';
import { prepareLayoutCalibration } from '../skills/ppt-imagegen/scripts/layout-preview.mjs';
import { workbenchSnapshot } from '../skills/ppt/scripts/workbench-model.mjs';
import { canvasReview } from '../skills/ppt/scripts/canvas-review.mjs';
import { inspectCheckpoint } from '../skills/ppt/scripts/checkpoint.mjs';
import { submitFeedback, workbenchAction } from '../skills/ppt/scripts/workbench-actions.mjs';
import { buildRunWorkbench } from '../skills/ppt/scripts/workbench.mjs';

const options = { node_modules: process.env.PPT_AGENT_NODE_MODULES, font_file: process.env.PPT_AGENT_TEST_FONT };
const integration = { skip: !options.font_file ? 'Set PPT_AGENT_TEST_FONT for preparation integration' : false };

test('preparation joins the same snapshot and review with real issues but no mark or approval capability', integration, async t => {
  const c = await layoutFixture(t, pages => { pages[4].copy.body = '长'.repeat(500); });
  const before = await workbenchSnapshot(c.workspace, c.runId);
  const prepared = await prepareLayoutCalibration(c.workspace, c.runId, system, options);
  const snapshot = await workbenchSnapshot(c.workspace, c.runId);
  assert.notEqual(snapshot.snapshot_hash, before.snapshot_hash);
  assert.deepEqual(snapshot.model.runtime.layout_calibration_page_ids, prepared.calibration.page_ids);
  assert(prepared.calibration.page_ids.includes('page-5'), 'fixture must exercise a calibration page outside the first three');
  assert.equal(snapshot.model.previews.layout.length, 3);
  assert(snapshot.model.previews.layout.every(p => p.placeholder === true));
  assert.equal(Object.keys(snapshot.media).length, 0, 'placeholder is never a current image feedback target');
  const view = await canvasReview(c.workspace, c.runId, 'layout', options);
  assert.equal(view.images.length, 3); assert.equal(view.can_approve, false);
  assert(view.images.every(p => p.placeholder));
  assert(view.blockers.some(code => code.includes('text-overflow:body')));
  assert(view.blocks.some(block => block.title === '准备稿与来源证据'));
  assert(view.blocks.some(block => JSON.stringify(block).includes('source_evidence')));
  const missingRuntime = await canvasReview(c.workspace, c.runId, 'layout', { ...options, font_file: path.join(c.root, 'missing.ttf') });
  assert.equal(missingRuntime.images.length, 3); assert.equal(missingRuntime.can_approve, false);
  assert(missingRuntime.blockers.length > 0, 'saved preparation remains visible while live runtime validation fails');
  const preview = snapshot.model.previews.layout[0];
  const mark = { page_id: preview.page_id, stage: 'layout', region_id: 'visual', image_hash: snapshot.files[preview.image],
    box: { x: 0.1, y: 0.1, width: 0.2, height: 0.2 }, note: 'Synthetic check: placeholders cannot be marked' };
  await assert.rejects(submitFeedback(c.workspace, c.runId, { kind: 'mark', review_hash: snapshot.snapshot_hash, ...mark }), /current-workbench-image-required/);
  await assert.rejects(workbenchAction(c.workspace, c.runId, { type: 'feedback-marks', input: { review_hash: snapshot.snapshot_hash, marks: [mark] } }), /current-workbench-image-required/);
  const changed = await prepareLayoutCalibration(c.workspace, c.runId, { ...system, gap: 24 }, options);
  assert.notEqual(changed.plan_hash, prepared.plan_hash);
  assert.notEqual((await workbenchSnapshot(c.workspace, c.runId)).snapshot_hash, snapshot.snapshot_hash);
  for (const file of ['imagegen/layout/layout-lock.json', 'imagegen/layout/smoke/layout-smoke-approval.json'])
    await assert.rejects(fs.stat(path.join(c.root, file)), { code: 'ENOENT' });
});

test('checkpoint validates explicit runtime and keeps artifact validity separate from layout eligibility', integration, async t => {
  const c = await layoutFixture(t);
  const prepared = await prepareLayoutCalibration(c.workspace, c.runId, system, options);
  const current = await inspectCheckpoint(c.workspace, c.runId, options);
  assert.equal(current.valid, true); assert.equal(current.artifacts_valid, true);
  assert.equal(current.runtime_validated, true); assert.equal(current.layout_approvable, false);
  assert.equal(current.layout_approved, false); assert.equal(current.next_step, 'plan-layout-visual');
  assert(!current.blockers.includes('renderer-and-font-revalidation-required'));
  const missing = await inspectCheckpoint(c.workspace, c.runId, { ...options, font_file: path.join(c.root, 'missing.ttf') });
  assert.equal(missing.valid, false); assert.equal(missing.runtime_validated, false);
  const preview = prepared.pages[0];
  await fs.writeFile(path.join(c.root, preview.files.composite), 'corrupt fixture raster');
  const corrupted = await inspectCheckpoint(c.workspace, c.runId, options);
  assert.equal(corrupted.valid, false); assert(corrupted.blockers.includes('layout-artifact-changed'));
  await assert.rejects(workbenchSnapshot(c.workspace, c.runId), /layout-artifact-changed/);
});

test('standalone workbench displays actual calibration pages and disables placeholder mark and approval controls', integration, async t => {
  const c = await layoutFixture(t, pages => { pages[4].density = 'high'; });
  const prepared = await prepareLayoutCalibration(c.workspace, c.runId, system, options);
  const result = await buildRunWorkbench(c.workspace, c.runId, options);
  const { chromium } = createRequire(path.join(options.node_modules, '.preparation-browser.cjs'))('playwright');
  const browser = await chromium.launch({ headless: true, channel: process.env.PPT_AGENT_TEST_BROWSER_CHANNEL ?? 'chrome' });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, offline: true });
  const page = await context.newPage(), errors = [], external = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (/^https?:/.test(r.url())) external.push(r.url()); });
  await page.goto(pathToFileURL(result.output).href);
  await page.locator('[data-node-id="layout"]').waitFor();
  await page.locator('[data-node-id="layout"]').getByRole('button', { name: '三页校准', exact: true }).click();
  const slots = page.locator('[data-node-id="layout"] .image-slot');
  assert.deepEqual(await slots.evaluateAll(elements => elements.map(element => element.dataset.pageId)), prepared.calibration.page_ids);
  assert.equal(await page.locator('[data-node-id="layout"] .image-slot img').count(), 3);
  await slots.first().click(); await page.locator('#canvas-review').waitFor();
  assert.equal(await page.locator('.canvas-filmstrip button').count(), 3);
  assert.equal(await page.locator('#canvas-image-mark').isVisible(), false);
  assert.equal(await page.locator('[data-approve]').isDisabled(), true);
  assert.match(await page.locator('.canvas-page-view figcaption').textContent(), /准备稿/);
  assert(await page.locator('.canvas-page-view img').evaluate(image => image.complete && image.naturalWidth > 0));
  await page.locator('.canvas-filmstrip button').last().click();
  assert.equal(await page.locator('#canvas-image-mark').isVisible(), false);
  assert.deepEqual(errors, []); assert.deepEqual(external, []);
  if (process.env.PPT_AGENT_MATERIAL_EVIDENCE) {
    const evidence = path.join(process.env.PPT_AGENT_MATERIAL_EVIDENCE, 'layout-preparation');
    await fs.mkdir(evidence, { recursive: true });
    await page.screenshot({ path: path.join(evidence, 'same-canvas-placeholder-review.png') });
    await fs.writeFile(path.join(evidence, 'checks.json'), JSON.stringify({ calibration_page_ids: prepared.calibration.page_ids,
      preparation_images_visible: 3, approval_disabled: true, placeholder_mark_hidden: true,
      external_requests: external, browser_errors: errors, synthetic_fixture: true }, null, 2) + '\n');
  }
});
