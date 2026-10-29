import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assert, record, hash, rejectCredentials, readJson, optionalJson, readBytes,
  writeJson, writeBytes, writeText, withWriter, runDirectory, failureCode
} from '../../_shared/scripts/run-files.mjs';
import { validDecision } from '../../ppt-research/scripts/research.mjs';
import { buildRequest } from './ppt-imagegen.mjs';
import { loadImageDecoder, providerEndpoint, sendGeneration, inspectProviderImage, bytesHash } from './images-provider.mjs';
import { recordFinalCalibrationApproval, recordFinalImageLock, validateFinalImageLock, validateFinalCalibration } from './final-approval.mjs';
export { recordFinalCalibrationApproval, recordFinalImageLock, validateFinalImageLock, validateFinalCalibration };
import { finalContextInWriter, finalPageBasis, fontHash } from './final-context.mjs';
import { withLayoutReadPass } from './layout-read-pass.mjs';

export const finalDirectory = 'imagegen/final';
export const jobsDirectory = finalDirectory + '/jobs';
export const calibrationApprovalFile = finalDirectory + '/final-calibration-approval.json';
export const finalImageLockFile = finalDirectory + '/final-image-lock.json';
export const finalDeckChecks = ['page_order', 'exact_content', 'layout_preservation', 'visual_continuity', 'material_repetition', 'dimensions', '4k_provenance', 'zero_issues'];
const ownFile = fileURLToPath(import.meta.url);
const sha = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const id = value => typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,79}$/.test(value);

function finalSize(plan) {
  assert(record(plan) && record(plan.canvas) && plan.canvas.width === 3840 && plan.canvas.height === 2160,
    'final-4k-canvas-required');
  return plan.canvas.width + 'x' + plan.canvas.height;
}

function sizeObject(size) {
  const match = /^(\d+)x(\d+)$/.exec(size ?? '');
  assert(match, 'invalid-final-size');
  return { width: Number(match[1]), height: Number(match[2]) };
}

function pageFromPlan(plan, pageId) {
  assert(Array.isArray(plan.pages) && plan.pages.length > 0 && id(pageId), 'final-page-required');
  const page = plan.pages.find(p => p.page_id === pageId);
  assert(page && sha(page.page_spec_hash) && sha(page.layout_composition_hash) && sha(page.layout_manifest_hash), 'final-page-not-in-plan');
  return page;
}

export async function buildFinalRenderJob(plan, input, reference = null) {
  rejectCredentials(input);
  assert(record(plan) && sha(input?.plan_hash) && input.plan_hash === hash(plan), 'stale-final-render-plan');
  assert(record(input) && Object.keys(input).every(k => ['plan_hash', 'page_id', 'attempt_id', 'visual_direction', 'capability', 'provider', 'max_cost', 'scope', 'run_id', 'fixture'].includes(k)), 'invalid-final-render-input');
  const page = pageFromPlan(plan, input.page_id);
  assert(typeof input.attempt_id === 'string' && /^[a-z0-9][a-z0-9-]{0,79}$/.test(input.attempt_id), 'explicit-final-attempt-id-required');
  assert(typeof input.visual_direction === 'string' && input.visual_direction.trim() && input.visual_direction.length <= 4000, 'final-visual-direction-required');
  assert(input.scope === 'calibration' || input.scope === 'batch', 'invalid-final-render-scope');
  assert(record(input.provider) && Object.keys(input.provider).every(k => ['base_url', 'timeout_ms'].includes(k)), 'invalid-final-provider');
  const timeout = input.provider.timeout_ms ?? 120000;
  assert(Number.isInteger(timeout) && timeout >= 50 && timeout <= 180000, 'invalid-final-provider-timeout');
  const standardSize = finalSize(plan);
  const nativeSize = input.capability?.native_size ?? standardSize;
  const nativeDimensions = sizeObject(nativeSize);
  assert(nativeDimensions.width * 9 === nativeDimensions.height * 16, 'native-final-size-must-be-16x9');
  assert(nativeDimensions.width <= 3840 && nativeDimensions.height <= 2160, 'final-native-size-outside-supported-range');
  const prompt = [
    'Create a premium presentation visual layer for a locked 16:9 slide.',
    'Do not generate any text, letters, numbers, data values, chart labels, citations, logos or watermarks.',
    'Exact slide copy and approved assets will be composited deterministically after generation.',
    'Preserve quiet space for all approved content and safe regions.',
    ...(reference ? ['Locked geometry on 1280x720 canvas: ' + JSON.stringify(reference.regions),
      'Approved palette: ' + JSON.stringify(reference.colors)] : []),
    ...(reference?.style_direction ? ['Approved style rules (preserve): ' + JSON.stringify(reference.style_direction)] : []),
    'Render mode: ' + page.mode + '.',
    'Visual direction: ' + input.visual_direction
  ].join('\n');
  const planned = buildRequest({ profile: 'final-render', prompt, render_mode: page.mode, count: 1,
    max_cost: input.max_cost, exact_content: page.mode === 'visual-layer',
    size: nativeSize, upstream_hashes: { layout_lock_hash: plan.layout_lock_hash, layout_manifest_hash: page.layout_manifest_hash,
      composition_hash: page.layout_composition_hash, page_spec_hash: page.page_spec_hash } }, input.capability);
  const endpoint = providerEndpoint(input.provider.base_url, input.fixture === true);
  const sourceHashes = {};
  for (const file of [ownFile, fileURLToPath(new URL('./images-provider.mjs', import.meta.url)), fileURLToPath(new URL('./ppt-imagegen.mjs', import.meta.url))]) {
    sourceHashes[path.basename(file)] = bytesHash(await readBytes(path.dirname(file), path.basename(file)));
  }
  const job = { schema_version: 2, run_id: input.run_id, plan_hash: input.plan_hash, page_id: page.page_id,
    attempt_id: input.attempt_id, scope: input.scope, fixture: input.fixture === true, endpoint,
    timeout_ms: timeout, render_mode: page.mode, request: planned.request, request_hash: planned.request_hash,
    payload: { model: planned.request.model, quality: planned.request.quality, size: planned.request.size, n: 1,
      background: 'auto', output_format: 'png', moderation: 'auto', prompt },
    capability: input.capability, visual_direction_hash: hash(input.visual_direction), source_hashes: sourceHashes,
    input, reference, reference_policy: 'locked-geometry-only-no-image-attachments',
    layout_lock_hash: plan.layout_lock_hash, layout_composition_hash: page.layout_composition_hash,
    layout_manifest_hash: page.layout_manifest_hash, page_spec_hash: page.page_spec_hash,
    standard_dimensions: sizeObject(standardSize), native_dimensions: nativeDimensions,
    estimated_cost: planned.estimated_cost, actual_cost: null, billing_limit_enforced: false,
    final_image_locked: false, provider_executed: false };
  return { job, job_hash: hash(job) };
}

function authorize(job, jobHash, decision) {
  rejectCredentials(decision);
  assert(validDecision(decision, 'final-render-execution') && decision.job_hash === jobHash &&
    decision.max_requests === 1 && decision.max_cost === job.request.max_cost &&
    decision.data_scope === 'visual-prompt-only-no-attachments' &&
    (job.request.pricing_status !== 'unknown' || decision.acknowledge_unknown_cost === true),
    'exact-final-render-authorization-required');
}

function imagePaths(jobHash) {
  const folder = jobsDirectory + '/' + jobHash;
  return { folder, original: folder + '/original-image.bin', native: folder + '/native-image.png', image: folder + '/final-image.png',
    receipt: folder + '/receipt.json', state: folder + '/state.json' };
}

const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function finalConfiguration(job) {
  return { endpoint: job.endpoint, model: job.request.model, quality: job.request.quality,
    size: job.request.size, capability_hash: job.request.capability_hash, fixture: job.fixture,
    source_hashes: job.source_hashes, font_hash: job.reference.font_hash,
    decoder_versions: job.reference.decoder_versions, reference_policy: job.reference_policy };
}

async function currentJob(ctx, input, options) {
  assert(input.plan_hash === hash(ctx.plan), 'stale-final-render-plan');
  const basis = await finalPageBasis(ctx, input.page_id);
  const reference = { regions: basis.recipe.regions.map(({x,y,width,height}) => ({x,y,width,height})),
    ...(basis.style_direction ? { style_direction: basis.style_direction } : {}),
    colors: basis.system.colors, font_hash: await fontHash(options),
    decoder_versions: loadImageDecoder(options.node_modules).versions };
  return buildFinalRenderJob(ctx.plan, { ...input, run_id: ctx.runId,
    fixture: options.fixture === true }, reference);
}

async function executionScope(ctx, job, options) {
  assert(!(await optionalJson(ctx.root, finalImageLockFile)), 'final-image-already-locked');
  const isCalibration = ctx.plan.calibration_page_ids.includes(job.page_id);
  assert(job.scope === (isCalibration ? 'calibration' : 'batch'), 'final-page-scope-mismatch');
  const approval = await optionalJson(ctx.root, calibrationApprovalFile);
  if (isCalibration) assert(!approval, 'final-calibration-already-approved');
  else {
    assert(approval, 'final-calibration-approval-required');
    const { validateFinalCalibrationInWriter } = await import('./final-approval.mjs');
    const verified = await validateFinalCalibrationInWriter(ctx, options);
    assert(hash(verified.configuration) === hash(finalConfiguration(job)), 'final-provider-configuration-changed');
  }
}

export async function planFinalRender(workspace, runId, plan, input, options = {}) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    const ctx = await withLayoutReadPass(() => finalContextInWriter(workspace, runId, plan, options));
    ctx.runId = runId;
    const { job, job_hash: jobHash } = await currentJob(ctx, input, options);
    await executionScope(ctx, job, options);
    const p = imagePaths(jobHash), existing = await optionalJson(root, p.folder + '/job.json');
    assert(!existing || hash(existing) === jobHash, 'final-job-changed');
    const html = '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>最高画质执行前确认</title><style>body{max-width:1100px;margin:auto;padding:4vw;background:#f6f1e8;color:#24323c;font:17px/1.7 Georgia,"Songti SC",serif}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#fffaf2;padding:18px}</style>' +
      '<h1>最高画质执行前确认</h1><p>仅此页面、此目标地址和一次请求。原生输出与标准 3840x2160 衍生图分别保存；计划本身不会发送 Provider 请求。</p>' +
      '<pre>' + esc(JSON.stringify(job, null, 2)) + '</pre><h2>job_hash</h2><pre>' + jobHash + '</pre></html>';
    await writeJson(root, p.folder + '/job.json', job);
    await writeText(root, p.folder + '/execution-review.html', html);
    return { status: 'final_render_ready', job_hash: jobHash, page_id: job.page_id,
      review: path.join(root, p.folder, 'execution-review.html'), provider_requests: 0, requires_authorization: true };
  });
}

async function inspectSaved(root, job, jobHash, state, sharp) {
  const p = imagePaths(jobHash);
  const receipt = await readJson(root, p.receipt);
  const original = await readBytes(root, p.original);
  const native = await readBytes(root, p.native);
  const image = await readBytes(root, p.image);
  const decoded = await inspectProviderImage(original, sharp);
  const rendered = await inspectProviderImage(image, sharp);
  const nativeRendered = await inspectProviderImage(native, sharp);
  const { width, height } = job.standard_dimensions;
  const authorization = await readJson(root, p.folder + '/authorization.json');
  authorize(job, jobHash, authorization);
  assert(state.job_hash === jobHash && state.authorization_hash === hash(authorization), 'final-authorization-changed');
  assert(hash(job) === jobHash && state.status === 'succeeded' && state.receipt_hash === hash(receipt), 'invalid-final-render-state');
  assert(receipt.job_hash === jobHash && receipt.authorization_hash === state.authorization_hash &&
    receipt.original_hash === decoded.original_hash && receipt.native_image_hash === bytesHash(native) && receipt.image_hash === bytesHash(image) &&
    receipt.decoded_dimensions.width === decoded.width && receipt.decoded_dimensions.height === decoded.height &&
    receipt.native_rendered_dimensions.width === nativeRendered.width && receipt.native_rendered_dimensions.height === nativeRendered.height &&
    receipt.rendered_dimensions.width === rendered.width && receipt.rendered_dimensions.height === rendered.height &&
    rendered.width === width && rendered.height === height && decoded.width === job.native_dimensions.width && decoded.height === job.native_dimensions.height &&
    receipt.requested_dimensions.width === job.native_dimensions.width && receipt.requested_dimensions.height === job.native_dimensions.height &&
    receipt.native_4k_verified === (decoded.width === 3840 && decoded.height === 2160) && receipt.final_image_locked === false && receipt.actual_cost === null,
    'invalid-final-render-receipt');
  const expected = decoded.width === width && decoded.height === height ? decoded.png :
    await sharp(decoded.png).resize(width, height, { fit: 'fill', kernel: 'lanczos3' }).png().toBuffer();
  assert(native.equals(decoded.png) && image.equals(expected) &&
    hash(receipt.decoder_versions) === hash(sharp.versions) && receipt.fixture === job.fixture &&
    receipt.provider_executed === !job.fixture && receipt.request_hash === job.request_hash &&
    receipt.page_id === job.page_id && receipt.scope === job.scope &&
    receipt.upscaled_4k === (decoded.width !== width || decoded.height !== height) &&
    hash(receipt.issues) === hash(['final-composition-and-review-required']) &&
    receipt.artifact_role === 'visual-layer' && sha(receipt.response_hash), 'final-image-lineage-invalid');
  return { receipt, image: path.join(root, p.image) };
}

export async function inspectFinalRenderInWriter(ctx, jobHash, options) {
  assert(sha(jobHash), 'invalid-final-job-hash');
  const p = imagePaths(jobHash), job = await readJson(ctx.root, p.folder + '/job.json');
  assert(hash(job) === jobHash && job.plan_hash === hash(ctx.plan), 'final-job-changed');
  const expected = await currentJob(ctx, job.input, { ...options, fixture: job.fixture });
  assert(expected.job_hash === jobHash, 'final-job-inputs-changed');
  const state = await readJson(ctx.root, p.state);
  const saved = await inspectSaved(ctx.root, job, jobHash, state, loadImageDecoder(options.node_modules));
  return { job, job_hash: jobHash, ...saved };
}

export async function executeFinalRender(workspace, runId, planInput, input, decision, options = {}) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    const ctx = await withLayoutReadPass(() => finalContextInWriter(workspace, runId, planInput, options));
    const { job, job_hash: jobHash } = await currentJob(ctx, input, options);
    authorize(job, jobHash, decision);
    const p = imagePaths(jobHash), existing = await optionalJson(root, p.state);
    if (existing) {
      assert(existing.status === 'succeeded', 'final-attempt-already-dispatched-no-auto-retry');
      return { ...(await inspectFinalRenderInWriter(ctx, jobHash, options)), status: 'final_image_saved', reused: true };
    }
    await executionScope(ctx, job, options);
    const sharp = loadImageDecoder(options.node_modules);
    const apiKey = job.fixture ? null : (options.env ?? process.env).PPT_AGENT_IMAGE_API_KEY;
    assert(job.fixture || (typeof apiKey === 'string' && apiKey.length > 0 && !/[\r\n]/.test(apiKey)), 'provider-credential-required');
    await writeJson(root, p.folder + '/job.json', job);
    await writeJson(root, p.folder + '/authorization.json', decision);
    await writeJson(root, p.state, { schema_version: 1, status: 'dispatched', job_hash: jobHash,
      authorization_hash: hash(decision), actual_cost: null, automatic_retry: false });
    try {
      const response = await sendGeneration({ endpoint: job.endpoint, payload: job.payload,
        timeout_ms: job.timeout_ms, api_key: apiKey, fixture: job.fixture });
      await writeBytes(root, p.original, response.original);
      const decoded = await inspectProviderImage(response.original, sharp);
      const nativeWidth = job.native_dimensions.width, nativeHeight = job.native_dimensions.height;
      assert(decoded.width === nativeWidth && decoded.height === nativeHeight, 'final-provider-dimension-mismatch');
      const standard = job.standard_dimensions;
      const standardPng = nativeWidth === standard.width && nativeHeight === standard.height ? decoded.png :
        await sharp(decoded.png, { limitInputPixels: 16 * 1024 * 1024 }).resize(standard.width, standard.height, { fit: 'fill', kernel: 'lanczos3' }).png().toBuffer();
      await writeBytes(root, p.native, decoded.png);
      await writeBytes(root, p.image, standardPng);
      const receipt = { schema_version: 1, job_hash: jobHash, page_id: job.page_id, scope: job.scope,
        authorization_hash: hash(decision), request_hash: job.request_hash, response_hash: response.response_hash,
        original_hash: decoded.original_hash, native_image_hash: bytesHash(decoded.png), image_hash: bytesHash(standardPng), original_format: decoded.format,
        decoder_versions: decoded.decoder_versions, decoded_dimensions: { width: decoded.width, height: decoded.height },
        native_rendered_dimensions: { width: nativeWidth, height: nativeHeight },
        rendered_dimensions: { width: standard.width, height: standard.height },
        requested_dimensions: { width: nativeWidth, height: nativeHeight },
        standard_dimensions: standard, upscaled_4k: nativeWidth !== standard.width || nativeHeight !== standard.height,
        upscale: nativeWidth !== standard.width ? { tool: 'sharp', kernel: 'lanczos3', input_hash: bytesHash(decoded.png), output_hash: bytesHash(standardPng) } : null,
        aspect_ratio_16_9: decoded.aspect_ratio_16_9, native_4k_verified: nativeWidth === 3840 && nativeHeight === 2160,
        provider_executed: !job.fixture, fixture: job.fixture, actual_cost: null,
        billing_limit_enforced: false, final_image_locked: false,
        artifact_role: 'visual-layer', issues: ['final-composition-and-review-required'] };
      await writeJson(root, p.receipt, receipt);
      const current = await withLayoutReadPass(() => finalContextInWriter(workspace, runId, planInput, options));
      assert((await currentJob(current, input, options)).job_hash === jobHash, 'final-inputs-changed-during-execution');
      await executionScope(current, job, options);
      await writeJson(root, p.state, { schema_version: 1, status: 'succeeded', job_hash: jobHash,
        authorization_hash: hash(decision), receipt_hash: hash(receipt), actual_cost: null, automatic_retry: false });
      await writeJson(root, finalDirectory + '/page-locks/' + job.page_id + '.json', {
        schema_version: 1, page_id: job.page_id, plan_hash: job.plan_hash, job_hash: jobHash,
        receipt_hash: hash(receipt), image_hash: bytesHash(standardPng)
      });
      return { status: 'final_image_saved', job_hash: jobHash, receipt, image: path.join(root, p.image), final_image_locked: false };
    } catch (error) {
      const code = failureCode(error);
      await writeJson(root, p.state, { schema_version: 1, status: 'requires-review', job_hash: jobHash,
        authorization_hash: hash(decision), error: code, actual_cost: null, automatic_retry: false });
      throw new Error(code);
    }
  });
}

async function main([mode, workspace, runId, planFile, inputFile, fontFile, flag]) {
  assert(['plan', 'execute', 'calibration-approve', 'calibration-validate', 'final-approve', 'validate'].includes(mode) && workspace && runId && planFile, 'invalid-final-render-command');
  const plan = await readJson(path.dirname(path.resolve(planFile)), path.basename(planFile));
  if (['validate', 'calibration-validate'].includes(mode)) fontFile = inputFile;
  assert(fontFile && fontFile !== '--fixture' && (flag === undefined || flag === '--fixture'), 'explicit-final-font-required');
  const options = { font_file: path.resolve(fontFile), node_modules: process.env.PPT_AGENT_NODE_MODULES, fixture: flag === '--fixture' };
  if (mode === 'plan') {
    assert(inputFile, 'final-render-input-required');
    const input = await readJson(path.dirname(path.resolve(inputFile)), path.basename(inputFile));
    return planFinalRender(workspace, runId, plan, input.input, options);
  }
  if (mode === 'execute') {
    assert(inputFile && fontFile, 'final-render-input-required');
    const input = await readJson(path.dirname(path.resolve(inputFile)), path.basename(inputFile));
    const options = { node_modules: process.env.PPT_AGENT_NODE_MODULES, font_file: path.resolve(fontFile), fixture: flag === '--fixture' };
    return executeFinalRender(workspace, runId, plan, input.input, input.decision, options);
  }
  if (mode === 'validate') return validateFinalImageLock(workspace, runId, plan, options);
  if (mode === 'calibration-validate') return validateFinalCalibration(workspace, runId, plan, options);
  assert(inputFile, 'final-decision-input-required');
  const decision = await readJson(path.dirname(path.resolve(inputFile)), path.basename(inputFile));
  if (mode === 'calibration-approve') return recordFinalCalibrationApproval(workspace, runId, plan, record(decision.decision) ? decision.decision : decision, options);
  if (mode === 'final-approve') return recordFinalImageLock(workspace, runId, plan, record(decision.decision) ? decision.decision : decision, options);
  throw new Error('invalid-final-render-command');
}
if (process.argv[1] && path.resolve(process.argv[1]) === ownFile) {
  main(process.argv.slice(2)).then(x => process.stdout.write(JSON.stringify(x, null, 2) + '\n')).catch(e => {
    process.stderr.write(JSON.stringify({ error: failureCode(e) }) + '\n'); process.exitCode = 1;
  });
}
