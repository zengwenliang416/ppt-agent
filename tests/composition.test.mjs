import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { compositionFixture, options } from './fixtures/composition.mjs';
import { system } from './fixtures/layout.mjs';
import { bytesHash } from '../skills/ppt-imagegen/scripts/images-provider.mjs';
import { extractContentOverlay, composeLayoutPage, validateLayoutComposition, buildLayoutCalibrationReview } from '../skills/ppt-imagegen/scripts/layout-compose.mjs';
import { inspectCheckpoint } from '../skills/ppt/scripts/checkpoint.mjs';

const integration = { skip: !options.font_file ? 'Explicit font and sharp required for composition pixel tests' : false };
const readJson = async file => JSON.parse(await fs.readFile(file, 'utf8'));

test('composition preserves model page pixels and keeps glyphs as reference only', integration, async t => {
  const c = await compositionFixture(t), input = { visual_input: await c.generate() };
  const preparedPage = c.prepared.pages.find(p => p.page_id === input.visual_input.page_id);
  const source = await fs.readFile(path.join(c.root, preparedPage.files.content), 'utf8');
  const recipe = await readJson(path.join(c.root, preparedPage.files.recipe));
  const result = await composeLayoutPage(c.workspace, c.runId, input, options);
  const folder = path.dirname(result.image), manifest = await readJson(path.join(folder, 'manifest.json'));
  assert.equal(result.fixture, true);
  assert.equal(result.layout_approved, false);
  assert(!result.issues.includes('visual-layer-placeholder') && !result.issues.includes('hybrid-composition-not-implemented'));
  assert(result.issues.includes('synthetic-provider-fixture'));
  assert.deepEqual(manifest.recipe.copy, recipe.copy);
  assert.deepEqual(manifest.recipe.glyphs.map(g => g.png_hash), recipe.text_layers.slice(1, -1).map(g => g.png_hash));
  const extracted = extractContentOverlay(source, recipe, system);
  assert.equal(await fs.readFile(path.join(folder, 'content-overlay.svg'), 'utf8'), extracted.overlay);
  assert.equal(await fs.readFile(path.join(c.root, preparedPage.files.content), 'utf8'), source);
  const raw = await c.sharp(result.image).raw().toBuffer({ resolveWithObject: true });
  const sample = (x, y) => [...raw.data.subarray((y * 1280 + x) * raw.info.channels, (y * 1280 + x) * raw.info.channels + 3)];
  assert.deepEqual(sample(5, 700), [126, 180, 175]);
  assert.deepEqual(sample(5, 5), [126, 180, 175]);
  assert.equal(manifest.recipe.local_text_role, 'reference-only');
  assert.deepEqual(manifest.recipe.layer_order, ['model-page']);
  assert.equal(manifest.hashes.visual, manifest.hashes.composite);
  assert.equal((await validateLayoutComposition(c.workspace, c.runId, input, options)).valid, true);
  assert.equal((await composeLayoutPage(c.workspace, c.runId, { ...input, settings: {} }, options)).reused, true);
  assert.equal(c.calls, 1);
  assert.equal((await inspectCheckpoint(c.workspace, c.runId)).next_step, 'validate-layout-compositions');
  await assert.rejects(fs.stat(path.join(c.root, 'imagegen/layout/layout-lock.json')), { code: 'ENOENT' });
});

test('local overlay settings cannot modify the model page or create a replacement approval version', integration, async t => {
  const c = await compositionFixture(t), visual_input = await c.generate();
  const first = await composeLayoutPage(c.workspace, c.runId, { visual_input }, options);
  for (const plate_opacity of [0, 0.5, 0.9, 2]) await assert.rejects(
    composeLayoutPage(c.workspace, c.runId, { visual_input, settings: { plate_opacity } }, options), /local-overlay-settings-not-supported/);
  assert((await fs.stat(first.image)).isFile());
  assert.equal(c.calls, 1);
});

test('new visual attempts can reuse the same content pixels without overwriting the old composite', integration, async t => {
  const c = await compositionFixture(t);
  const first = await composeLayoutPage(c.workspace, c.runId, { visual_input: await c.generate() }, options);
  await c.recolor('#bed4e6');
  const second = await composeLayoutPage(c.workspace, c.runId, { visual_input: await c.generate(undefined, 'second-approved-fixture') }, options);
  assert.notEqual(first.composition_hash, second.composition_hash);
  assert.equal(await fs.readFile(path.join(path.dirname(first.image), 'content-overlay.svg'), 'utf8'), await fs.readFile(path.join(path.dirname(second.image), 'content-overlay.svg'), 'utf8'));
  assert.equal(c.calls, 2);
});

test('content extraction refuses external SVG markup and changed glyph placement', integration, async t => {
  const c = await compositionFixture(t);
  const page = c.prepared.pages[0];
  const source = await fs.readFile(path.join(c.root, page.files.content), 'utf8');
  const recipe = await readJson(path.join(c.root, page.files.recipe));
  const unsafe = source.replace('</svg>', '<image href="https://example.invalid/steal"/></svg>');
  assert.throws(() => extractContentOverlay(unsafe, { ...recipe, content_layer_hash: bytesHash(Buffer.from(unsafe)) }, system), /unsupported-or-overflowing-content-svg/);
  const altered = structuredClone(recipe);
  altered.text_layers[1].box.x++;
  assert.throws(() => extractContentOverlay(source, altered, system), /glyph-layer-mismatch/);
});

test('corrupt composites fail validation and cannot be silently replaced by recomposition', integration, async t => {
  const c = await compositionFixture(t), input = { visual_input: await c.generate() };
  const result = await composeLayoutPage(c.workspace, c.runId, input, options);
  await fs.writeFile(result.image, 'corrupted');
  await assert.rejects(validateLayoutComposition(c.workspace, c.runId, input, options), /composition-artifact-changed/);
  await assert.rejects(composeLayoutPage(c.workspace, c.runId, input, options), /composition-artifact-changed/);
  assert.equal(await fs.readFile(result.image, 'utf8'), 'corrupted');
  assert.equal(c.calls, 1);
});

test('three-page review reports missing pages and never turns complete fixtures into calibration approval', integration, async t => {
  const c = await compositionFixture(t);
  const empty = await buildLayoutCalibrationReview(c.workspace, c.runId, options);
  assert.equal(empty.complete_page_set, false);
  assert.equal(empty.issues.filter(issue => issue.startsWith('layout-composition-missing:')).length, 3);
  for (const page of c.prepared.pages) {
    assert.deepEqual(empty.pages.find(p => p.page_id === page.page_id).preparation.issues, page.issues);
    for (const issue of page.issues) assert(empty.issues.includes(page.page_id + ':' + issue));
  }
  for (const id of c.prepared.calibration.page_ids) await composeLayoutPage(c.workspace, c.runId, { visual_input: await c.generate(id) }, options);
  const review = await buildLayoutCalibrationReview(c.workspace, c.runId, options);
  assert.equal(review.complete_page_set, true);
  assert.equal(review.calibration_ready, false);
  assert.deepEqual(review.pages.map(p => p.page_id), c.prepared.calibration.page_ids);
  assert(review.pages.every(p => p.fixture));
  assert.equal(c.calls, 3);
  assert((await fs.readFile(review.review, 'utf8')).includes('模拟视觉'));
  await assert.rejects(fs.stat(path.join(c.root, 'imagegen/layout/smoke/layout-smoke-approval.json')), { code: 'ENOENT' });
});

test('stale upstream and unknown visual attempts cannot enter composition', integration, async t => {
  const c = await compositionFixture(t), input = { visual_input: await c.generate() };
  await assert.rejects(composeLayoutPage(c.workspace, c.runId, { visual_input: { ...input.visual_input, attempt_id: 'never-sent' } }, options), { code: 'ENOENT' });
  await fs.writeFile(path.join(c.workspace, 'public.txt'), 'Changed source');
  await assert.rejects(composeLayoutPage(c.workspace, c.runId, input, options), /material-input-changed/);
  assert.equal(c.calls, 1);
});

test('rewritten layer hashes and approval flags cannot bypass reconstruction or the review boundary', integration, async t => {
  const c = await compositionFixture(t), input = { visual_input: await c.generate() };
  const result = await composeLayoutPage(c.workspace, c.runId, input, options);
  const folder = path.dirname(result.image), file = path.join(folder, 'manifest.json');
  const manifest = await readJson(file);
  const platesFile = path.join(folder, 'reading-plates.svg');
  const plates = await fs.readFile(platesFile, 'utf8');
  const changed = plates.replace('</svg>', '<rect width="1280" height="720" fill="black"/></svg>');
  await fs.writeFile(platesFile, changed);
  await fs.writeFile(file, JSON.stringify({ ...manifest, hashes: { ...manifest.hashes, plates: bytesHash(Buffer.from(changed)) } }));
  await assert.rejects(validateLayoutComposition(c.workspace, c.runId, input, options), /composition-layer-reconstruction-mismatch/);
  await fs.writeFile(platesFile, plates);
  await fs.writeFile(file, JSON.stringify({ ...manifest, layout_approved: true, issues: [] }));
  await assert.rejects(validateLayoutComposition(c.workspace, c.runId, input, options), /invalid-composition-manifest/);
  assert.equal(c.calls, 1);
});
