import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assert, record, hash, rejectCredentials, readJson, optionalJson, readBytes, writeJson, writeText, withWriter, runDirectory, failureCode } from '../../_shared/scripts/run-files.mjs';
import { validateLayoutLockInWriter } from '../../ppt/scripts/approve-layout.mjs';
import { bytesHash } from './images-provider.mjs';

const ownFile = fileURLToPath(import.meta.url);
export const finalDirectory = 'imagegen/final';
export const renderModePlanFile = finalDirectory + '/render-mode-plan.json';
const id = value => typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,79}$/.test(value);
const sha = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

function chooseMode(page, index, total) {
  const lowText = page.visual_weight === 'high' && page.density === 'low' &&
    !page.dataset_ids?.length && !page.asset_ids?.length && !page.quantitative &&
    Object.values(page.copy ?? {}).join('').length <= 160;
  return lowText && (index === 0 || index === total - 1) ? 'full-slide' : 'visual-layer';
}

export function buildRenderModePlan(layoutManifest, lock, sourceHash, pageSpecs, calibrationIds) {
  rejectCredentials({ layoutManifest, lock, pageSpecs, calibrationIds });
  assert(record(layoutManifest) && record(lock) && sha(lock.manifest_hash) && sha(sourceHash), 'invalid-layout-lock-input');
  assert(hash(layoutManifest) === lock.manifest_hash, 'stale-layout-manifest');
  const pages = layoutManifest.pages;
  assert(Array.isArray(pages) && pages.length >= 3 && pages.every(p => id(p.page_id) && sha(p.composition_hash) && sha(p.manifest_hash)), 'invalid-layout-page-set');
  assert(Array.isArray(pageSpecs) && pages.every(p => pageSpecs.some(s => s.page_id === p.page_id)), 'final-page-specs-required');
  assert(Array.isArray(calibrationIds) && calibrationIds.length === 3 && new Set(calibrationIds).size === 3 &&
    calibrationIds.every(id => pages.some(p => p.page_id === id)), 'final-calibration-page-set-required');
  const modes = pages.map((p, index) => ({ page_id: p.page_id, mode: chooseMode(pageSpecs.find(s => s.page_id === p.page_id), index, pages.length),
    rationale: 'preserve-approved-layout-with-deterministic-exact-overlays',
    exact_content_risk: 'requires-deterministic-overlay',
    deterministic_overlays: ['title', 'copy', 'data', 'citations', 'logos', 'approved-assets'],
    page_spec_hash: hash(pageSpecs.find(s => s.page_id === p.page_id)),
    layout_composition_hash: p.composition_hash, layout_manifest_hash: p.manifest_hash,
    preserved_regions: 'all-approved-content-and-safe-regions', editable_regions: 'visual-layer-detail-only',
    validation_profile: 'final-render', request_dependencies: { layout_lock_hash: hash(lock), source_hash: sourceHash } }));
  const calibration_page_ids = [...calibrationIds];
  for (const mode of new Set(modes.map(p => p.mode))) {
    if (!modes.some(p => calibration_page_ids.includes(p.page_id) && p.mode === mode)) {
      calibration_page_ids[1] = modes.find(p => p.mode === mode).page_id;
    }
  }
  return { schema_version: 1, scope: 'flow-06-final-render', layout_lock_hash: hash(lock), layout_manifest_hash: hash(layoutManifest),
    source_hash: sourceHash, canvas: { width: 3840, height: 2160 }, target_quality: 'highest', standard_4k: { width: 3840, height: 2160 },
    pages: modes, calibration_page_ids: [...new Set(calibration_page_ids)], provider_execution: false,
    final_calibration_approved: false, final_image_locked: false,
    blockers_before_execution: ['provider-capability-and-reference-policy-required', 'final-calibration-and-final-image-approval-required'] };
}

const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const reviewHtml = plan => '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>最高画质渲染计划</title>' +
  '<style>body{max-width:1100px;margin:auto;padding:4vw;background:#f6f1e8;color:#24323c;font:17px/1.7 Georgia,"Songti SC",serif}pre{white-space:pre-wrap;overflow-wrap:anywhere}</style>' +
  '<h1>最高画质渲染计划</h1><p>仅规划，未发送 Provider 请求。3840x2160 是目标尺寸，不是原生 4K 证明。校准和最终图片均未获批准。</p>' +
  '<pre>' + esc(JSON.stringify(plan, null, 2)) + '</pre><h2>计划指纹</h2><pre>' + hash(plan) + '</pre></html>';

async function readPlanInputs(workspace, runId) {
  const root = await runDirectory(workspace, runId), lock = await readJson(root, 'imagegen/layout/layout-lock.json');
  const manifest = await readJson(root, 'imagegen/layout/layout-preview-manifest.json');
  assert(lock.manifest_hash === hash(manifest), 'stale-layout-manifest');
  const sourceHash = bytesHash(await readBytes(path.dirname(ownFile), path.basename(ownFile)));
  const specs = await readJson(root, 'narrative/page-specs.json');
  const preparation = await readJson(root, 'imagegen/layout/full-deck/plans/' + manifest.plan_hash + '/preparation.json');
  const calibrationIds = preparation.plan.calibration_pages.map(p => p.page_id);
  return { root, lock, manifest, sourceHash, pageSpecs: specs.pages, calibrationIds };
}

export async function prepareFinalRenderPlan(workspace, runId, options = {}) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    assert(!(await optionalJson(root, finalDirectory + '/final-calibration-approval.json')) &&
      !(await optionalJson(root, finalDirectory + '/final-image-lock.json')), 'final-render-plan-closed');
    const validation = await validateLayoutLockInWriter(workspace, runId, options);
    const inputs = await readPlanInputs(workspace, runId);
    assert(validation.valid && validation.layout_lock_hash === hash(inputs.lock), 'layout-lock-validation-required');
    const plan = buildRenderModePlan(inputs.manifest, inputs.lock, inputs.sourceHash, inputs.pageSpecs, inputs.calibrationIds), planHash = hash(plan);
    const existing = await optionalJson(root, renderModePlanFile);
    const html = Buffer.from(reviewHtml(plan));
    if (existing) {
      assert(hash(existing) === planHash, 'final-render-plan-changed');
      assert((await readBytes(root, finalDirectory + '/render-mode-review.html')).equals(html), 'final-render-review-changed');
    } else {
      await writeText(root, finalDirectory + '/render-mode-review.html', html.toString());
      await writeJson(root, renderModePlanFile, plan);
    }
    return { status: 'final_render_plan_ready', plan_hash: planHash, calibration_page_ids: plan.calibration_page_ids,
      page_count: plan.pages.length, provider_requests: 0, final_calibration_approved: false,
      review: path.join(root, finalDirectory, 'render-mode-review.html'), reused: Boolean(existing), blockers: plan.blockers_before_execution };
  });
}

export async function validateFinalRenderPlan(workspace, runId, options = {}) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, () => validateFinalRenderPlanInWriter(workspace, runId, options));
}

export async function validateFinalRenderPlanInWriter(workspace, runId, options = {}) {
    const root = await runDirectory(workspace, runId);
    const validation = await validateLayoutLockInWriter(workspace, runId, options);
    const inputs = await readPlanInputs(workspace, runId);
    assert(validation.layout_lock_hash === hash(inputs.lock), 'layout-lock-validation-required');
    const plan = await readJson(root, renderModePlanFile), expected = buildRenderModePlan(inputs.manifest, inputs.lock, inputs.sourceHash, inputs.pageSpecs, inputs.calibrationIds);
    assert(hash(plan) === hash(expected) && plan.provider_execution === false && plan.final_calibration_approved === false && plan.final_image_locked === false, 'invalid-final-render-plan');
    assert((await readBytes(root, finalDirectory + '/render-mode-review.html')).equals(Buffer.from(reviewHtml(expected))), 'final-render-review-changed');
    return { valid: true, stage: 'final_render_planning', plan_hash: hash(plan), calibration_page_ids: plan.calibration_page_ids,
      page_count: plan.pages.length, next_step: 'final-calibration-generation' };
}

async function main([mode, workspace, runId, fontFile]) {
  assert(['prepare', 'validate'].includes(mode) && workspace && runId && fontFile, 'invalid-final-render-plan-command');
  const options = { font_file: path.resolve(fontFile), node_modules: process.env.PPT_AGENT_NODE_MODULES };
  if (mode === 'prepare') return prepareFinalRenderPlan(workspace, runId, options);
  return validateFinalRenderPlan(workspace, runId, options);
}
if (process.argv[1] && path.resolve(process.argv[1]) === ownFile) {
  main(process.argv.slice(2)).then(x => process.stdout.write(JSON.stringify(x, null, 2) + '\n')).catch(e => {
    process.stderr.write(JSON.stringify({ error: failureCode(e) }) + '\n'); process.exitCode = 1;
  });
}
