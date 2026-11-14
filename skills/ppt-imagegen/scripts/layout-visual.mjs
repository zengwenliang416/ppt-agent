import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assert, record, hash, rejectCredentials, readJson, optionalJson, readBytes, writeJson, writeBytes, writeText, withWriter, runDirectory, failureCode } from '../../_shared/scripts/run-files.mjs';
import { validDecision } from '../../ppt-research/scripts/research.mjs';
import { validateLayoutPreparation } from './layout-preview.mjs';
import { validateFullDeckPlanInWriter } from './layout-full-plan.mjs';
import { withLayoutReadPass } from './layout-read-pass.mjs';
import { buildRequest } from './ppt-imagegen.mjs';
import { FULL_PAGE_CONTRACT, FULL_PAGE_DATA_SCOPE, assertFullPage, fullPagePrompt, multipartText, fullPageContent, contentLayoutReference, saveReferenceImages, verifyReferenceImages, transportReferences } from '../../_shared/scripts/full-page-contract.mjs';
import { assertSceneMaterialCoverage } from '../../_shared/scripts/page-data-scene.mjs';
import { providerEndpoint, loadImageDecoder, sendGeneration, inspectProviderImage, normalizeNearAspect, nearAspectPolicy, aspectRelativeError, bytesHash } from './images-provider.mjs';

import { retainedReferenceJob } from '../../_shared/scripts/material-reference-grants.mjs';

const base = 'imagegen/layout/visual-jobs';
const selfFile = fileURLToPath(import.meta.url);
const adapterFile = fileURLToPath(new URL('./images-provider.mjs', import.meta.url));
const plannerFile = fileURLToPath(new URL('./ppt-imagegen.mjs', import.meta.url));
const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export async function visualPreparationInWriter(workspace, runId, input, options) {
  if (Object.hasOwn(input, 'deck_plan_hash')) return validateFullDeckPlanInWriter(workspace, runId, input.deck_plan_hash, options);
  const preparation = await validateLayoutPreparation(workspace, runId, options);
  const root = await runDirectory(workspace, runId);
  const manifest = await readJson(root, 'imagegen/layout/preparation/' + preparation.plan_hash + '/manifest.json');
  return { root, plan_hash: preparation.plan_hash, manifest, page_ids: preparation.calibration_page_ids };
}

async function buildJob(workspace, runId, input, options, readOnly = false) {
  rejectCredentials(input);
  assert(record(input) && Object.keys(input).every(k => ['page_id', 'attempt_id', 'visual_direction', 'max_cost', 'capability', 'provider', 'deck_plan_hash', 'recovery_source_job_hash'].includes(k)), 'invalid-layout-visual-input');
  assert(typeof input.visual_direction === 'string' && input.visual_direction.trim().length > 0 && input.visual_direction.length <= 4000, 'visual-direction-required');
  assert(typeof input.attempt_id === 'string' && /^[a-z0-9][a-z0-9-]{0,79}$/.test(input.attempt_id), 'explicit-attempt-id-required');
  assert(record(input.provider) && Object.keys(input.provider).every(k => ['base_url', 'timeout_ms'].includes(k)), 'invalid-provider-config');
  const timeout = input.provider.timeout_ms ?? 120000;
  assert(Number.isInteger(timeout) && timeout >= 50 && timeout <= 180000, 'invalid-provider-timeout');
  const fixture = options.fixture === true;
  const endpoint = providerEndpoint(input.provider.base_url, fixture, 'edits');
  const fullDeck = Object.hasOwn(input, 'deck_plan_hash');
  const recovery = Object.hasOwn(input, 'recovery_source_job_hash');
  if (recovery) assert(typeof input.recovery_source_job_hash === 'string' && /^[a-f0-9]{64}$/.test(input.recovery_source_job_hash), 'invalid-recovery-source-job');
  const preparation = await visualPreparationInWriter(workspace, runId, input, options);
  const root = await runDirectory(workspace, runId);
  if (!readOnly) assert(!(await optionalJson(root, 'imagegen/layout/layout-lock.json')) &&
    (fullDeck || !(await optionalJson(root, 'imagegen/layout/smoke/layout-smoke-approval.json'))), 'calibration-execution-scope-closed');
  assert(preparation.page_ids.includes(input.page_id), fullDeck ? 'remaining-deck-page-required' : 'calibration-page-required');
  const manifest = preparation.manifest;
  const page = manifest.pages.find(p => p.page_id === input.page_id);
  assert(page?.status === 'placeholder', 'page-preparation-required');
  const recipe = await readJson(root, page.files.recipe);
  assert(recipe.visual_plan, 'page-visual-plan-required-before-layout');
  assert(input.visual_direction===recipe.visual_plan.visual_direction,'approved-page-direction-mismatch');
  assert(!page.issues.some(issue => issue.startsWith('text-overflow:')), 'repair-content-overflow-before-provider');
  assertSceneMaterialCoverage(recipe);
  assertFullPage(manifest.plan);
  const images = [await contentLayoutReference(root, page, recipe, manifest.plan.system, loadImageDecoder(options.node_modules), {
    attempt_id: input.attempt_id, deck_plan_hash: input.deck_plan_hash,
    endpoint, model: input.capability.model, quality: 'low', size: input.capability.native_size,
  })];
  const prompt = multipartText(fullPagePrompt(recipe, manifest.plan.system, manifest.plan.style_direction));
  const planned = buildRequest({ profile: 'layout-preview', prompt, render_mode: 'full-slide', exact_content: true, reference_hashes: images.map(x => x.descriptor.sha256),
    count: 1, max_cost: input.max_cost, upstream_hashes: { ...manifest.plan.upstream, preparation_hash: preparation.plan_hash,
      page_spec_hash: recipe.page_spec_hash, recipe_hash: page.hashes.recipe } }, input.capability);
  // Full content and the exact reference PNG are both sent through Images edits.
  const payload = { model: planned.request.model, quality: planned.request.quality, size: planned.request.size,
    n: 1, background: 'auto', output_format: 'png', moderation: 'auto', prompt };
  const sourceHashes = {};
  for (const file of [selfFile, adapterFile, plannerFile, fileURLToPath(new URL('../../_shared/scripts/full-page-contract.mjs', import.meta.url))]) sourceHashes[path.basename(file)] = bytesHash(await readBytes(path.dirname(file), path.basename(file)));
  {const file=fileURLToPath(new URL('../../_shared/scripts/page-visual-plan.mjs',import.meta.url));sourceHashes['page-visual-plan.mjs']=bytesHash(await readBytes(path.dirname(file),path.basename(file)));}
  if (images.some(image => image.descriptor.permission_grant_hashes?.length)) {
    const file = fileURLToPath(new URL('../../_shared/scripts/material-reference-grants.mjs', import.meta.url));
    sourceHashes['material-reference-grants.mjs'] = bytesHash(await readBytes(path.dirname(file), path.basename(file)));
  }
  const job = { schema_version: 2, pipeline_contract: FULL_PAGE_CONTRACT, run_id: runId, page_id: input.page_id, attempt_id: input.attempt_id,
    fixture, endpoint, timeout_ms: timeout, preparation_hash: preparation.plan_hash,
    ...(fullDeck ? { deck_plan_hash: input.deck_plan_hash, calibration_lock_hash: manifest.plan.calibration_lock_hash } : {}), request: planned.request,
    request_hash: planned.request_hash, capability: input.capability, payload, estimated_cost: planned.estimated_cost, source_hashes: sourceHashes,
    data_scope: FULL_PAGE_DATA_SCOPE, reference_images: images.map(x => x.descriptor), content_manifest: fullPageContent(recipe), content_manifest_hash: hash(fullPageContent(recipe)), actual_cost: null, billing_limit_enforced: false, layout_approved: false,
    ...(recovery ? { execution_mode: 'offline-normalization', recovery_source_job_hash: input.recovery_source_job_hash,
      aspect_policy: nearAspectPolicy } : {}) };
  const retained = await retainedReferenceJob(root, job, readOnly);
  return { root, job: retained ?? job, job_hash: hash(retained ?? job), images };
}

export async function planLayoutVisual(workspace, runId, input, options) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    const result = await buildJob(workspace, runId, input, options);
    const html = '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>整页含文字图执行前确认</title><style>body{background:#f6f1e8;color:#24323c;padding:4vw;font:17px/1.7 Georgia,"Songti SC",serif}main{max-width:1000px;margin:auto}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#fffaf2;padding:18px}</style>' +
      '<main><h1>整页含文字图执行前确认</h1><p>仅此页面、此目标地址、一次请求。' +
      (result.job.request.pricing_status === 'unknown' ? 'Provider 价格未知，执行审批必须明确接受单次未知费用；' :
        '费用为声明估算，不是账单证明；本地预算阈值无法强制限制上游实际扣费；') +
      '传输或结果不明时不自动重发。</p><p>' +
      (result.job.fixture ? '本地模拟模式，不使用真实凭据，不构成 Provider 可用性证明。' : '此操作将向指定 Provider 发送下列完整文案、布局及参考图片，可能产生费用；计划本身没有执行请求。') +
      '</p><pre>' + esc(JSON.stringify(result.job, null, 2)) + '</pre><h2>授权绑定指纹</h2><pre>' + result.job_hash + '</pre></main></html>';
    const folder = base + '/' + result.job_hash;
    const saved = await optionalJson(root, folder + '/job.json');
    assert(!saved || hash(saved) === result.job_hash, 'visual-job-changed');
    await saveReferenceImages(root, result.images);
    await writeJson(root, folder + '/job.json', result.job);
    await writeText(root, folder + '/execution-review.html', html);
    return { job: result.job, job_hash: result.job_hash, review: path.join(root, folder, 'execution-review.html'), requires_authorization: true };
  });
}

function authorize(job, jobHash, decision) {
  rejectCredentials(decision);
  if (job.execution_mode === 'offline-normalization') {
    assert(validDecision(decision, 'layout-visual-normalization') && decision.job_hash === jobHash &&
      decision.max_requests === 0 && decision.source_job_hash === job.recovery_source_job_hash &&
      decision.policy_id === nearAspectPolicy.policy_id, 'exact-visual-normalization-authorization-required');
    return;
  }
  const unknownPricing = job.request.pricing_status === 'unknown';
  assert(validDecision(decision, 'layout-visual-execution') && decision.job_hash === jobHash && decision.max_requests === 1 &&
    decision.max_cost === job.request.max_cost && decision.data_scope === job.data_scope &&
    (!unknownPricing || decision.acknowledge_unknown_cost === true), 'exact-visual-execution-authorization-required');
}

async function readQuarantinedSource(root, sourceJobHash, sharp) {
  const folder = base + '/' + sourceJobHash;
  const job = await readJson(root, folder + '/job.json');
  const state = await readJson(root, folder + '/state.json');
  const diagnostic = await readJson(root, folder + '/response-diagnostic.json');
  const original = await readBytes(root, folder + '/original-image.bin');
  const [requestedWidth, requestedHeight] = job.request.size.split('x').map(Number);
  assert(hash(job) === sourceJobHash && state.status === 'requires-review' &&
    state.error === 'provider-image-not-16x9' && state.response_diagnostic_hash === hash(diagnostic) &&
    state.original_hash === bytesHash(original) && diagnostic.job_hash === sourceJobHash &&
    diagnostic.original_hash === bytesHash(original) && diagnostic.aspect_ratio_16_9 === false &&
    diagnostic.provider_executed === true && diagnostic.http_status === 200 &&
    hash(diagnostic.requested_dimensions) === hash({ width: requestedWidth, height: requestedHeight }),
    'invalid-recovery-source');
  const decoded = await inspectProviderImage(original, sharp);
  assert(!decoded.aspect_ratio_16_9 && aspectRelativeError(decoded.width, decoded.height) <= nearAspectPolicy.max_relative_error,
    'recovery-source-outside-near-aspect-policy');
  return { folder, job, state, diagnostic, original, decoded };
}

async function normalizeVisual(decoded, width, height, sharp) {
  if (!decoded.aspect_ratio_16_9) return normalizeNearAspect(decoded, width, height, sharp);
  return {
    png: decoded.png,
    normalized_hash: decoded.normalized_hash,
    normalized_dimensions: { width: decoded.width, height: decoded.height },
    aspect_relative_error: 0,
    aspect_normalized: false,
    aspect_policy: null
  };
}

async function readSuccessful(root, folder, job, state, sharp) {
  const receipt = await readJson(root, folder + '/receipt.json');
  rejectCredentials(receipt);
  assertFullPage(job);
  assertFullPage(receipt);
  await verifyReferenceImages(root, job.reference_images);
  const authorization = await readJson(root, folder + '/authorization.json');
  authorize(job, hash(job), authorization);
  assert(state.schema_version === 1 && state.job_hash === hash(job) && state.receipt_hash === hash(receipt) &&
    state.authorization_hash === hash(authorization) && receipt.job_hash === hash(job) && receipt.authorization_hash === hash(authorization) &&
    receipt.fixture === job.fixture && receipt.provider_executed === !job.fixture && receipt.layout_approved === false, 'invalid-visual-receipt');
  const original = await readBytes(root, folder + '/original-image.bin');
  const savedVisual = await readBytes(root, folder + '/model-page.png');
  assert(bytesHash(original) === receipt.original_hash && bytesHash(savedVisual) === receipt.normalized_hash, 'visual-image-changed');
  const decoded = await inspectProviderImage(original, sharp);
  const [width, height] = job.request.size.split('x').map(Number);
  const matches = width === decoded.width && height === decoded.height;
  const normalized = await normalizeVisual(decoded, width, height, sharp);
  const issues = ['visual-content-review-required', 'full-page-content-review-required'];
  if (job.fixture) issues.push('synthetic-provider-fixture');
  if (normalized.aspect_normalized) issues.push('provider-near-aspect-normalized');
  else if (!matches) issues.push('provider-dimension-mismatch');
  assert(receipt.request_hash === job.request_hash && receipt.page_id === job.page_id && receipt.decoded === true &&
    receipt.original_format === decoded.format && receipt.orientation === decoded.orientation &&
    hash(receipt.encoded_dimensions) === hash(decoded.encoded_dimensions) &&
    hash(receipt.requested_dimensions) === hash({ width, height }) && receipt.dimensions_match_request === matches &&
    hash(receipt.normalized_dimensions) === hash(normalized.normalized_dimensions) &&
    receipt.normalized_dimensions_match_request === (normalized.normalized_dimensions.width === width && normalized.normalized_dimensions.height === height) &&
    receipt.aspect_ratio_16_9 === decoded.aspect_ratio_16_9 && receipt.aspect_normalized === normalized.aspect_normalized &&
    receipt.aspect_relative_error === normalized.aspect_relative_error &&
    hash(receipt.aspect_policy) === hash(normalized.aspect_policy) &&
    receipt.actual_cost === null && receipt.billing_limit_enforced === false && receipt.native_4k_verified === false && hash(receipt.issues) === hash(issues) &&
    /^[a-f0-9]{64}$/.test(receipt.response_hash) && receipt.http_status === 200, 'invalid-visual-receipt-semantics');
  assert(decoded.width === receipt.decoded_dimensions.width && decoded.height === receipt.decoded_dimensions.height &&
    normalized.normalized_hash === receipt.normalized_hash &&
    normalized.png.equals(savedVisual) &&
    hash(decoded.decoder_versions) === hash(receipt.decoder_versions), 'visual-decoder-or-lineage-changed');
  return receipt;
}

async function readRejectedEvidence(root, folder, job, state, sharp) {
  if (!state.response_diagnostic_hash) return null;
  const diagnostic = await readJson(root, folder + '/response-diagnostic.json');
  rejectCredentials(diagnostic);
  const original = await readBytes(root, folder + '/original-image.bin');
  const preview = await readBytes(root, folder + '/unapproved-preview.png');
  const decoded = await inspectProviderImage(original, sharp);
  const [requestedWidth, requestedHeight] = job.request.size.split('x').map(Number);
  assert(state.error === 'provider-image-not-16x9' && state.response_diagnostic_hash === hash(diagnostic) &&
    state.original_hash === bytesHash(original) && state.unapproved_preview_hash === bytesHash(preview) &&
    diagnostic.schema_version === 1 && diagnostic.job_hash === hash(job) &&
    diagnostic.authorization_hash === state.authorization_hash && diagnostic.request_hash === job.request_hash &&
    diagnostic.response_hash === state.response_hash && diagnostic.http_status === state.http_status &&
    diagnostic.original_hash === decoded.original_hash && diagnostic.normalized_hash === decoded.normalized_hash &&
    diagnostic.original_format === decoded.format && diagnostic.orientation === decoded.orientation &&
    hash(diagnostic.encoded_dimensions) === hash(decoded.encoded_dimensions) &&
    hash(diagnostic.decoded_dimensions) === hash({ width: decoded.width, height: decoded.height }) &&
    hash(diagnostic.requested_dimensions) === hash({ width: requestedWidth, height: requestedHeight }) &&
    diagnostic.aspect_ratio_16_9 === false && decoded.aspect_ratio_16_9 === false &&
    diagnostic.aspect_relative_error === aspectRelativeError(decoded.width, decoded.height) &&
    diagnostic.dimensions_match_request === false && diagnostic.decoded === true &&
    diagnostic.fixture === job.fixture && diagnostic.provider_executed === !job.fixture &&
    diagnostic.actual_cost === null && diagnostic.billing_limit_enforced === false &&
    diagnostic.layout_approved === false && bytesHash(preview) === decoded.normalized_hash &&
    hash(diagnostic.decoder_versions) === hash(decoded.decoder_versions), 'invalid-rejected-visual-evidence');
  return diagnostic;
}

export async function inspectLayoutVisual(workspace, runId, input, options) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, () => withLayoutReadPass(() => inspectLayoutVisualInWriter(workspace, runId, input, options)));
}

// Internal composition/calibration callers must already hold the Run writer.
export async function inspectLayoutVisualInWriter(workspace, runId, input, options) {
    const { root, job, job_hash: jobHash } = await buildJob(workspace, runId, input, options, true);
    const folder = base + '/' + jobHash;
    const saved = await readJson(root, folder + '/job.json');
    assert(hash(saved) === jobHash, 'visual-job-changed');
    const state = await optionalJson(root, folder + '/state.json');
    if (!state) return { status: 'awaiting-execution-authorization', job_hash: jobHash, automatic_retry: false };
    rejectCredentials(state);
    assert(state.schema_version === 1 && state.job_hash === jobHash && ['succeeded', 'dispatched', 'requires-review'].includes(state.status), 'invalid-visual-state');
    const authorization = await readJson(root, folder + '/authorization.json');
    authorize(job, jobHash, authorization);
    assert(state.authorization_hash === hash(authorization), 'invalid-visual-state-authorization');
    if (state.status === 'requires-review') assert(typeof state.error === 'string' && /^[a-z0-9_.:-]+$/i.test(state.error), 'invalid-visual-error-code');
    if (state.status !== 'succeeded') {
      const diagnostic = state.status === 'requires-review' && state.response_diagnostic_hash ?
        await readRejectedEvidence(root, folder, job, state, loadImageDecoder(options.node_modules)) : null;
      return { status: 'requires-review', job_hash: jobHash, automatic_retry: false,
        reason: state.status === 'dispatched' ? 'dispatch-outcome-unknown' : state.error,
        receipt_present: Boolean(await optionalJson(root, folder + '/receipt.json')),
        diagnostic_present: Boolean(diagnostic),
        ...(diagnostic ? { decoded_dimensions: diagnostic.decoded_dimensions,
          requested_dimensions: diagnostic.requested_dimensions,
          original_image: path.join(root, folder, 'original-image.bin'),
          unapproved_preview: path.join(root, folder, 'unapproved-preview.png') } : {}) };
    }
    const receipt = await readSuccessful(root, folder, job, state, loadImageDecoder(options.node_modules));
    return { status: 'model_page_saved', job_hash: jobHash, receipt, image: path.join(root, folder, 'model-page.png'), layout_approved: false };
}

export async function executeLayoutVisual(workspace, runId, input, decision, options) {
  const root = await runDirectory(workspace, runId);
  // First implementation is serialized per Run, including the bounded network call.
  return withWriter(root, async () => {
    const { job, job_hash: jobHash, images } = await withLayoutReadPass(() => buildJob(workspace, runId, input, options));
    assert(job.execution_mode !== 'offline-normalization', 'offline-recovery-use-recover-command');
    authorize(job, jobHash, decision);
    const sharp = loadImageDecoder(options.node_modules), folder = base + '/' + jobHash;
    const existingJob = await optionalJson(root, folder + '/job.json');
    assert(!existingJob || hash(existingJob) === jobHash, 'visual-job-changed');
    const previous = await optionalJson(root, folder + '/state.json');
    if (previous) {
      assert(previous.status === 'succeeded', 'visual-attempt-already-dispatched-no-auto-retry');
      const receipt = await readSuccessful(root, folder, job, previous, sharp);
      return { status: 'model_page_saved', reused: true, job_hash: jobHash, receipt, layout_approved: false };
    }
    const apiKey = job.fixture ? null : (options.env ?? process.env).PPT_AGENT_IMAGE_API_KEY;
    assert(job.fixture || (typeof apiKey === 'string' && apiKey.length > 0 && !/[\r\n]/.test(apiKey)), 'provider-credential-required');
    const authorizationHash = hash(decision);
    await saveReferenceImages(root, images);
    await writeJson(root, folder + '/job.json', job);
    await writeJson(root, folder + '/authorization.json', decision);
    await writeJson(root, folder + '/state.json', { schema_version: 1, job_hash: jobHash, status: 'dispatched', authorization_hash: authorizationHash,
      started_at: new Date().toISOString(), cost_reserved: job.request.max_cost, actual_cost: null });
    let rejectedEvidence = null;
    try {
      const response = await sendGeneration({ endpoint: job.endpoint, payload: job.payload, timeout_ms: job.timeout_ms, api_key: apiKey, fixture: job.fixture, reference_images: transportReferences(images) });
      await writeBytes(root, folder + '/original-image.bin', response.original);
      const decoded = await inspectProviderImage(response.original, sharp);
      const [requestedWidth, requestedHeight] = job.request.size.split('x').map(Number);
      const matches = requestedWidth === decoded.width && requestedHeight === decoded.height;
      const diagnostic = { schema_version: 1, job_hash: jobHash, authorization_hash: authorizationHash,
        request_hash: job.request_hash, response_hash: response.response_hash, http_status: response.http_status,
        original_hash: decoded.original_hash, normalized_hash: decoded.normalized_hash, original_format: decoded.format,
        encoded_dimensions: decoded.encoded_dimensions, orientation: decoded.orientation, decoder_versions: decoded.decoder_versions,
        decoded_dimensions: { width: decoded.width, height: decoded.height }, requested_dimensions: { width: requestedWidth, height: requestedHeight },
        aspect_ratio_16_9: decoded.aspect_ratio_16_9, aspect_relative_error: aspectRelativeError(decoded.width, decoded.height),
        dimensions_match_request: matches, decoded: true,
        fixture: job.fixture, provider_executed: !job.fixture, actual_cost: null, billing_limit_enforced: false, layout_approved: false };
      const relativeError = aspectRelativeError(decoded.width, decoded.height);
      if (!decoded.aspect_ratio_16_9 && relativeError > nearAspectPolicy.max_relative_error) {
        await writeBytes(root, folder + '/unapproved-preview.png', decoded.png);
        await writeJson(root, folder + '/response-diagnostic.json', diagnostic);
        rejectedEvidence = { response_diagnostic_hash: hash(diagnostic), original_hash: decoded.original_hash,
          unapproved_preview_hash: decoded.normalized_hash, response_hash: response.response_hash, http_status: response.http_status };
        throw new Error('provider-image-not-16x9');
      }
      const normalized = await normalizeVisual(decoded, requestedWidth, requestedHeight, sharp);
      const issues = ['visual-content-review-required', 'full-page-content-review-required'];
      if (job.fixture) issues.push('synthetic-provider-fixture');
      if (normalized.aspect_normalized) issues.push('provider-near-aspect-normalized');
      else if (!matches) issues.push('provider-dimension-mismatch');
      const receipt = { schema_version: 2, pipeline_contract: FULL_PAGE_CONTRACT, artifact_role: 'model-full-page', job_hash: jobHash, authorization_hash: authorizationHash, page_id: job.page_id,
        request_hash: job.request_hash, response_hash: response.response_hash, http_status: response.http_status,
        original_hash: decoded.original_hash, normalized_hash: normalized.normalized_hash, original_format: decoded.format,
        encoded_dimensions: decoded.encoded_dimensions, orientation: decoded.orientation, decoder_versions: decoded.decoder_versions,
        decoded_dimensions: { width: decoded.width, height: decoded.height }, requested_dimensions: { width: requestedWidth, height: requestedHeight },
        normalized_dimensions: normalized.normalized_dimensions, dimensions_match_request: matches,
        normalized_dimensions_match_request: normalized.normalized_dimensions.width === requestedWidth &&
          normalized.normalized_dimensions.height === requestedHeight,
        aspect_ratio_16_9: decoded.aspect_ratio_16_9, aspect_normalized: normalized.aspect_normalized,
        aspect_relative_error: normalized.aspect_relative_error, aspect_policy: normalized.aspect_policy,
        decoded: true, fixture: job.fixture, provider_executed: !job.fixture,
        actual_cost: null, billing_limit_enforced: false, native_4k_verified: false, layout_approved: false, issues };
      await writeBytes(root, folder + '/model-page.png', normalized.png);
      await writeJson(root, folder + '/receipt.json', receipt);
      // Reject publication/reuse if externally edited inputs changed while the Provider worked.
      const current = await withLayoutReadPass(() => buildJob(workspace, runId, input, options));
      assert(current.job_hash === jobHash, 'visual-inputs-changed-during-execution');
      await verifyReferenceImages(root, job.reference_images);
      await writeJson(root, folder + '/state.json', { schema_version: 1, status: 'succeeded', job_hash: jobHash,
        authorization_hash: authorizationHash, receipt_hash: hash(receipt), actual_cost: null });
      return { status: 'model_page_saved', job_hash: jobHash, receipt, image: path.join(root, folder, 'model-page.png'), layout_approved: false };
    } catch (error) {
      const code = failureCode(error);
      await writeJson(root, folder + '/state.json', { schema_version: 1, status: 'requires-review', job_hash: jobHash,
        authorization_hash: authorizationHash, error: code, actual_cost: null, automatic_retry: false, ...rejectedEvidence });
      throw new Error(code);
    }
  });
}

export async function recoverLayoutVisual(workspace, runId, input, decision, options) {
  rejectCredentials(input);
  assert(record(input) && typeof input.recovery_source_job_hash === 'string', 'recovery-source-required');
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    const sharp = loadImageDecoder(options.node_modules);
    const source = await readQuarantinedSource(root, input.recovery_source_job_hash, sharp);
    const { job, job_hash: jobHash, images } = await withLayoutReadPass(() => buildJob(workspace, runId, input, options));
    assert(source.job.pipeline_contract === FULL_PAGE_CONTRACT && source.job.run_id === runId && source.job.page_id === job.page_id &&
      source.job.preparation_hash === job.preparation_hash && source.job.request.size === job.request.size &&
      source.job.request.prompt_hash === job.request.prompt_hash, 'recovery-source-mismatch');
    authorize(job, jobHash, decision);
    const folder = base + '/' + jobHash;
    const existing = await optionalJson(root, folder + '/state.json');
    if (existing) {
      assert(existing.status === 'succeeded', 'visual-recovery-already-recorded');
      const receipt = await readSuccessful(root, folder, job, existing, sharp);
      return { status: 'model_page_saved', reused: true, recovered: true, job_hash: jobHash, receipt,
        image: path.join(root, folder, 'model-page.png'), layout_approved: false };
    }
    const [requestedWidth, requestedHeight] = job.request.size.split('x').map(Number);
    const normalized = await normalizeNearAspect(source.decoded, requestedWidth, requestedHeight, sharp);
    const receipt = { schema_version: 2, pipeline_contract: FULL_PAGE_CONTRACT, artifact_role: 'model-full-page', job_hash: jobHash, authorization_hash: hash(decision), page_id: job.page_id,
      request_hash: job.request_hash, response_hash: source.diagnostic.response_hash, http_status: source.diagnostic.http_status,
      original_hash: source.decoded.original_hash, normalized_hash: normalized.normalized_hash,
      original_format: source.decoded.format, encoded_dimensions: source.decoded.encoded_dimensions,
      orientation: source.decoded.orientation, decoder_versions: source.decoded.decoder_versions,
      decoded_dimensions: { width: source.decoded.width, height: source.decoded.height },
      requested_dimensions: { width: requestedWidth, height: requestedHeight },
      normalized_dimensions: normalized.normalized_dimensions, dimensions_match_request: false,
      normalized_dimensions_match_request: true, aspect_ratio_16_9: false, aspect_normalized: true,
      aspect_relative_error: normalized.aspect_relative_error, aspect_policy: normalized.aspect_policy,
      recovery_source_job_hash: input.recovery_source_job_hash, decoded: true, fixture: false, provider_executed: true,
      actual_cost: null, billing_limit_enforced: false, native_4k_verified: false, layout_approved: false,
      issues: ['visual-content-review-required', 'full-page-content-review-required', 'provider-near-aspect-normalized'] };
    await saveReferenceImages(root, images);
    await writeJson(root, folder + '/job.json', job);
    await writeJson(root, folder + '/authorization.json', decision);
    await writeBytes(root, folder + '/original-image.bin', source.original);
    await writeBytes(root, folder + '/model-page.png', normalized.png);
    await writeJson(root, folder + '/receipt.json', receipt);
    await writeJson(root, folder + '/state.json', { schema_version: 1, status: 'succeeded', job_hash: jobHash,
      authorization_hash: hash(decision), receipt_hash: hash(receipt), actual_cost: null,
      recovered_from: input.recovery_source_job_hash });
    return { status: 'model_page_saved', recovered: true, job_hash: jobHash, receipt,
      image: path.join(root, folder, 'model-page.png'), layout_approved: false };
  });
}

async function main([mode, workspace, runId, inputFile, fontFile, flag]) {
  assert(['plan', 'execute', 'inspect', 'recover'].includes(mode) && workspace && runId && inputFile && fontFile &&
    (flag === undefined || flag === '--fixture'), 'invalid-layout-visual-command');
  const input = await readJson(path.dirname(path.resolve(inputFile)), path.basename(inputFile));
  const options = { font_file: path.resolve(fontFile), node_modules: process.env.PPT_AGENT_NODE_MODULES, fixture: flag === '--fixture' };
  if (mode === 'plan') return planLayoutVisual(workspace, runId, input.input, options);
  if (mode === 'inspect') return inspectLayoutVisual(workspace, runId, input.input, options);
  if (mode === 'recover') return recoverLayoutVisual(workspace, runId, input.input, input.decision, options);
  return executeLayoutVisual(workspace, runId, input.input, input.decision, options);
}
if (process.argv[1] && path.resolve(process.argv[1]) === selfFile) {
  main(process.argv.slice(2)).then(x => process.stdout.write(JSON.stringify(x, null, 2) + '\n')).catch(e => {
    process.stderr.write(JSON.stringify({ error: failureCode(e) }) + '\n'); process.exitCode = 1;
  });
}
