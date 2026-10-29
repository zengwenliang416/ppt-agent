import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { inspectCheckpoint } from '../skills/ppt/scripts/checkpoint.mjs';
import { layoutFixture, system } from './fixtures/layout.mjs';
import { validateLayoutSystem, selectCalibration, layoutRegions, prepareLayoutCalibration, validateLayoutPreparation } from '../skills/ppt-imagegen/scripts/layout-preview.mjs';

const options = { node_modules: process.env.PPT_AGENT_NODE_MODULES, font_file: process.env.PPT_AGENT_TEST_FONT };
const integration = { skip: !options.font_file ? 'Set PPT_AGENT_TEST_FONT and install/configure sharp to run raster integration' : false };

test('layout system refuses font shrinking, unsafe tokens and undeclared geometry options', () => {
  validateLayoutSystem(system);
  for (const change of [{ margin: 0 }, { gap: 1 }, { font_family: 'Font<script>' }, { font_sizes: { title: 10, body: 26, source: 16 } }, { pixel_override: true }]) {
    assert.throws(() => validateLayoutSystem({ ...system, ...change }));
  }
});

test('calibration picks three distinct stable IDs and records deterministic complexity evidence', async t => {
  const c = await layoutFixture(t);
  c.pages[3].quantitative = true;
  c.pages[3].dataset_ids = ['metrics'];
  const chosen = selectCalibration(c.pages);
  assert.equal(chosen.roles.cover, 'page-1');
  assert.equal(chosen.roles.complex, 'page-4');
  assert.equal(new Set(chosen.page_ids).size, 3);
  assert.deepEqual(selectCalibration(c.pages), chosen);
  assert.throws(() => selectCalibration(c.pages.slice(0, 2)), /three-distinct/);
});

test('explicit page designs stay inside the reserved content area without collisions', async t => {
  const c = await layoutFixture(t);
  const result = layoutRegions(c.pages[0], system);
  for (const region of result.regions) {
    assert(region.x >= result.safe_area.x && region.y >= result.safe_area.y);
    assert(region.x + region.width <= result.safe_area.x + result.safe_area.width);
    assert(region.y + region.height <= result.safe_area.y + result.safe_area.height);
  }
  for (let i = 1; i < result.regions.length; i++) assert(result.regions[i].y >= result.regions[i - 1].y + result.regions[i - 1].height + system.gap);
});

test('calibration preparation creates real raster content, retains exact copy and never creates approval', integration, async t => {
  const c = await layoutFixture(t);
  const output = await prepareLayoutCalibration(c.workspace, c.runId, system, options);
  assert.equal(output.pages.length, 3);
  assert(output.pages.every(p => p.status === 'placeholder'));
  assert.equal(output.remaining_page_ids.length, 2);
  for (const page of output.pages) {
    const recipe = JSON.parse(await fs.readFile(path.join(c.root, page.files.recipe)));
    assert.deepEqual(recipe.copy, c.pages.find(p => p.page_id === page.page_id).copy);
    assert.equal(recipe.visual_layer.decoded_dimensions, null);
    assert(recipe.text_layers.every(layer => layer.font_size >= 16));
    assert(!recipe.issues.some(issue => issue.startsWith('text-overflow:')));
    assert((await fs.readFile(path.join(c.root, page.files.composite))).length > 1000);
  }
  assert.equal((await validateLayoutPreparation(c.workspace, c.runId, options)).layout_approved, false);
  assert.equal((await inspectCheckpoint(c.workspace, c.runId)).next_step, 'validate-layout-preparation');
  await assert.rejects(fs.stat(path.join(c.root, 'imagegen/layout/layout-lock.json')), { code: 'ENOENT' });
  await assert.rejects(fs.stat(path.join(c.root, 'imagegen/layout/smoke/layout-smoke-approval.json')), { code: 'ENOENT' });
  assert.equal((await prepareLayoutCalibration(c.workspace, c.runId, system, options)).reused, true);
  const current = JSON.parse(await fs.readFile(path.join(c.root, 'narrative/page-specs.json')));
  current.pages[0].copy.title = 'Unapproved change';
  await fs.writeFile(path.join(c.root, 'narrative/page-specs.json'), JSON.stringify(current));
  await assert.rejects(validateLayoutPreparation(c.workspace, c.runId, options), /approved-page-design-mismatch/);
});

test('preparation detects corrupted PNG bytes and immutable artifacts cannot be silently repaired', integration, async t => {
  const c = await layoutFixture(t);
  const output = await prepareLayoutCalibration(c.workspace, c.runId, system, options);
  const file = path.join(c.root, output.pages[0].files.composite);
  await fs.writeFile(file, 'broken-png');
  await assert.rejects(validateLayoutPreparation(c.workspace, c.runId, options), /layout-artifact-changed/);
  await assert.rejects(prepareLayoutCalibration(c.workspace, c.runId, system, options), /layout-artifact-changed/);
  assert.equal(await fs.readFile(file, 'utf8'), 'broken-png');
});

test('renderer configuration changes create a distinct retained preparation version', integration, async t => {
  const c = await layoutFixture(t);
  const first = await prepareLayoutCalibration(c.workspace, c.runId, system, options);
  const second = await prepareLayoutCalibration(c.workspace, c.runId, { ...system, gap: 24 }, options);
  assert.notEqual(first.plan_hash, second.plan_hash);
  assert((await fs.stat(first.review)).isFile());
  assert((await fs.stat(second.review)).isFile());
  assert.equal((await validateLayoutPreparation(c.workspace, c.runId, options)).plan_hash, second.plan_hash);
});

test('overflow and unsupported data/assets remain explicit blockers without font shrinking', integration, async t => {
  const c = await layoutFixture(t, pages => {
    pages[0].copy.body = '长'.repeat(500);
    pages[0].quantitative = true;
    pages[0].dataset_ids = ['metrics'];
    pages[0].asset_ids = ['public'];
  });
  const output = await prepareLayoutCalibration(c.workspace, c.runId, system, options);
  const page = output.pages.find(p => p.page_id === 'page-1');
  assert(page.issues.includes('dataset-rendering-not-implemented'));
  assert(page.issues.includes('asset-rendering-not-implemented'));
  assert(page.issues.includes('text-overflow:body'));
  const recipe = JSON.parse(await fs.readFile(path.join(c.root, page.files.recipe)));
  const body = recipe.text_layers.find(layer => layer.id === 'body');
  assert.equal(body.font_size, system.font_sizes.body);
  assert(body.measured_height > body.box.height);
  assert.equal(recipe.copy.body, c.pages[0].copy.body);
});
