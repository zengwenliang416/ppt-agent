import { contentLayerIds, sourceDisplay } from '../../_shared/scripts/source-display.mjs';
import { FULL_PAGE_CONTRACT, fullPageContent } from '../../_shared/scripts/full-page-contract.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assert, hash, readJson, optionalJson, readBytes, writeJson, writeBytes, withWriter, runDirectory, failureCode } from '../../_shared/scripts/run-files.mjs';
import { bytesHash, loadImageDecoder } from './images-provider.mjs';
import { finalContextInWriter, finalPageBasis, fontHash } from './final-context.mjs';
import { inspectFinalRenderInWriter, finalImageLockFile, calibrationApprovalFile } from './final-render.mjs';
import { renderStructuredScene } from '../../_shared/scripts/structured-scene.mjs';
import { configureFontconfig } from '../../_shared/scripts/fontconfig-runtime.mjs';
import { assertSceneMaterialCoverage } from '../../_shared/scripts/page-data-scene.mjs';
import { withLayoutReadPass } from './layout-read-pass.mjs';

const ownFile = fileURLToPath(import.meta.url);
const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const base = 'imagegen/final/compositions';
const sha = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const svg = body => '<svg xmlns="http://www.w3.org/2000/svg" width="3840" height="2160" viewBox="0 0 1280 720">' + body + '</svg>';

export async function renderFinalLayers(visual, recipe, system, plateOpacity, sharp, fontFile, options={}) {
  configureFontconfig();
  assert(recipe.canvas.width === 1280 && recipe.canvas.height === 720, 'unsupported-final-content');
  assertSceneMaterialCoverage(recipe);
  const layers = recipe.text_layers.filter(l => !['placeholder', 'issues'].includes(l.id));
  assert(hash(layers.map(l => l.id)) === hash(contentLayerIds(recipe)), 'invalid-final-content-sequence');
  const overlays = [], measured = [];
  for (const layer of layers) {
    assert(!layer.overflow, 'final-source-text-overflow');
    const box = layer.box;
    // Fixed font size at 3x resolution, no Pango height/autofit option.
    const rendered = await sharp({ text: { text: '<span foreground="' + system.colors.ink + '">' + esc(layer.text) + '</span>',
      font: system.font_family + ' ' + layer.font_size, fontfile: fontFile,
      width: box.width * 3, dpi: 216, rgba: true, wrap: 'word-char' } }).png().toBuffer({ resolveWithObject: true });
    assert(rendered.info.width <= box.width * 3 && rendered.info.height <= box.height * 3, 'final-text-overflow');
    overlays.push({ input: rendered.data, left: box.x * 3, top: box.y * 3 });
    measured.push({ id: layer.id, text: layer.text, font_size: layer.font_size, box,
      pixel_dimensions: { width: rendered.info.width, height: rendered.info.height }, glyph_hash: bytesHash(rendered.data) });
  }
  const content = await sharp({ create: { width: 3840, height: 2160, channels: 4, background: '#00000000' } })
    .composite(overlays).png().toBuffer();
  const renderedScene = await renderStructuredScene(recipe.structured_scene, sharp, system, fontFile, 3, options);
  const structured = await sharp(Buffer.from(renderedScene.svg)).png().toBuffer();
  const boxes = layers.map(layer => layer.box);
  const plates = await sharp(Buffer.from(svg(boxes.map(b => '<rect x="' + b.x + '" y="' + b.y +
    '" width="' + b.width + '" height="' + b.height + '" fill="' + system.colors.paper +
    '" fill-opacity="' + plateOpacity + '"/>').join('')))).png().toBuffer();
  // These layers describe the fixed-font reference only. The model page is
  // preserved exactly after the executor's audited size normalization.
  const composite = visual;
  const thumbnail = await sharp(composite).resize(640, 360).png().toBuffer();
  return { files: { content, structured, plates, composite, thumbnail }, measured };
}

async function inputs(ctx, jobHash, options) {
  const visual = await inspectFinalRenderInWriter(ctx, jobHash, options);
  const page = await finalPageBasis(ctx, visual.job.page_id);
  const sharp = loadImageDecoder(options.node_modules);
  const basis = { schema_version: 1, pipeline_contract: FULL_PAGE_CONTRACT, plan_hash: hash(ctx.plan), page_id: page.page.page_id,
    job_hash: jobHash, receipt_hash: hash(visual.receipt), layout_manifest_hash: hash(page.composition),
    source_recipe_hash: hash(page.recipe), font_hash: await fontHash(options), versions: sharp.versions,
    renderer_source_hash: bytesHash(await readBytes(path.dirname(ownFile), path.basename(ownFile))),
    policy: 'model-full-page-no-local-overlays-v1', fixture: visual.job.fixture };
  const rendered = await renderFinalLayers(
    await readBytes(ctx.root, 'imagegen/final/jobs/' + jobHash + '/final-image.png'),
    page.recipe, page.system, 0, sharp, options.font_file, {root:ctx.root});
  return { basis, visual, page, rendered };
}

function manifestFor(c) {
  const compositionHash = hash(c.basis), folder = base + '/' + compositionHash;
  return { schema_version: 1, pipeline_contract: FULL_PAGE_CONTRACT, local_text_role: 'reference-only', content_authority: 'approved-page-spec', content_manifest: fullPageContent(c.page.recipe), content_manifest_hash: hash(fullPageContent(c.page.recipe)), composition_hash: compositionHash, basis: c.basis, page_id: c.basis.page_id,
    files: Object.fromEntries(Object.keys(c.rendered.files).map(k => [k, folder + '/' + k + '.png'])),
    hashes: Object.fromEntries(Object.entries(c.rendered.files).map(([k,v]) => [k, bytesHash(v)])),
    content: c.rendered.measured, structured_objects: c.page.composition.recipe.structured_objects, structured_scene: c.page.recipe.structured_scene,
    source_display: sourceDisplay(c.page.recipe), source_evidence: c.page.recipe.source_evidence??[], asset_provenance: c.page.recipe.structured_scene.pictures??[],
    structured_layer_hash: c.page.composition.recipe.structured_layer_hash, canvas: { width: 3840, height: 2160 },
    copy_hash: hash(c.page.spec.copy), normalization: { requested_dimensions: c.visual.receipt.requested_dimensions, decoded_dimensions: c.visual.receipt.decoded_dimensions, standard_dimensions: c.visual.receipt.standard_dimensions, aspect_normalized: c.visual.receipt.aspect_normalized, native_4k_verified: c.visual.receipt.native_4k_verified }, issues: ['final-human-review-required', ...c.visual.receipt.issues],
    content_native_4k: c.visual.receipt.native_4k_verified, visual_native_4k: c.visual.receipt.native_4k_verified,
    visual_upscaled_4k: c.visual.receipt.upscaled_4k, final_image_locked: false };
}

async function verify(ctx, actual, expected, rendered) {
  assert(hash(actual) === hash(expected), 'final-composition-manifest-changed');
  for (const [kind, file] of Object.entries(expected.files)) {
    const bytes = await readBytes(ctx.root, file);
    assert(bytesHash(bytes) === expected.hashes[kind] && bytes.equals(rendered.files[kind]), 'final-composition-pixels-changed');
  }
}

export async function composeFinalPage(workspace, runId, plan, jobHash, options = {}) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, () => withLayoutReadPass(async () => {
    const ctx = await finalContextInWriter(workspace, runId, plan, options);
    assert(!(await optionalJson(root, finalImageLockFile)), 'final-image-already-locked');
    const c = await inputs(ctx, jobHash, options);
    if (ctx.plan.calibration_page_ids.includes(c.basis.page_id))
      assert(!(await optionalJson(root, calibrationApprovalFile)), 'final-calibration-already-approved');
    const expected = manifestFor(c), file = base + '/' + expected.composition_hash + '/manifest.json';
    const old = await optionalJson(root, file);
    if (old) await verify(ctx, old, expected, c.rendered);
    else {
      for (const [kind, relative] of Object.entries(expected.files)) await writeBytes(root, relative, c.rendered.files[kind]);
      await writeJson(root, file, expected);
    }
    await writeJson(root, 'imagegen/final/composition-selections/' + c.basis.page_id + '.json', {
      page_id: c.basis.page_id, plan_hash: hash(plan), composition_hash: expected.composition_hash, manifest_hash: hash(expected) });
    return { status: 'final_composition_review', ...expected, image: path.join(root, expected.files.composite), reused: Boolean(old) };
  }));
}

export async function readFinalCompositionInWriter(ctx, pageId, options) {
  const selected = await readJson(ctx.root, 'imagegen/final/composition-selections/' + pageId + '.json');
  assert(selected.page_id === pageId && selected.plan_hash === hash(ctx.plan) && sha(selected.composition_hash), 'stale-final-composition-selection');
  const actual = await readJson(ctx.root, base + '/' + selected.composition_hash + '/manifest.json');
  assert(actual.page_id === pageId && actual.composition_hash === selected.composition_hash && hash(actual) === selected.manifest_hash, 'invalid-final-composition-selection');
  const c = await inputs(ctx, actual.basis.job_hash, options), expected = manifestFor(c);
  await verify(ctx, actual, expected, c.rendered);
  return { manifest: actual, visual: c.visual };
}

if (process.argv[1] && path.resolve(process.argv[1]) === ownFile) {
  const [workspace, runId, planFile, jobHash, fontFile] = process.argv.slice(2);
  Promise.resolve().then(async () => {
    assert(workspace && runId && planFile && jobHash && fontFile, 'invalid-final-compose-command');
    return composeFinalPage(workspace, runId, await readJson(path.dirname(path.resolve(planFile)), path.basename(planFile)), jobHash,
      { font_file: path.resolve(fontFile), node_modules: process.env.PPT_AGENT_NODE_MODULES });
  }).then(v => process.stdout.write(JSON.stringify(v) + '\n')).catch(e => {
    process.stderr.write(JSON.stringify({ error: failureCode(e) }) + '\n'); process.exitCode = 1;
  });
}
