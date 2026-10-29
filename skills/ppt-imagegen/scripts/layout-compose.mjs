import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assert, record, hash, rejectCredentials, readJson, optionalJson, readText, readBytes, writeJson, writeText, writeBytes, withWriter, runDirectory, failureCode } from '../../_shared/scripts/run-files.mjs';
import { validateLayoutPreparation } from './layout-preview.mjs';
import { inspectLayoutVisualInWriter, visualPreparationInWriter } from './layout-visual.mjs';
import { fullPlanDirectory } from './layout-full-plan.mjs';
import { withLayoutReadPass } from './layout-read-pass.mjs';
import { bytesHash, loadImageDecoder } from './images-provider.mjs';

const ownFile = fileURLToPath(import.meta.url);
const directory = 'imagegen/layout';
const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const svg = body => '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">' + body + '</svg>';
const rect = (box, color, opacity = 1) => '<rect x="' + box.x + '" y="' + box.y + '" width="' + box.width + '" height="' + box.height + '" fill="' + color + '" fill-opacity="' + opacity + '"/>';

export function extractContentOverlay(source, recipe, system) {
  assert(bytesHash(Buffer.from(source)) === recipe.content_layer_hash, 'content-layer-hash-mismatch');
  const prefix = '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720"><title>' + esc(recipe.copy.title) +
    '</title><rect width="1280" height="720" fill="' + system.colors.paper + '"/>';
  assert(source.startsWith(prefix) && source.endsWith('</svg>'), 'unsupported-content-svg');
  const body = source.slice(prefix.length, -6);
  // This parser accepts only the exact closed glyph-image grammar emitted by layout-preview.
  // It is deliberately not a generic SVG interpreter or an arbitrary markup rewrite.
  const elements = [...body.matchAll(/<image x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)" href="data:image\/png;base64,([A-Za-z0-9+/=]+)"\/>/g)];
  assert(elements.map(m => m[0]).join('') === body && elements.length === recipe.text_layers.length, 'unsupported-or-overflowing-content-svg');
  assert(recipe.text_layers.length === recipe.regions.length + 3 && recipe.text_layers[0].id === 'placeholder' &&
    recipe.text_layers.at(-2).id === 'citations' && recipe.text_layers.at(-1).id === 'issues', 'invalid-content-layer-sequence');
  const glyphs = [];
  elements.forEach((element, index) => {
    const layer = recipe.text_layers[index], bytes = Buffer.from(element[5], 'base64');
    assert(!layer.overflow && bytesHash(bytes) === layer.png_hash && bytes.toString('base64') === element[5] &&
      Number(element[1]) === layer.box.x && Number(element[2]) === layer.box.y &&
      Number(element[3]) === layer.measured_width && Number(element[4]) === layer.measured_height, 'glyph-layer-mismatch');
    if (index > 0 && index < elements.length - 2) {
      const region = recipe.regions[index - 1];
      assert(layer.id === region.region_id && hash(layer.box) === hash(region) &&
        layer.text === region.content_refs.map(ref => recipe.copy[ref]).join('\n') &&
        layer.font_size === (region.role === 'title' ? system.font_sizes.title : system.font_sizes.body), 'glyph-content-contract-mismatch');
    }
    if (index > 0 && index < elements.length - 1) glyphs.push({ index, id: layer.id, png_hash: layer.png_hash,
      font_size: layer.font_size, box: layer.box, markup: element[0] });
  });
  return { overlay: svg(glyphs.map(g => g.markup).join('')), glyphs: glyphs.map(({ markup, ...g }) => g) };
}

export function extractStructuredOverlay(source, recipe) {
  const bytes = Buffer.from(source);
  assert(bytesHash(bytes) === recipe.structured_layer_hash, 'structured-layer-hash-mismatch');
  assert(source.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">') && source.endsWith('</svg>'), 'unsupported-structured-svg');
  return { overlay: source, hash: recipe.structured_layer_hash };
}

function validateInput(input) {
  rejectCredentials(input);
  assert(record(input) && record(input.visual_input) && Object.keys(input).every(k => ['visual_input', 'settings'].includes(k)), 'invalid-composition-input');
  const settings = input.settings ?? { plate_opacity: 0.9 };
  assert(record(settings) && Object.keys(settings).every(k => k === 'plate_opacity') &&
    Number.isFinite(settings.plate_opacity) && settings.plate_opacity >= 0 && settings.plate_opacity <= 1, 'invalid-composition-settings');
  return settings;
}

async function loadInputs(workspace, runId, input, options, visual) {
  const settings = validateInput(input);
  const prepared = await visualPreparationInWriter(workspace, runId, input.visual_input, options);
  assert(visual.status === 'visual_layer_saved', 'successful-visual-layer-required');
  const root = await runDirectory(workspace, runId);
  const prep = prepared.manifest;
  const page = prep.pages.find(p => p.page_id === input.visual_input.page_id);
  assert(page?.status === 'placeholder', 'composition-calibration-page-required');
  const visualBase = directory + '/visual-jobs/' + visual.job_hash;
  const state = await readJson(root, visualBase + '/state.json');
  const job = await readJson(root, visualBase + '/job.json');
  const receipt = await readJson(root, visualBase + '/receipt.json');
  assert(hash(job) === visual.job_hash && job.preparation_hash === prepared.plan_hash && job.page_id === page.page_id &&
    state.status === 'succeeded' && state.receipt_hash === hash(receipt) && hash(receipt) === hash(visual.receipt) &&
    job.request.upstream_hashes.recipe_hash === page.hashes.recipe, 'stale-composition-visual');
  const original = await readBytes(root, visualBase + '/visual-layer.png');
  assert(bytesHash(original) === receipt.normalized_hash, 'composition-visual-changed');
  const recipe = await readJson(root, page.files.recipe);
  const source = await readText(root, page.files.content);
  const structured = await readText(root, page.files.structured);
  assert(hash(recipe) === page.hashes.recipe, 'composition-recipe-changed');
  const extracted = extractContentOverlay(source, recipe, prep.plan.system);
  const structuredExtracted = extractStructuredOverlay(structured, recipe);
  const issues = [...new Set([...page.issues.filter(i => i !== 'visual-layer-placeholder'),
    ...receipt.issues.filter(i => i !== 'hybrid-composition-not-implemented'), 'composition-contrast-and-layout-review-required'])];
  const sharp = loadImageDecoder(options.node_modules);
  const basis = { schema_version: 1, run_id: runId, page_id: page.page_id, preparation_hash: prepared.plan_hash,
    upstream: prep.plan.upstream, source_recipe_hash: page.hashes.recipe, source_content_hash: page.hashes.content,
    visual_job_hash: visual.job_hash, visual_receipt_hash: hash(receipt), visual_hash: receipt.normalized_hash,
    fixture: receipt.fixture, settings, renderer: { versions: sharp.versions,
      source_hash: bytesHash(await readBytes(path.dirname(ownFile), path.basename(ownFile))) } };
  const canonicalInput = { visual_input: { ...input.visual_input, provider: {
    base_url: job.endpoint.slice(0, -'/images/generations'.length), timeout_ms: job.timeout_ms,
  } }, settings };
  return { root, input: canonicalInput, prep, page_ids: prepared.page_ids, page, recipe, receipt, original, extracted,
    structured: structuredExtracted, sharp, basis, issues };
}

async function renderComposition(ctx, options) {
  const { sharp, prep, recipe, extracted, basis } = ctx;
  const paper = prep.plan.system.colors.paper;
  const visual = await sharp(ctx.original, { limitInputPixels: 16 * 1024 * 1024 }).resize(1280, 720, { fit: 'contain', position: 'centre' }).flatten({ background: paper }).png().toBuffer();
  const plates = svg([...recipe.regions, { x: prep.plan.system.margin, y: 612, width: 1280 - 2 * prep.plan.system.margin, height: 60 }]
    .map(box => rect(box, paper, basis.settings.plate_opacity)).join(''));
  const label = basis.fixture ? 'SYNTHETIC VISUAL / NOT APPROVED' : 'LAYOUT REVIEW / NOT APPROVED';
  const labelPng = await sharp({ text: { text: '<span foreground="#a13620">' + label + '</span>', font: prep.plan.system.font_family + ' 18',
    fontfile: options.font_file, width: 1184, dpi: 72, rgba: true, wrap: 'word-char' } }).png().toBuffer({ resolveWithObject: true });
  assert(labelPng.info.height <= 40, 'composition-label-overflow');
  const badges = svg(rect({ x: 0, y: 0, width: 1280, height: 52 }, paper, 1) +
    '<image x="48" y="16" width="' + labelPng.info.width + '" height="' + labelPng.info.height + '" href="data:image/png;base64,' + labelPng.data.toString('base64') + '"/>');
  const composite = await sharp(visual).composite([plates, ctx.structured.overlay, extracted.overlay, badges].map(s => ({ input: Buffer.from(s), blend: 'over' }))).png().toBuffer();
  const thumbnail = await sharp(composite).resize(320, 180).png().toBuffer();
  return { visual, plates: Buffer.from(plates), structured: Buffer.from(ctx.structured.overlay), content: Buffer.from(extracted.overlay), badges: Buffer.from(badges), composite, thumbnail };
}

const filenames = { visual: 'visual-review.png', plates: 'reading-plates.svg', structured: 'structured-overlay.svg', content: 'content-overlay.svg', badges: 'review-badges.svg', composite: 'composite.png', thumbnail: 'thumbnail.png' };

async function validateBundle(ctx, manifest, folder, options) {
  assert(manifest.schema_version === 1 && hash(manifest.basis) === hash(ctx.basis) &&
    manifest.composition_hash === hash(ctx.basis) && manifest.layout_approved === false &&
    hash(manifest.issues) === hash(ctx.issues) && hash(manifest.input) === hash(ctx.input), 'invalid-composition-manifest');
  const expectedRecipe = compositionRecipe(ctx);
  assert(hash(manifest.recipe) === hash(expectedRecipe), 'invalid-composition-recipe');
  const expectedLayers = await renderComposition(ctx, options);
  const buffers = {};
  for (const [kind, filename] of Object.entries(filenames)) {
    buffers[kind] = await readBytes(ctx.root, folder + '/' + filename);
    assert(bytesHash(buffers[kind]) === manifest.hashes[kind], 'composition-artifact-changed');
    assert(buffers[kind].equals(expectedLayers[kind]), 'composition-layer-reconstruction-mismatch');
  }
  assert(buffers.content.equals(Buffer.from(ctx.extracted.overlay)), 'composition-content-rewritten');
  assert(buffers.structured.equals(Buffer.from(ctx.structured.overlay)), 'composition-structured-rewritten');
  const rebuilt = await ctx.sharp(buffers.visual).composite(['plates', 'structured', 'content', 'badges'].map(kind => ({ input: buffers[kind], blend: 'over' }))).png().toBuffer();
  assert(bytesHash(rebuilt) === manifest.hashes.composite, 'composition-replay-mismatch');
  const thumbnail = await ctx.sharp(rebuilt).resize(320, 180).png().toBuffer();
  assert(bytesHash(thumbnail) === manifest.hashes.thumbnail, 'composition-thumbnail-mismatch');
  for (const kind of ['visual', 'composite', 'thumbnail']) {
    const decoded = await ctx.sharp(buffers[kind], { limitInputPixels: 1280 * 720 }).raw().toBuffer({ resolveWithObject: true });
    assert(decoded.info.width === (kind === 'thumbnail' ? 320 : 1280) && decoded.info.height === (kind === 'thumbnail' ? 180 : 720), 'composition-dimensions-invalid');
  }
  const review = await readBytes(ctx.root, folder + '/review.html');
  assert(bytesHash(review) === manifest.review_hash && review.equals(Buffer.from(reviewHtml(ctx))), 'composition-review-changed');
}

function compositionRecipe(ctx) {
  return { schema_version: 1, page_id: ctx.page.page_id, canvas: { width: 1280, height: 720 },
    layer_order: ['visual', 'plates', 'content', 'badges'], blend: 'over', visual_fit: 'contain', visual_position: 'centre', visual_base_color: ctx.prep.plan.system.colors.paper,
    plate_opacity: ctx.basis.settings.plate_opacity, regions: ctx.recipe.regions, copy: ctx.recipe.copy, glyphs: ctx.extracted.glyphs,
    structured_objects: ctx.recipe.structured_objects, structured_scene: ctx.recipe.structured_scene, structured_layer_hash: ctx.recipe.structured_layer_hash,
    visual_requested_dimensions: ctx.receipt.requested_dimensions, visual_decoded_dimensions: ctx.receipt.decoded_dimensions,
    visual_normalized_dimensions: ctx.receipt.normalized_dimensions,
    visual_aspect_normalized: ctx.receipt.aspect_normalized, visual_aspect_policy: ctx.receipt.aspect_policy,
    fixture: ctx.basis.fixture, layout_approved: false };
}

function reviewHtml(ctx) {
  return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>混合布局评审</title>' +
    '<style>body{background:#f6f1e8;color:#24323c;padding:4vw;margin:0;font:17px/1.7 Georgia,"Songti SC",serif}main{max-width:1200px;margin:auto}img{width:100%;height:auto}pre{white-space:pre-wrap;overflow-wrap:anywhere}.issue{color:#a13620}</style><main><h1>' +
    esc(ctx.recipe.copy.title) + '</h1><p class="issue">' + (ctx.basis.fixture ? '本地模拟视觉层，不代表真实 Provider 结果。' : '真实视觉层已合成，但尚未完成视觉内容和布局评审。') +
    '此稿未获校准或布局批准。</p><img src="composite.png" alt="未批准的混合布局预览"><h2>必须处理的检查</h2><pre class="issue">' + esc(ctx.issues.join('\n')) +
    '</pre><details><summary>配方与字形血缘</summary><pre>' + esc(JSON.stringify(compositionRecipe(ctx), null, 2)) + '</pre></details></main></html>';
}

export async function composeLayoutPage(workspace, runId, input, options) {
  validateInput(input);
  const root = await runDirectory(workspace, runId);
  return withWriter(root, () => withLayoutReadPass(async () => {
    const visual = await inspectLayoutVisualInWriter(workspace, runId, input.visual_input, options);
    const fullDeck = Object.hasOwn(input.visual_input, 'deck_plan_hash');
    assert((fullDeck || !(await optionalJson(root, directory + '/smoke/layout-smoke-approval.json'))) &&
      !(await optionalJson(root, directory + '/layout-lock.json')), 'calibration-revision-required');
    const ctx = await loadInputs(workspace, runId, input, options, visual), id = hash(ctx.basis);
    const folder = directory + '/compositions/' + id;
    let manifest = await optionalJson(root, folder + '/manifest.json');
    const reused = Boolean(manifest);
    if (manifest) await validateBundle(ctx, manifest, folder, options);
    else {
      const rendered = await renderComposition(ctx, options);
      for (const [kind, filename] of Object.entries(filenames)) await writeBytes(root, folder + '/' + filename, rendered[kind]);
      const html = reviewHtml(ctx);
      await writeText(root, folder + '/review.html', html);
      manifest = { schema_version: 1, composition_hash: id, basis: ctx.basis, input: ctx.input, recipe: compositionRecipe(ctx), issues: ctx.issues,
        hashes: Object.fromEntries(Object.keys(filenames).map(k => [k, bytesHash(rendered[k])])), review_hash: bytesHash(Buffer.from(html)), layout_approved: false };
      await writeJson(root, folder + '/manifest.json', manifest);
    }
    const stateFile = (fullDeck ? fullPlanDirectory(input.visual_input.deck_plan_hash) : directory) + '/composition-state.json';
    const old = await optionalJson(root, stateFile);
    if (old?.preparation_hash === ctx.basis.preparation_hash) assert(old.schema_version === 1 && record(old.pages) &&
      Object.entries(old.pages).every(([id, entry]) => ctx.page_ids.includes(id) && record(entry) &&
        /^[a-f0-9]{64}$/.test(entry.composition_hash) && /^[a-f0-9]{64}$/.test(entry.manifest_hash)), 'invalid-composition-state');
    const pages = old?.preparation_hash === ctx.basis.preparation_hash ? { ...old.pages } : {};
    pages[ctx.page.page_id] = { composition_hash: id, manifest_hash: hash(manifest) };
    await writeJson(root, stateFile, { schema_version: 1, preparation_hash: ctx.basis.preparation_hash, pages });
    return { status: 'layout_composition_review', composition_hash: id, page_id: ctx.page.page_id, reused,
      fixture: ctx.basis.fixture, layout_approved: false, issues: ctx.issues, image: path.join(root, folder, 'composite.png'), review: path.join(root, folder, 'review.html') };
  }));
}

export async function validateLayoutComposition(workspace, runId, input, options) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, () => withLayoutReadPass(() => validateLayoutCompositionInWriter(workspace, runId, input, options)));
}

export async function validateLayoutCompositionInWriter(workspace, runId, input, options) {
  validateInput(input);
  const visual = await inspectLayoutVisualInWriter(workspace, runId, input.visual_input, options);
  const root = await runDirectory(workspace, runId);
  const ctx = await loadInputs(workspace, runId, input, options, visual), id = hash(ctx.basis), folder = directory + '/compositions/' + id;
  const manifest = await readJson(root, folder + '/manifest.json');
  await validateBundle(ctx, manifest, folder, options);
  return { valid: true, status: 'layout_composition_review', composition_hash: id, page_id: ctx.page.page_id,
    fixture: ctx.basis.fixture, issues: ctx.issues, layout_approved: false };
}

// Validated, read-only selection snapshot. Caller holds the Run writer.
export async function readLayoutCompositionSetInWriter(workspace, runId, options) {
  const preparation = await validateLayoutPreparation(workspace, runId, options);
  const root = await runDirectory(workspace, runId);
  const state = await optionalJson(root, directory + '/composition-state.json');
  if (state) assert(state.schema_version === 1 && state.preparation_hash === preparation.plan_hash && record(state.pages) &&
    Object.keys(state.pages).every(id => preparation.calibration_page_ids.includes(id)), 'stale-or-invalid-composition-state');
  const pages = [], issues = [];
  for (const id of preparation.calibration_page_ids) {
    const entry = state?.pages[id];
    if (!entry) { pages.push({ page_id: id, status: 'missing' }); issues.push('layout-composition-missing:' + id); continue; }
    assert(record(entry) && /^[a-f0-9]{64}$/.test(entry.composition_hash) && /^[a-f0-9]{64}$/.test(entry.manifest_hash), 'invalid-composition-pointer');
    const manifest = await readJson(root, directory + '/compositions/' + entry.composition_hash + '/manifest.json');
    assert(!Object.hasOwn(manifest.input.visual_input, 'deck_plan_hash'), 'calibration-composition-scope-mismatch');
    assert(hash(manifest) === entry.manifest_hash && manifest.basis.page_id === id, 'composition-pointer-mismatch');
    const valid = await validateLayoutCompositionInWriter(workspace, runId, manifest.input, options);
    assert(valid.composition_hash === entry.composition_hash, 'stale-composition-selection');
    pages.push({ page_id: id, status: 'needs-review', ...entry, composite_hash: manifest.hashes.composite, fixture: valid.fixture, issues: valid.issues });
    issues.push(...valid.issues.map(issue => id + ':' + issue));
  }
  return { root, preparation, state, pages, issues };
}

export async function buildLayoutCalibrationReview(workspace, runId, options) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    const { preparation, state, pages, issues } = await readLayoutCompositionSetInWriter(workspace, runId, options);
    assert(hash(await optionalJson(root, directory + '/composition-state.json')) === hash(state), 'composition-selection-changed-during-review');
    const current = await validateLayoutPreparation(workspace, runId, options);
    assert(current.plan_hash === preparation.plan_hash, 'stale-layout-review');
    const html = '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>三页混合校准评审</title>' +
      '<style>body{margin:0;padding:4vw;background:#f6f1e8;color:#24323c;font:17px/1.7 Georgia,"Songti SC",serif}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(340px,100%),1fr));gap:24px}article{background:#fffaf2;padding:18px;border-top:3px solid #c35c43}img{width:100%;height:auto}pre{white-space:pre-wrap;overflow-wrap:anywhere}a{color:#873b2b}</style>' +
      '<h1>三页混合校准评审</h1><p>内容来自已锁定页面规格。此页只展示当前合成版本及未解决问题，不记录校准批准；模拟图不能作为真实 Provider 证据。</p><div class="grid">' +
      pages.map(p => '<article><h2>' + esc(p.page_id) + '</h2>' + (p.status === 'missing' ? '<p>此校准页尚未合成。</p>' :
        '<p>' + (p.fixture ? '模拟视觉 · 未批准' : '待评审 · 未批准') + '</p><img alt="' + esc(p.page_id) + ' 未批准的混合预览" src="compositions/' + p.composition_hash +
        '/composite.png"><p><a href="compositions/' + p.composition_hash + '/review.html">查看大图与配方</a></p><pre>' + esc(p.issues.join('\n')) + '</pre>') + '</article>').join('') + '</div></html>';
    const manifest = { schema_version: 1, preparation_hash: preparation.plan_hash, selection_hash: hash(state), pages, issues,
      complete_page_set: pages.every(p => p.status !== 'missing'), calibration_ready: false, layout_approved: false,
      html_hash: bytesHash(Buffer.from(html)) };
    await writeText(root, directory + '/composition-review.html', html);
    await writeJson(root, directory + '/composition-review.json', manifest);
    return { ...manifest, review_hash: hash(manifest), review: path.join(root, directory, 'composition-review.html') };
  });
}

async function main([mode, workspace, runId, inputFile, fontFile, flag]) {
  if (mode === 'review') { flag = fontFile; fontFile = inputFile; }
  assert(['compose', 'validate', 'review'].includes(mode) && workspace && runId && inputFile && fontFile &&
    (flag === undefined || flag === '--fixture'), 'invalid-layout-composition-command');
  const options = { font_file: path.resolve(fontFile), node_modules: process.env.PPT_AGENT_NODE_MODULES, fixture: flag === '--fixture' };
  if (mode === 'review') return buildLayoutCalibrationReview(workspace, runId, options);
  const input = await readJson(path.dirname(path.resolve(inputFile)), path.basename(inputFile));
  return mode === 'compose' ? composeLayoutPage(workspace, runId, input, options) : validateLayoutComposition(workspace, runId, input, options);
}
if (process.argv[1] && path.resolve(process.argv[1]) === ownFile) {
  main(process.argv.slice(2)).then(x => process.stdout.write(JSON.stringify(x, null, 2) + '\n')).catch(e => {
    process.stderr.write(JSON.stringify({ error: failureCode(e) }) + '\n'); process.exitCode = 1;
  });
}
