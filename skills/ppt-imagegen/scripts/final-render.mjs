import { FULL_PAGE_CONTRACT, FULL_PAGE_DATA_SCOPE, assertFullPage, fullPagePrompt, multipartText, fullPageContent, contentLayoutReference, referenceImage, saveReferenceImages, verifyReferenceImages, transportReferences } from '../../_shared/scripts/full-page-contract.mjs';
import { normalizeFinalImage } from '../../_shared/scripts/final-image-normalization.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assert, record, hash, rejectCredentials, readJson, optionalJson, readBytes,
  writeJson, writeBytes, writeText, withWriter, runDirectory, failureCode
} from '../../_shared/scripts/run-files.mjs';
import { validDecision } from '../../ppt-research/scripts/research.mjs';
import { buildRequest } from './ppt-imagegen.mjs';
import { loadImageDecoder, providerEndpoint, sendGeneration, bytesHash } from './images-provider.mjs';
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
  assertFullPage(plan);
  const page = pageFromPlan(plan, input.page_id);
  assert(page.mode === 'full-slide' && reference?.semantic_prompt && Array.isArray(reference.reference_images) && reference.reference_images.length > 0, 'full-page-content-and-image-reference-required');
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
  const prompt = multipartText(reference.semantic_prompt + '\nPreserve the approved low-quality model page composition in the second attached image, while correcting all discrepancies against the authoritative content.\nRender at highest quality; visual direction: ' + input.visual_direction);
  const planned = buildRequest({ profile: 'final-render', prompt, render_mode: page.mode, count: 1,
    max_cost: input.max_cost, exact_content: true, reference_hashes: reference.reference_images.map(x => x.sha256),
    size: nativeSize, upstream_hashes: { layout_lock_hash: plan.layout_lock_hash, layout_manifest_hash: page.layout_manifest_hash,
      composition_hash: page.layout_composition_hash, page_spec_hash: page.page_spec_hash } }, input.capability);
  const endpoint = providerEndpoint(input.provider.base_url, input.fixture === true, 'edits');
  const sourceHashes = {};
  for (const file of [ownFile, fileURLToPath(new URL('./images-provider.mjs', import.meta.url)), fileURLToPath(new URL('./ppt-imagegen.mjs', import.meta.url)), fileURLToPath(new URL('../../_shared/scripts/full-page-contract.mjs', import.meta.url)), fileURLToPath(new URL('../../_shared/scripts/final-image-normalization.mjs', import.meta.url))]) {
    sourceHashes[path.basename(file)] = bytesHash(await readBytes(path.dirname(file), path.basename(file)));
  }
  const job = { schema_version: 2, pipeline_contract: FULL_PAGE_CONTRACT, run_id: input.run_id, plan_hash: input.plan_hash, page_id: page.page_id,
    attempt_id: input.attempt_id, scope: input.scope, fixture: input.fixture === true, endpoint,
    timeout_ms: timeout, render_mode: page.mode, request: planned.request, request_hash: planned.request_hash,
    payload: { model: planned.request.model, quality: planned.request.quality, size: planned.request.size, n: 1,
      background: 'auto', output_format: 'png', moderation: 'auto', prompt },
    capability: input.capability, visual_direction_hash: hash(input.visual_direction), source_hashes: sourceHashes,
    input, reference, reference_images: reference.reference_images, data_scope: FULL_PAGE_DATA_SCOPE, content_manifest: reference.content_manifest, content_manifest_hash: hash(reference.content_manifest), reference_policy: 'content-layout-and-approved-model-page-images',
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
    decision.data_scope === job.data_scope &&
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
  return { pipeline_contract: job.pipeline_contract, endpoint: job.endpoint, model: job.request.model, quality: job.request.quality,
    size: job.request.size, capability_hash: job.request.capability_hash, fixture: job.fixture,
    source_hashes: job.source_hashes, font_hash: job.reference.font_hash,
    decoder_versions: job.reference.decoder_versions, reference_policy: job.reference_policy };
}

async function currentJob(ctx, input, options) {
  assert(input.plan_hash === hash(ctx.plan), 'stale-final-render-plan');
  const basis = await finalPageBasis(ctx, input.page_id);
  const sharp = loadImageDecoder(options.node_modules);
  const images = [await contentLayoutReference(ctx.root, basis.source, basis.recipe, basis.system, sharp),
    referenceImage(await readBytes(ctx.root, basis.folder + '/composite.png'), 'approved-layout-page', { source_composition_hash: basis.page.layout_composition_hash })];
  const reference = { semantic_prompt: fullPagePrompt(basis.recipe, basis.system, basis.style_direction), content_manifest: fullPageContent(basis.recipe), reference_images: images.map(x => x.descriptor), regions: basis.recipe.regions.map(({x,y,width,height}) => ({x,y,width,height})),
    ...(basis.style_direction ? { style_direction: basis.style_direction } : {}),
    colors: basis.system.colors, font_hash: await fontHash(options),
    decoder_versions: loadImageDecoder(options.node_modules).versions };
  return { ...(await buildFinalRenderJob(ctx.plan, { ...input, run_id: ctx.runId,
    fixture: options.fixture === true }, reference)), images };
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
    const { job, job_hash: jobHash, images } = await currentJob(ctx, input, options);
    await executionScope(ctx, job, options);
    const p = imagePaths(jobHash), existing = await optionalJson(root, p.folder + '/job.json');
    assert(!existing || hash(existing) === jobHash, 'final-job-changed');
    const html = '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>最高画质执行前确认</title><style>body{max-width:1100px;margin:auto;padding:4vw;background:#f6f1e8;color:#24323c;font:17px/1.7 Georgia,"Songti SC",serif}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#fffaf2;padding:18px}</style>' +
      '<h1>最高画质执行前确认</h1><p>仅此页面、此目标地址和一次请求。原生输出与标准 3840x2160 衍生图分别保存；计划本身不会发送 Provider 请求。</p>' +
      '<pre>' + esc(JSON.stringify(job, null, 2)) + '</pre><h2>job_hash</h2><pre>' + jobHash + '</pre></html>';
    await saveReferenceImages(root, images);
    await writeJson(root, p.folder + '/job.json', job);
    await writeText(root, p.folder + '/execution-review.html', html);
    return { status: 'final_render_ready', job_hash: jobHash, page_id: job.page_id,
      review: path.join(root, p.folder, 'execution-review.html'), provider_requests: 0, requires_authorization: true };
  });
}

function receiptFor(job, jobHash, decision, normalized, diagnostic, recovery = false) {
  return { schema_version: 3, pipeline_contract: FULL_PAGE_CONTRACT, job_hash: jobHash,
    page_id: job.page_id, scope: job.scope, authorization_hash: hash(decision), request_hash: job.request_hash,
    response_hash: diagnostic?.response_hash ?? null, response_diagnostic_hash: diagnostic ? hash(diagnostic) : null,
    ...normalized.fields, provider_executed: recovery ? false : !job.fixture,
    provider_requests: recovery ? 0 : 1, execution_mode: recovery ? 'local-recovery' : 'provider-response',
    ...(recovery ? { recovery_source_job_hash: job.recovery_source_job_hash, original_sha256: job.original_sha256,
      response_evidence: diagnostic ? 'original-http-diagnostic' : 'unavailable-in-original-failure' } : {}),
    fixture: job.fixture, actual_cost: null, billing_limit_enforced: false, final_image_locked: false,
    artifact_role: 'model-full-page' };
}

async function readDiagnostic(root, job, jobHash, authorization, original, required = false) {
  const diagnostic = await optionalJson(root, imagePaths(jobHash).folder + '/response-diagnostic.json');
  assert(diagnostic || !required, 'final-response-diagnostic-required');
  if (diagnostic) {
    assert(diagnostic.schema_version === 1 && diagnostic.job_hash === jobHash &&
      diagnostic.authorization_hash === hash(authorization) && diagnostic.original_sha256 === bytesHash(original) &&
      diagnostic.endpoint === job.endpoint && diagnostic.request_hash === job.request_hash &&
      hash(diagnostic.requested_dimensions) === hash(job.native_dimensions) && sha(diagnostic.response_hash) &&
      Number.isInteger(diagnostic.http_status) && diagnostic.http_status >= 200 && diagnostic.http_status < 300,
      'final-response-diagnostic-changed');
  }
  return diagnostic;
}

function authorizeRecovery(job, jobHash, decision) {
  rejectCredentials(decision);
  assert(validDecision(decision, 'final-render-recovery') && decision.job_hash === jobHash &&
    decision.recovery_source_job_hash === job.recovery_source_job_hash && decision.original_sha256 === job.original_sha256 &&
    decision.max_requests === 0 && decision.max_cost === 0, 'exact-final-recovery-authorization-required');
}

async function recoveryJob(ctx, input, options) {
  assert(record(input) && Object.keys(input).every(k => ['source_job_hash', 'original_sha256'].includes(k)) &&
    sha(input.source_job_hash) && sha(input.original_sha256), 'invalid-final-recovery-input');
  const p = imagePaths(input.source_job_hash), source = await readJson(ctx.root, p.folder + '/job.json');
  assertFullPage(source);
  assert(hash(source) === input.source_job_hash && !source.recovery_source_job_hash &&
    source.plan_hash === hash(ctx.plan), 'final-recovery-source-job-changed');
  const state = await readJson(ctx.root, p.state), authorization = await readJson(ctx.root, p.folder + '/authorization.json');
  authorize(source, input.source_job_hash, authorization);
  assert(state.job_hash === input.source_job_hash && state.authorization_hash === hash(authorization) &&
    state.status === 'requires-review' && state.error === 'final-provider-dimension-mismatch', 'final-recovery-source-state-not-supported');
  const original = await readBytes(ctx.root, p.original);
  assert(bytesHash(original) === input.original_sha256, 'final-recovery-original-changed');
  const diagnostic = await readDiagnostic(ctx.root, source, input.source_job_hash, authorization, original);
  if (state.response_diagnostic_hash !== undefined) assert(state.response_diagnostic_hash === (diagnostic ? hash(diagnostic) : null), 'final-response-diagnostic-changed');
  const current = await currentJob(ctx, source.input, { ...options, fixture: source.fixture });
  const withoutCode = value => { const { source_hashes, ...rest } = value; return rest; };
  assert(hash(withoutCode(source)) === hash(withoutCode(current.job)), 'final-recovery-current-inputs-changed');
  await verifyReferenceImages(ctx.root, source.reference_images);
  const job = { ...current.job, execution_mode: 'local-recovery', provider_requests: 0,
    recovery_source_job_hash: input.source_job_hash, original_sha256: input.original_sha256,
    recovery_source_state_hash: hash(state), recovery_source_authorization_hash: hash(authorization),
    recovery_source_diagnostic_hash: diagnostic ? hash(diagnostic) : null };
  return { job, job_hash: hash(job), original, diagnostic, images: current.images };
}

async function inspectSaved(root, job, jobHash, state, sharp, sourceDiagnostic = undefined) {
  const p = imagePaths(jobHash);
  await verifyReferenceImages(root, job.reference_images);
  const receipt = await readJson(root, p.receipt), original = await readBytes(root, p.original);
  const native = await readBytes(root, p.native), image = await readBytes(root, p.image);
  const normalized = await normalizeFinalImage(original, job.native_dimensions, job.standard_dimensions, sharp);
  const authorization = await readJson(root, p.folder + '/authorization.json');
  const recovery = job.execution_mode === 'local-recovery';
  if (recovery) {
    authorizeRecovery(job, jobHash, authorization);
    assert(bytesHash(original) === job.original_sha256, 'final-recovery-original-changed');
  } else authorize(job, jobHash, authorization);
  const diagnostic = recovery ? sourceDiagnostic : await readDiagnostic(root, job, jobHash, authorization, original, true);
  assert(!recovery || sourceDiagnostic !== undefined, 'final-recovery-source-not-validated');
  assert(state.job_hash === jobHash && state.authorization_hash === hash(authorization), 'final-authorization-changed');
  assert(hash(job) === jobHash && state.status === 'succeeded' && state.receipt_hash === hash(receipt), 'invalid-final-render-state');
  assert(hash(receipt) === hash(receiptFor(job, jobHash, authorization, normalized, diagnostic, recovery)), 'invalid-final-render-receipt');
  assert(native.equals(normalized.native) && image.equals(normalized.image), 'final-image-lineage-invalid');
  return { receipt, image: path.join(root, p.image) };
}

export async function inspectFinalRenderInWriter(ctx, jobHash, options) {
  assert(sha(jobHash), 'invalid-final-job-hash');
  const p = imagePaths(jobHash), job = await readJson(ctx.root, p.folder + '/job.json');
  assertFullPage(job);
  assert(hash(job) === jobHash && job.plan_hash === hash(ctx.plan), 'final-job-changed');
  const recovery = job.execution_mode === 'local-recovery';
  const expected = recovery ? await recoveryJob(ctx, { source_job_hash: job.recovery_source_job_hash, original_sha256: job.original_sha256 }, options) :
    await currentJob(ctx, job.input, { ...options, fixture: job.fixture });
  assert(expected.job_hash === jobHash, 'final-job-inputs-changed');
  const state = await readJson(ctx.root, p.state);
  const saved = await inspectSaved(ctx.root, job, jobHash, state, loadImageDecoder(options.node_modules), recovery ? expected.diagnostic : undefined);
  return { job, job_hash: jobHash, ...saved };
}

export async function executeFinalRender(workspace, runId, planInput, input, decision, options = {}) {
  assert(!input?.source_job_hash && !input?.recovery_source_job_hash && input?.execution_mode !== 'local-recovery', 'final-recovery-requires-local-entrypoint');
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    const ctx = await withLayoutReadPass(() => finalContextInWriter(workspace, runId, planInput, options));
    const { job, job_hash: jobHash, images } = await currentJob(ctx, input, options);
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
    await saveReferenceImages(root, images);
    await writeJson(root, p.folder + '/job.json', job);
    await writeJson(root, p.folder + '/authorization.json', decision);
    await writeJson(root, p.state, { schema_version: 1, status: 'dispatched', job_hash: jobHash,
      authorization_hash: hash(decision), actual_cost: null, automatic_retry: false });
    try {
      const response = await sendGeneration({ endpoint: job.endpoint, payload: job.payload,
        timeout_ms: job.timeout_ms, api_key: apiKey, fixture: job.fixture, reference_images: transportReferences(images) });
      await writeBytes(root, p.original, response.original);
      const diagnostic = { schema_version: 1, job_hash: jobHash, authorization_hash: hash(decision),
        endpoint: job.endpoint, request_hash: job.request_hash, requested_dimensions: job.native_dimensions,
        original_sha256: bytesHash(response.original), response_hash: response.response_hash, http_status: response.http_status };
      await writeJson(root, p.folder + '/response-diagnostic.json', diagnostic);
      const normalized = await normalizeFinalImage(response.original, job.native_dimensions, job.standard_dimensions, sharp);
      const standardPng = normalized.image;
      await writeBytes(root, p.native, normalized.native);
      await writeBytes(root, p.image, standardPng);
      const receipt = receiptFor(job, jobHash, decision, normalized, diagnostic);
      await writeJson(root, p.receipt, receipt);
      const current = await withLayoutReadPass(() => finalContextInWriter(workspace, runId, planInput, options));
      assert((await currentJob(current, input, options)).job_hash === jobHash, 'final-inputs-changed-during-execution');
      await verifyReferenceImages(root, job.reference_images);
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
      const diagnostic = await optionalJson(root, p.folder + '/response-diagnostic.json');
      await writeJson(root, p.state, { schema_version: 1, status: 'requires-review', job_hash: jobHash,
        authorization_hash: hash(decision), error: code, response_diagnostic_hash: diagnostic ? hash(diagnostic) : null, actual_cost: null, automatic_retry: false });
      throw new Error(code);
    }
  });
}

export async function recoverFinalRender(workspace, runId, planInput, input, decision = null, options = {}) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    const ctx = await withLayoutReadPass(() => finalContextInWriter(workspace, runId, planInput, options));
    const source = await recoveryJob(ctx, input, options);
    const { job, job_hash: jobHash, original, diagnostic } = source;
    const p = imagePaths(jobHash), existingJob = await optionalJson(root, p.folder + '/job.json');
    assert(!existingJob || hash(existingJob) === jobHash, 'final-job-changed');
    const normalized = await normalizeFinalImage(original, job.native_dimensions, job.standard_dimensions, loadImageDecoder(options.node_modules));
    if (!decision) {
      await executionScope(ctx, job, options);
      await writeJson(root, p.folder + '/job.json', job);
      const review = '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>本地恢复确认</title><h1>本地最高画质图片恢复</h1>' +
        '<p>只规范化已保存原图，Provider 请求数为 0，费用为 0。原失败记录保留，不代表图片或最终作品批准。</p><pre>' +
        esc(JSON.stringify({ job_hash: jobHash, recovery_source_job_hash: input.source_job_hash,
          original_sha256: input.original_sha256, normalization: normalized.fields, job }, null, 2)) + '</pre></html>';
      await writeText(root, p.folder + '/recovery-review.html', review);
      return { status: 'final_recovery_ready', job_hash: jobHash, recovery_source_job_hash: input.source_job_hash,
        original_sha256: input.original_sha256, provider_requests: 0, requires_authorization: true,
        review: path.join(root, p.folder, 'recovery-review.html'), issues: normalized.fields.issues };
    }
    authorizeRecovery(job, jobHash, decision);
    assert(existingJob, 'final-recovery-plan-required');
    const state = await optionalJson(root, p.state);
    if (state) {
      assert(state.status === 'succeeded', 'final-recovery-attempt-requires-review');
      return { ...(await inspectFinalRenderInWriter(ctx, jobHash, options)), status: 'final_image_saved', reused: true, provider_requests: 0 };
    }
    await executionScope(ctx, job, options);
    await saveReferenceImages(root, source.images);
    await writeJson(root, p.folder + '/authorization.json', decision);
    await writeJson(root, p.state, { schema_version: 1, status: 'recovering', job_hash: jobHash,
      authorization_hash: hash(decision), provider_requests: 0, actual_cost: 0, automatic_retry: false });
    try {
      await writeBytes(root, p.original, original);
      await writeBytes(root, p.native, normalized.native);
      await writeBytes(root, p.image, normalized.image);
      const receipt = receiptFor(job, jobHash, decision, normalized, diagnostic, true);
      await writeJson(root, p.receipt, receipt);
      const current = await withLayoutReadPass(() => finalContextInWriter(workspace, runId, planInput, options));
      assert((await recoveryJob(current, input, options)).job_hash === jobHash, 'final-recovery-inputs-changed-during-execution');
      await executionScope(current, job, options);
      await writeJson(root, p.state, { schema_version: 1, status: 'succeeded', job_hash: jobHash,
        authorization_hash: hash(decision), receipt_hash: hash(receipt), provider_requests: 0, actual_cost: 0, automatic_retry: false });
      await writeJson(root, finalDirectory + '/page-locks/' + job.page_id + '.json', { schema_version: 1,
        page_id: job.page_id, plan_hash: job.plan_hash, job_hash: jobHash, receipt_hash: hash(receipt), image_hash: receipt.image_hash });
      return { status: 'final_image_saved', job_hash: jobHash, receipt, image: path.join(root, p.image),
        provider_requests: 0, final_image_locked: false };
    } catch (error) {
      const code = failureCode(error);
      await writeJson(root, p.state, { schema_version: 1, status: 'requires-review', job_hash: jobHash,
        authorization_hash: hash(decision), error: code, provider_requests: 0, actual_cost: 0, automatic_retry: false });
      throw new Error(code);
    }
  });
}

async function main([mode, workspace, runId, planFile, inputFile, fontFile, flag]) {
  assert(['plan', 'execute', 'recover', 'calibration-approve', 'calibration-validate', 'final-approve', 'validate'].includes(mode) && workspace && runId && planFile, 'invalid-final-render-command');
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
  if (mode === 'recover') {
    assert(inputFile, 'final-recovery-input-required');
    const input = await readJson(path.dirname(path.resolve(inputFile)), path.basename(inputFile));
    return recoverFinalRender(workspace, runId, plan, input.input, input.decision ?? null, options);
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
