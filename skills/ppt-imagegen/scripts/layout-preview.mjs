import { sourceDisplay, displayedDesign, displayedScene } from '../../_shared/scripts/source-display.mjs';
import { FULL_PAGE_CONTRACT, assertFullPage } from '../../_shared/scripts/full-page-contract.mjs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { assert, record, hash, rejectCredentials, readJson, optionalJson, readText, readBytes, writeJson, writeBytes, writeText, withWriter, runDirectory, failureCode } from '../../_shared/scripts/run-files.mjs';
import { validatePageSpecLock, validateNarrativeLock } from '../../ppt-content/scripts/narrative.mjs';
import { validateLayoutSystem, validateStyleSystem } from './layout-tokens.mjs';
import { validateVisualPlan } from '../../_shared/scripts/page-visual-plan.mjs';
import { renderStructuredScene } from '../../_shared/scripts/structured-scene.mjs';
import { pageStructuredScene } from '../../_shared/scripts/page-data-scene.mjs';
import { configureFontconfig } from '../../_shared/scripts/fontconfig-runtime.mjs';
import { pageSourceEvidence, citationCandidates } from '../../_shared/scripts/source-evidence.mjs';
import { inspectReferenceFont, presentationTypography } from '../../_shared/scripts/presentation-typography.mjs';
export { validateLayoutSystem } from './layout-tokens.mjs';

const directory = 'imagegen/layout';
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ownFile = fileURLToPath(import.meta.url);

export function selectCalibration(pages) {
  assert(Array.isArray(pages) && pages.length >= 3, 'three-distinct-calibration-pages-required');
  const regionCount = regions => regions.reduce((n, r) => n + 1 + (r.children ? regionCount(r.children) : 0), 0);
  const rank = pages.slice(1).map((page, i) => ({ page_id: page.page_id, order: i + 1,
    score: (page.quantitative ? 100 : 0) + page.dataset_ids.length * 30 + page.asset_ids.length * 20 +
      ({ low: 0, medium: 30, high: 60 })[page.density] + regionCount(page.layout.regions) * 5 +
      [...Object.values(page.copy).join('')].length / 20 }));
  rank.sort((a, b) => b.score - a.score || a.order - b.order);
  const complex = rank[0];
  const remaining = rank.slice(1).sort((a, b) => a.score - b.score || a.order - b.order);
  const representative = remaining[Math.floor((remaining.length - 1) / 2)];
  return { page_ids: [pages[0].page_id, representative.page_id, complex.page_id],
    roles: { cover: pages[0].page_id, representative: representative.page_id, complex: complex.page_id },
    ranking: rank, method: 'density-data-assets-regions-copy-v1' };
}

export function layoutRegions(page, system) {
  assert(page.visual_plan, 'page-visual-plan-required-before-layout');
  validateVisualPlan(page.visual_plan, page.copy.conclusion);
  assert(hash(page.copy) === hash(page.visual_plan.copy), 'page-design-copy-mismatch');
  return {safe_area:{x:0,y:0,width:1280,height:608},
    regions:displayedDesign(page.visual_plan).regions.filter(r=>r.role!=='visual').map(({description,...r})=>r)};
}

export async function runtime(options) {
  assert(options && path.isAbsolute(options.font_file ?? ''), 'explicit-font-file-required');
  const bytes = await readBytes(path.dirname(options.font_file), path.basename(options.font_file), 64 * 1024 * 1024);
  const require = options.node_modules ? createRequire(path.join(path.resolve(options.node_modules), '__ppt-runtime__.cjs')) : createRequire(import.meta.url);
  const fontconfig = configureFontconfig();
  let sharp;
  try { sharp = require('sharp'); } catch (e) { if (e.code === 'MODULE_NOT_FOUND') throw new Error('sharp-runtime-required'); throw e; }
  const code = await readBytes(path.dirname(ownFile), path.basename(ownFile));
  return { sharp, font_file: options.font_file, fingerprint: { renderer: 'sharp-pango-fixed-size-v1', versions: sharp.versions,
    font_hash: digest(bytes), fontconfig, renderer_source_hash: digest(code),
    source_display_renderer_hash: digest(await readBytes(fileURLToPath(new URL('../../_shared/scripts/',import.meta.url)), 'source-display.mjs')),
    source_evidence_renderer_hash: digest(await readBytes(fileURLToPath(new URL('../../_shared/scripts/',import.meta.url)), 'source-evidence.mjs')),
    data_scene_renderer_hash: digest(await readBytes(fileURLToPath(new URL('../../_shared/scripts/',import.meta.url)), 'page-data-scene.mjs')),
    page_contract_hash: digest(await readBytes(fileURLToPath(new URL('../../_shared/scripts/',import.meta.url)), 'page-visual-plan.mjs')),
    typography_contract_hash: digest(await readBytes(fileURLToPath(new URL('../../_shared/scripts/',import.meta.url)), 'presentation-typography.mjs')),
    structured_renderer_hash: digest(await readBytes(fileURLToPath(new URL('../../_shared/scripts/',import.meta.url)), 'structured-scene.mjs')) } };
}

export async function context(workspace, runId) {
  const pageLock = await validatePageSpecLock(workspace, runId);
  const { ctx, plan } = await validateNarrativeLock(workspace, runId);
  const document = await readJson(ctx.root, 'narrative/page-specs.json');
  const sources = (await readText(ctx.root, 'research/sources.jsonl')).trim().split('\n').filter(Boolean).map(JSON.parse);
  return { ...ctx, plan, document, sources, upstream: { ...ctx.upstream, page_spec_lock_hash: pageLock.page_spec_lock_hash } };
}

function preparePlan(ctx, system, runtimeFingerprint) {
  validateStyleSystem(ctx.pack.style, system);
  for(const page of ctx.document.pages) layoutRegions(page, system);
  return { schema_version: 1, pipeline_contract: FULL_PAGE_CONTRACT, upstream: ctx.upstream, system, runtime: runtimeFingerprint,
    ...(ctx.pack.style.mode === 'selected' ? { style_direction: ctx.pack.style.direction } : {}),
    canvas: { width: 1280, height: 720 }, calibration: selectCalibration(ctx.document.pages),
    pages: ctx.document.pages.map(p => ({ page_id: p.page_id, page_spec_hash: hash(p) })),
    profile: 'layout-preview', quality: 'low', provider_execution: false };
}

async function textImage(rt, system, value, size, width, color = system.colors.ink) {
  // Never pass height: Pango's height option enables automatic font shrinking.
  return rt.sharp({ text: { text: '<span foreground="' + color + '">' + esc(value) + '</span>',
    font: system.font_family + ' ' + size, fontfile: rt.font_file, width, dpi: 72, rgba: true, wrap: 'word-char' } })
    .png().toBuffer({ resolveWithObject: true });
}

export async function renderPage(ctx, page, system, rt) {
  const referenceFont = await inspectReferenceFont(rt.font_file, system.font_family, system);
  const geometry = layoutRegions(page, system);
  const display = sourceDisplay(page.visual_plan), visible = displayedDesign(page.visual_plan);
  const issues = ['visual-layer-placeholder', 'style-and-font-coverage-review-required'];
  const parts = [], textLayers = [];
  const place = async (id, value, size, box, color) => {
    const result = await textImage(rt, system, value, size, box.width, color);
    const overflow = result.info.height > box.height || result.info.width > box.width;
    textLayers.push({ id, text: value, font_size: size, box, measured_width: result.info.width, measured_height: result.info.height,
      png_hash: digest(result.data), overflow });
    if (overflow) {
      issues.push('text-overflow:' + id);
      parts.push('<rect x="' + box.x + '" y="' + box.y + '" width="' + box.width + '" height="' + box.height + '" fill="#f1b7a6"/>');
    } else parts.push('<image x="' + box.x + '" y="' + box.y + '" width="' + result.info.width + '" height="' + result.info.height +
      '" href="data:image/png;base64,' + result.data.toString('base64') + '"/>');
  };
  await place('placeholder', 'VISUAL PLACEHOLDER / NOT APPROVABLE', 18,
    { x: system.margin, y: 16, width: 1280 - 2 * system.margin, height: 32 }, '#a13620');
  for (const region of geometry.regions) {
    const value = region.content_refs.map(ref => visible.copy[ref]).join('\n');
    await place(region.region_id, value, region.role === 'title' ? system.font_sizes.title : system.font_sizes.body, region);
  }
  const objects = visible.structured_objects;
  const {scene:evidenceScene,issues:materialIssues} = await pageStructuredScene(ctx, page, system, rt);
  const scene = displayedScene(evidenceScene, page.visual_plan);
  issues.push(...materialIssues);
  const {svg:structuredSvg} = await renderStructuredScene(scene, rt.sharp, system, rt.font_file, 1, {root:ctx.root});
  const sourceEvidence = pageSourceEvidence(ctx, page), sourceIds = sourceEvidence.map(s => s.source_id);
  if (display === 'show') {
  const citationBox = { x: system.margin, y: 620, width: 1280 - 2 * system.margin, height: 48 };
  const candidates = citationCandidates(sourceEvidence);
  let citations = candidates.at(-1);
  for (const candidate of candidates) {
    const measured = await textImage(rt, system, candidate, system.font_sizes.source, citationBox.width);
    if (measured.info.height <= citationBox.height && measured.info.width <= citationBox.width) { citations = candidate; break; }
  }
  await place('citations', citations, system.font_sizes.source, citationBox);
  }
  // Diagnostics are fully retained in the recipe/workbench. Their presentation
  // must not itself become content overflow as more actionable issues arise.
  await place('issues', '准备稿：' + issues.length + ' 项待处理；完整问题与批准条件见工作台。本页不可批准。', 16,
    { x: system.margin, y: 676, width: 1280 - 2 * system.margin, height: 36 }, '#a13620');
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720"><title>' + esc(page.copy.title) +
    '</title><rect width="1280" height="720" fill="' + system.colors.paper + '"/>' + parts.join('') + '</svg>';

  const contentPng = await rt.sharp(Buffer.from(svg)).png().toBuffer();
  const png = await rt.sharp(contentPng).composite([{ input: Buffer.from(structuredSvg), blend: 'over' }]).png().toBuffer();
  const structuredLayerHash = digest(Buffer.from(structuredSvg));
  const thumbnail = await rt.sharp(png).resize(320, 180).png().toBuffer();
  const recipe = { schema_version: 1, pipeline_contract: FULL_PAGE_CONTRACT, local_text_role: 'reference-only', page_id: page.page_id, page_spec_hash: hash(page), canvas: { width: 1280, height: 720 },
    source_display:display, typography:presentationTypography(system), reference_font:referenceFont,
    authoritative_copy:page.copy, evidence_scene:evidenceScene, visual_plan:page.visual_plan, structured_objects:objects, structured_scene:scene, structured_layer_hash:structuredLayerHash,
    ...geometry, text_layers: textLayers, citations: sourceIds, source_evidence: sourceEvidence, copy: visible.copy, dataset_ids: page.dataset_ids, asset_ids: page.asset_ids,
    visual_layer: { status: 'placeholder', reason: 'visual-request-not-executed', requested_dimensions: null, decoded_dimensions: null },
    runtime: rt.fingerprint, system_hash: hash(system), content_layer_hash: digest(Buffer.from(svg)), composite_hash: digest(png),
    thumbnail_hash: digest(thumbnail), issues };
  return { svg, structuredSvg, png, thumbnail, recipe };
}

export async function prepareLayoutCalibration(workspace, runId, system, options) {
  const rt = await runtime(options);
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    const ctx = await context(workspace, runId), plan = preparePlan(ctx, system, rt.fingerprint), planHash = hash(plan);
    assert(!(await optionalJson(root, directory + '/layout-lock.json')), 'layout-already-locked');
    assert(!(await optionalJson(root, directory + '/smoke/layout-smoke-approval.json')), 'calibration-revision-required');
    const base = directory + '/preparation/' + planHash;
    const existing = await optionalJson(root, base + '/manifest.json');
    if (existing) {
      await validateBundle(ctx, existing, rt, plan);
      await writeJson(root, directory + '/layout-workflow-state.json', { schema_version: 1, plan_hash: planHash, manifest_hash: hash(existing) });
      return { reused: true, status: 'layout_calibration_blocked', review: path.join(root, base, 'review.html'), plan_hash: planHash };
    }
    const pages = [];
    for (const id of plan.calibration.page_ids) {
      const page = ctx.document.pages.find(p => p.page_id === id);
      try {
        const rendered = await renderPage(ctx, page, system, rt);
        const files = { content: base + '/content-layers/' + id + '.svg', structured: base + '/structured-layers/' + id + '.svg', recipe: base + '/recipes/' + id + '.json',
          composite: base + '/composites/' + id + '.png', thumbnail: base + '/thumbnails/' + id + '.png' };
        await writeText(root, files.content, rendered.svg);
        await writeText(root, files.structured, rendered.structuredSvg);
        await writeJson(root, files.recipe, rendered.recipe);
        await writeBytes(root, files.composite, rendered.png);
        await writeBytes(root, files.thumbnail, rendered.thumbnail);
        pages.push({ page_id: id, status: 'placeholder', files, hashes: { content: digest(Buffer.from(rendered.svg)), structured: digest(Buffer.from(rendered.structuredSvg)), recipe: hash(rendered.recipe),
          composite: digest(rendered.png), thumbnail: digest(rendered.thumbnail) }, issues: rendered.recipe.issues });
      } catch (error) { pages.push({ page_id: id, status: 'failed', error: failureCode(error) }); }
    }
    const review = '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>低画质布局校准准备</title><style>body{background:#f6f1e8;color:#24323c;margin:0;padding:4vw;font:17px/1.6 Georgia,"Songti SC",serif}main{max-width:1200px;margin:auto}img{width:100%;height:auto;border:1px solid #c7bba5}article{margin:32px 0}pre{white-space:pre-wrap;overflow-wrap:anywhere}.issue{color:#a13620}</style>' +
      '<main><h1>布局校准准备：仅内容与几何评审</h1><p class="issue">Provider 尚未执行。视觉层是明确占位，不是生成图片；不能批准校准、展开剩余页或进入布局锁。</p>' +
      pages.map(p => '<article><h2>' + esc(p.page_id) + '</h2>' + (p.status === 'failed' ? '<p class="issue">失败：' + esc(p.error) + '</p>' :
        '<img alt="' + esc(p.page_id) + ' 视觉占位校准预览" src="composites/' + esc(p.page_id) + '.png"><pre class="issue">' + esc(p.issues.join('\n')) + '</pre>') + '</article>').join('') + '</main></html>';
    await writeText(root, base + '/review.html', review);
    const manifest = { schema_version: 1, plan, pages, review_hash: digest(Buffer.from(review)), provider_executed: false, layout_approved: false };
    await writeJson(root, base + '/manifest.json', manifest);
    await writeJson(root, directory + '/layout-workflow-state.json', { schema_version: 1, plan_hash: planHash, manifest_hash: hash(manifest) });
    return { status: 'layout_calibration_blocked', plan_hash: planHash, calibration: plan.calibration, pages,
      review: path.join(root, base, 'review.html'), remaining_page_ids: plan.pages.filter(p => !plan.calibration.page_ids.includes(p.page_id)).map(p => p.page_id),
      blockers: pages.flatMap(p => (p.issues ?? [p.error]).map(issue => issue + ':' + p.page_id)), layout_approved: false };
  });
}

async function validateBundle(ctx, manifest, rt, plan) {
  assert(hash(manifest.plan) === hash(plan) && manifest.schema_version === 1 && manifest.provider_executed === false &&
    manifest.layout_approved === false, 'stale-layout-preparation');
  assert(hash(manifest.pages.map(p => p.page_id)) === hash(plan.calibration.page_ids), 'invalid-calibration-page-set');
  const base = directory + '/preparation/' + hash(plan);
  assert(digest(await readBytes(ctx.root, base + '/review.html')) === manifest.review_hash, 'layout-review-changed');
  for (const page of manifest.pages) {
    assert(['placeholder', 'failed'].includes(page.status), 'invalid-preparation-status');
    if (page.status === 'failed') { assert(typeof page.error === 'string', 'missing-page-failure'); continue; }
    const expected = { content: base + '/content-layers/' + page.page_id + '.svg', structured: base + '/structured-layers/' + page.page_id + '.svg', recipe: base + '/recipes/' + page.page_id + '.json',
      composite: base + '/composites/' + page.page_id + '.png', thumbnail: base + '/thumbnails/' + page.page_id + '.png' };
    assert(hash(page.files) === hash(expected), 'invalid-layout-artifact-path');
    const recipe = await readJson(ctx.root, page.files.recipe);
    assert(hash(recipe) === page.hashes.recipe && recipe.page_spec_hash === plan.pages.find(p => p.page_id === page.page_id).page_spec_hash &&
      hash(recipe.runtime) === hash(rt.fingerprint) && recipe.visual_layer.status === 'placeholder' &&
      hash(recipe.issues) === hash(page.issues), 'layout-recipe-changed');
    const spec = ctx.document.pages.find(p => p.page_id === page.page_id);
    assert(recipe.system_hash === hash(plan.system) && hash(recipe.canvas) === hash(plan.canvas) &&
      hash(recipe.copy) === hash(displayedDesign(spec.visual_plan).copy) &&
      hash(recipe.authoritative_copy) === hash(spec.copy) && recipe.source_display === sourceDisplay(spec.visual_plan) && hash(recipe.regions) === hash(layoutRegions(spec, plan.system).regions) &&
      recipe.content_layer_hash === page.hashes.content && recipe.structured_layer_hash === page.hashes.structured && recipe.composite_hash === page.hashes.composite &&
      recipe.thumbnail_hash === page.hashes.thumbnail && page.issues.includes('visual-layer-placeholder'), 'invalid-layer-lineage');
    for (const kind of ['content', 'structured', 'composite', 'thumbnail']) {
      const bytes = await readBytes(ctx.root, page.files[kind]);
      assert(digest(bytes) === page.hashes[kind], 'layout-artifact-changed');
      if (kind !== 'content' && kind !== 'structured') {
        const decoded = await rt.sharp(bytes, { limitInputPixels: 1280 * 720 }).raw().toBuffer({ resolveWithObject: true });
        assert(decoded.info.width === (kind === 'composite' ? 1280 : 320) && decoded.info.height === (kind === 'composite' ? 720 : 180), 'invalid-composite-dimensions');
      }
    }
  }
}

export async function validateLayoutPreparation(workspace, runId, options) {
  const ctx = await context(workspace, runId), rt = await runtime(options);
  const state = await readJson(ctx.root, directory + '/layout-workflow-state.json');
  assert(state.schema_version === 1 && /^[a-f0-9]{64}$/.test(state.plan_hash), 'invalid-layout-state');
  const manifest = await readJson(ctx.root, directory + '/preparation/' + state.plan_hash + '/manifest.json');
  assert(hash(manifest) === state.manifest_hash, 'layout-manifest-changed');
  assertFullPage(manifest.plan);
  const plan = preparePlan(ctx, manifest.plan.system, rt.fingerprint);
  assert(hash(plan) === state.plan_hash, 'stale-layout-preparation');
  await validateBundle(ctx, manifest, rt, plan);
  const pages = manifest.pages.map(p => ({page_id:p.page_id,status:p.status,issues:p.issues ?? [p.error]}));
  const failed = pages.some(p => p.status === 'failed');
  const contentBlocked = pages.some(p => p.issues.some(issue => !['visual-layer-placeholder','style-and-font-coverage-review-required'].includes(issue)));
  return { valid: true, artifacts_valid: true, stage: 'layout_calibration_blocked', plan_hash: state.plan_hash,
    layout_approved: false, layout_approvable: false, provider_executed: false,
    next_step: failed ? 'repair-layout-preparation' : contentBlocked ? 'repair-layout-content' : 'plan-layout-visual',
    blockers: pages.flatMap(p => p.issues.map(issue => issue + ':' + p.page_id)), pages, calibration_page_ids: plan.calibration.page_ids };
}

async function main([mode, workspace, runId, systemFile, fontFile]) {
  if (mode === 'validate') fontFile = systemFile;
  assert(workspace && runId && fontFile, 'workspace-run-and-font-file-required');
  const options = { font_file: path.resolve(fontFile), node_modules: process.env.PPT_AGENT_NODE_MODULES };
  if (mode === 'validate') return validateLayoutPreparation(workspace, runId, options);
  assert(mode === 'prepare', 'unknown-layout-command');
  const system = await readJson(path.dirname(path.resolve(systemFile)), path.basename(systemFile));
  return prepareLayoutCalibration(workspace, runId, system, options);
}
if (process.argv[1] && path.resolve(process.argv[1]) === ownFile) {
  main(process.argv.slice(2)).then(x => process.stdout.write(JSON.stringify(x, null, 2) + '\n')).catch(e => {
    process.stderr.write(JSON.stringify({ error: failureCode(e) }) + '\n'); process.exitCode = 1;
  });
}
