import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assert, record, hash, rejectCredentials, readJson, optionalJson, readBytes, readText, writeJson, writeBytes, writeText, runDirectory, withWriter, failureCode } from '../../_shared/scripts/run-files.mjs';
import { validateResearchLocks, validDecision } from '../../ppt-research/scripts/research.mjs';
import { buildRequest } from './ppt-imagegen.mjs';
import { validateLayoutSystem } from './layout-tokens.mjs';
import { typographyPrompt } from '../../_shared/scripts/presentation-typography.mjs';
import { providerEndpoint, sendGeneration, loadImageDecoder, inspectProviderImage, normalizeNearAspect, bytesHash } from './images-provider.mjs';

const ownFile = fileURLToPath(import.meta.url);
const base = 'imagegen/style';
const id = value => typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,79}$/.test(value);
const text = (value, limit = 2000) => typeof value === 'string' && value.trim() && value.length <= limit;
const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const styleChecks = ['meaningful_difference', 'audience_fit', 'readability', 'palette_and_typography', 'composition_and_imagery'];
const questions = [
  { key: 'tone', question: '这套 PPT 更希望给观众什么感受？', options: ['专业克制', '鲜明有冲击力', '亲和易理解', '交给你推荐'] },
  { key: 'density', question: '偏好怎样的信息密度？', options: ['留白多、重点突出', '适中、图文平衡', '信息紧凑', '交给你推荐'] },
  { key: 'imagery', question: '更偏好哪类视觉表达？', options: ['摄影与真实场景', '图解与几何结构', '插画与艺术表达', '交给你推荐'] }
];

async function context(workspace, runId) {
  const upstream = await validateResearchLocks(workspace, runId);
  return { root: await runDirectory(workspace, runId), upstream };
}

async function noDownstream(root) {
  for (const file of ['materials/material-freeze.json', 'narrative/narrative-plan.json',
    'imagegen/layout/layout-workflow-state.json', 'imagegen/final/final-image-lock.json', 'editable-ppt/deck_manifest.json'])
    assert(!(await optionalJson(root, file)), 'style-change-requires-downstream-revision');
}

function validateAnswers(answers) {
  rejectCredentials(answers);
  assert(record(answers) && Object.keys(answers).every(k => questions.some(q => q.key === k)), 'invalid-style-answers');
  for (const value of Object.values(answers)) assert(text(value, 400), 'invalid-style-answer');
}

export async function styleQuestion(workspace, runId, answers = {}) {
  const { root } = await context(workspace, runId);
  validateAnswers(answers);
  const locked = await optionalJson(root, 'style-lock.json');
  if (locked) { await validateStyleLock(workspace, runId); return { status: 'style_locked', next_question: null }; }
  const missing = questions.find(q => !answers[q.key]);
  return { status: missing ? 'style_clarification' : 'style_candidates_required', next_question: missing ?? null,
    answers, remaining_questions: questions.filter(q => !answers[q.key]).length,
    instruction: 'Reuse explicit preferences already provided; recommend defaults when the user delegates. Do not ask answered questions again.' };
}

function direction(value) {
  assert(record(value) && Object.keys(value).sort().join(',') === ['candidate_id', 'name', 'rationale', 'composition', 'imagery', 'density', 'allowed', 'forbidden', 'system'].sort().join(','), 'invalid-style-direction');
  assert(id(value.candidate_id) && text(value.name, 100) && text(value.rationale, 1000) && text(value.composition, 1500) &&
    text(value.imagery, 1500) && ['low', 'medium', 'high'].includes(value.density), 'invalid-style-direction');
  for (const key of ['allowed', 'forbidden']) assert(Array.isArray(value[key]) && value[key].length <= 20 && value[key].every(v => text(v, 200)), 'invalid-style-element-rules');
  validateLayoutSystem(value.system);
}

async function makePlan(workspace, runId, input, fixture) {
  const ctx = await context(workspace, runId);
  rejectCredentials(input);
  assert(record(input) && Object.keys(input).every(k => ['answers', 'user_message_ref', 'sample', 'candidates', 'capability', 'provider', 'max_cost'].includes(k)), 'invalid-style-plan-input');
  validateAnswers(input.answers);
  assert(text(input.user_message_ref) && questions.every(q => input.answers[q.key]), 'style-preferences-required');
  assert(record(input.sample) && Object.keys(input.sample).sort().join(',') === 'body,title' &&
    text(input.sample.title, 200) && text(input.sample.body, 1000), 'shared-style-sample-required');
  assert(Array.isArray(input.candidates) && input.candidates.length >= 4 && input.candidates.length <= 6, 'four-to-six-style-candidates-required');
  input.candidates.forEach(direction);
  for (const key of ['candidate_id', 'composition', 'imagery']) assert(new Set(input.candidates.map(c => c[key])).size === input.candidates.length, 'style-directions-must-differ');
  assert(record(input.provider) && Object.keys(input.provider).every(k => ['base_url', 'timeout_ms'].includes(k)), 'invalid-provider-config');
  const endpoint = providerEndpoint(input.provider.base_url, fixture);
  const timeout = input.provider.timeout_ms ?? 120000;
  assert(Number.isInteger(timeout) && timeout >= 50 && timeout <= 180000, 'invalid-provider-timeout');
  const count = input.candidates.length;
  const candidates = input.candidates.map(c => {
    const prompt = 'Generate ONE 16:9 presentation style exploration slide, low-cost draft, not a final approved page.\n' +
      'Use the same sample content as other candidates; sample text is visual comparison only, not authoritative copy.\n' +
      'Sample: ' + JSON.stringify(input.sample) + '\nPreferences: ' + JSON.stringify(input.answers) +
      '\nLocked candidate direction: ' + JSON.stringify(c) + '\n' + typographyPrompt(c.system) + '\nNo unrequested logos or watermarks. Do not invent data.';
    const planned = buildRequest({ profile: 'style-preview', prompt, count, render_mode: 'full-slide',
      max_cost: input.max_cost, upstream_hashes: { research_lock_hash: ctx.upstream.research_lock_hash,
        requirements_lock_hash: ctx.upstream.requirements_lock_hash } }, input.capability);
    assert(planned.expected_dimensions.width <= 1536 && planned.expected_dimensions.height <= 864, 'style-preview-size-too-large');
    return { direction: c, request_hash: planned.request_hash,
      payload: { model: planned.request.model, size: planned.request.size, quality: 'low', n: 1,
        output_format: 'png', background: 'auto', moderation: 'auto', prompt } };
  });
  const code = {};
  for (const file of ['style-preview.mjs', 'style-lock.mjs', 'layout-tokens.mjs', 'ppt-imagegen.mjs', 'images-provider.mjs'])
    code[file] = bytesHash(await readBytes(path.dirname(ownFile), file));
  return { schema_version: 1, run_id: runId, input, fixture, upstream: ctx.upstream, candidates,
    endpoint, timeout_ms: timeout, max_requests: count, estimated_cost: input.capability.pricing_status==='unknown'?null:input.capability.cost_per_image * count, pricing_status:input.capability.pricing_status==='unknown'?'unknown':'known',
    max_cost: input.max_cost, actual_cost: null, billing_limit_enforced: false, code,
    data_scope: 'shared-sample-and-style-directions-only-no-attachments' };
}

export async function currentStylePlan(workspace, runId, { requireCurrentCode = false } = {}) {
  const root = await runDirectory(workspace, runId);
  const actual = await readJson(root, base + '/plan.json');
  assert(typeof actual.fixture === 'boolean', 'invalid-style-plan-mode');
  // Rebuilding must not recursively validate the style lock via questionnaire.
  const expected = await makePlan(workspace, runId, actual.input, actual.fixture);
  const { code: actualCode, ...actualRequest } = actual, { code: expectedCode, ...expectedRequest } = expected;
  assert(record(actualCode) && hash(Object.keys(actualCode).sort()) === hash(Object.keys(expectedCode).sort()) &&
    Object.values(actualCode).every(value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)), 'invalid-historical-style-code');
  assert(hash(actualRequest) === hash(expectedRequest), 'stale-style-plan');
  // Source fingerprints are historical execution evidence, not an instruction
  // to regenerate approved style images after an unrelated adapter update.
  // A new dispatch still requires the complete currently implemented request.
  if (requireCurrentCode) assert(hash(actualCode) === hash(expectedCode), 'style-execution-code-changed-replan-required');
  return { root, plan: actual, plan_hash: hash(actual) };
}

function page(title, body) {
  return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;; img-src &apos;self&apos;; style-src &apos;unsafe-inline&apos;; base-uri &apos;none&apos;; form-action &apos;none&apos;">' +
    '<title>' + title + '</title><style>:root{color-scheme:light}*{box-sizing:border-box}body{background:#f6f1e8;color:#24323c;margin:0;font:17px/1.7 Georgia,"Songti SC",serif}main{max-width:1400px;margin:auto;padding:32px 24px}h1{font-size:36px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(420px,100%),1fr));gap:28px}article{border-top:3px solid #b95638;padding-top:14px}img{width:100%;height:auto}pre{white-space:pre-wrap;overflow-wrap:anywhere}small{overflow-wrap:anywhere}</style><main><h1>' + title + '</h1>' + body + '</main></html>';
}

export async function planStyles(workspace, runId, input, options = {}) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    await noDownstream(root);
    assert(!(await optionalJson(root, 'style-lock.json')), 'style-already-locked');
    const plan = await makePlan(workspace, runId, input, options.fixture === true);
    const old = await optionalJson(root, base + '/plan.json');
    assert(!old || hash(old) === hash(plan), 'style-plan-already-exists-revision-required');
    const html = page('风格候选执行计划', '<p>同一示例内容，4–6 个不同构图与视觉方向。低画质只用于选风格，不代表最终页面。</p>' +
      '<p>分开执行每个候选，失败不自动重发。预算为声明估算，不是 Provider 强制扣费上限；未上传参考图片。</p><pre>' + esc(JSON.stringify(plan, null, 2)) + '</pre>');
    await writeJson(root, base + '/plan.json', plan);
    await writeText(root, base + '/execution-review.html', html);
    return { status: 'style_plan_ready', plan_hash: hash(plan), max_requests: plan.max_requests,
      estimated_cost: plan.estimated_cost, review: path.join(root, base, 'execution-review.html'), provider_requests: 0 };
  });
}

function authorize(plan, decision) {
  rejectCredentials(decision);
  assert(validDecision(decision, 'style-preview-execution') && decision.plan_hash === hash(plan) &&
    decision.max_requests === plan.max_requests && decision.max_cost === plan.max_cost && decision.data_scope === plan.data_scope,
    'exact-style-execution-authorization-required');
  if(plan.pricing_status==='unknown')assert(decision.acknowledge_unknown_cost===true,'unknown-style-cost-acknowledgement-required');
}

async function decodeStyleImage(original, size, options) {
  const sharp=loadImageDecoder(options.node_modules??process.env.PPT_AGENT_NODE_MODULES);
  const decoded=await inspectProviderImage(original,sharp);
  const [width,height]=size.split('x').map(Number);
  if(decoded.aspect_ratio_16_9){assert(decoded.width===width&&decoded.height===height,'style-preview-dimension-mismatch');return decoded;}
  const normalized=await normalizeNearAspect(decoded,width,height,sharp);
  const {png,...normalization}=normalized;
  return {...decoded,png,width,height,normalized_hash:normalized.normalized_hash,aspect_ratio_16_9:true,normalization};
}

async function readRetryPlan(root, plan) {
  const retry = await optionalJson(root, base + '/retry/plan.json');
  if (!retry) return null;
  assert(retry.schema_version === 1 && retry.plan_hash === hash(plan) &&
    Array.isArray(retry.candidates) && retry.candidates.length > 0 &&
    retry.max_requests === retry.candidates.length && retry.max_cost === plan.max_cost &&
    retry.data_scope === plan.data_scope && record(retry.code) &&
    Object.keys(retry.code).sort().join(',') === Object.keys(plan.code).sort().join(',') &&
    Object.values(retry.code).every(v => /^[a-f0-9]{64}$/.test(v)), 'invalid-style-retry-plan');
  assert(new Set(retry.candidates.map(c => c.candidate_id)).size === retry.candidates.length, 'duplicate-style-retry-candidate');
  for (const entry of retry.candidates) {
    const candidate = plan.candidates.find(c => c.direction.candidate_id === entry.candidate_id);
    assert(candidate && entry.request_hash === candidate.request_hash && entry.payload_hash === hash(candidate.payload), 'stale-style-retry-request');
    const folder = base + '/candidates/' + entry.candidate_id;
    const state = await readJson(root, folder + '/state.json');
    const decision = await readJson(root, folder + '/authorization.json');
    authorize(plan, decision);
    assert(state.status === 'requires-review' && state.error === 'provider-transport-uncertain' &&
      state.plan_hash === hash(plan) && state.authorization_hash === hash(decision) &&
      hash(state) === entry.original_state_hash && hash(decision) === entry.original_authorization_hash,
      'stale-style-retry-origin');
    try { await readBytes(root, folder + '/original-image.bin'); throw new Error('style-retry-original-image-exists'); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  return retry;
}

function authorizeRetry(plan, retry, decision) {
  rejectCredentials(decision);
  assert(validDecision(decision, 'style-preview-retry') && decision.plan_hash === hash(plan) &&
    decision.retry_hash === hash(retry) && hash(decision.candidate_ids) === hash(retry.candidates.map(c => c.candidate_id)) &&
    decision.max_requests === retry.max_requests && decision.max_cost === retry.max_cost &&
    decision.data_scope === retry.data_scope && decision.acknowledge_duplicate_charge === true &&
    (plan.pricing_status !== 'unknown' || decision.acknowledge_unknown_cost === true), 'exact-style-retry-authorization-required');
}

export async function prepareStyleRetry(workspace, runId, candidateIds) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    await noDownstream(root);
    assert(!(await optionalJson(root, 'style-lock.json')), 'style-already-locked');
    assert(!(await optionalJson(root, base + '/retry/plan.json')), 'style-retry-plan-already-exists');
    const { plan } = await currentStylePlan(workspace, runId);
    assert(Array.isArray(candidateIds) && candidateIds.length > 0 && new Set(candidateIds).size === candidateIds.length, 'invalid-style-retry-candidates');
    const code = {};
    for (const file of Object.keys(plan.code)) {
      code[file] = bytesHash(await readBytes(path.dirname(ownFile), file));
      if (file !== 'style-preview.mjs') assert(code[file] === plan.code[file], 'style-retry-transport-code-changed');
    }
    const candidates = [];
    for (const candidateId of candidateIds) {
      const candidate = plan.candidates.find(c => c.direction.candidate_id === candidateId);
      assert(candidate, 'unknown-style-candidate');
      const folder = base + '/candidates/' + candidateId;
      const state = await readJson(root, folder + '/state.json');
      const decision = await readJson(root, folder + '/authorization.json');
      authorize(plan, decision);
      assert(state.status === 'requires-review' && state.error === 'provider-transport-uncertain' &&
        state.plan_hash === hash(plan) && state.authorization_hash === hash(decision), 'style-retry-origin-not-uncertain');
      try { await readBytes(root, folder + '/original-image.bin'); throw new Error('style-retry-original-image-exists'); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
      candidates.push({ candidate_id: candidateId, request_hash: candidate.request_hash, payload_hash: hash(candidate.payload),
        original_state_hash: hash(state), original_authorization_hash: hash(decision) });
    }
    const retry = { schema_version: 1, plan_hash: hash(plan), candidates, code, max_requests: candidates.length,
      max_cost: plan.max_cost, data_scope: plan.data_scope };
    await writeJson(root, base + '/retry/plan.json', retry);
    return { status: 'style_retry_plan_ready', retry_hash: hash(retry), plan_hash: retry.plan_hash,
      candidates: candidateIds, max_requests: retry.max_requests, max_cost: retry.max_cost, provider_requests: 0 };
  });
}

async function inspectStyleRetry(root, plan, candidateId, options = {}) {
  const retry = await readRetryPlan(root, plan);
  if (!retry || !retry.candidates.some(c => c.candidate_id === candidateId)) return null;
  const folder = base + '/retry/attempts/' + candidateId;
  const state = await optionalJson(root, folder + '/state.json');
  if (!state) return null;
  const decision = await readJson(root, base + '/retry/decision.json');
  authorizeRetry(plan, retry, decision);
  assert(state.retry_hash === hash(retry) && state.authorization_hash === hash(decision) &&
    ['dispatched', 'requires-review', 'succeeded'].includes(state.status), 'invalid-style-retry-state');
  if (state.status !== 'succeeded') return { candidate_id: candidateId, status: 'requires-review', automatic_retry: false };
  const receipt = await readJson(root, folder + '/receipt.json');
  assert(record(receipt.decoder_versions) && Object.values(receipt.decoder_versions).length > 0 &&
    Object.values(receipt.decoder_versions).every(v => typeof v === 'string' && v.length > 0 && v.length <= 120), 'style-decoder-provenance-required');
  const size = plan.candidates.find(c => c.direction.candidate_id === candidateId).payload.size;
  const decoded = await decodeStyleImage(await readBytes(root, folder + '/original-image.bin'), size, options);
  const expected = { schema_version: 1, candidate_id: candidateId, plan_hash: hash(plan), retry_hash: hash(retry),
    authorization_hash: hash(decision), original_hash: decoded.original_hash, image_hash: decoded.normalized_hash,
    width: decoded.width, height: decoded.height, decoder_versions: receipt.decoder_versions, fixture: plan.fixture,
    provider_executed: !plan.fixture, ...(decoded.normalization ? {normalization:decoded.normalization} : {}),
    actual_cost: null, billing_limit_enforced: false, quality: 'low', response_hash: receipt.response_hash };
  assert(/^[a-f0-9]{64}$/.test(receipt.response_hash) && hash(receipt) === hash(expected) &&
    state.receipt_hash === hash(receipt) && decoded.png.equals(await readBytes(root, folder + '/image.png')), 'style-retry-evidence-changed');
  return { candidate_id: candidateId, status: 'ready', ...(decoded.normalization ? {normalization:decoded.normalization} : {}),
    receipt_hash: hash(receipt), image_hash: receipt.image_hash, image: folder + '/image.png', receipt, fixture: plan.fixture };
}

export async function executeStyleRetry(workspace, runId, candidateId, decision, options = {}) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    await noDownstream(root);
    assert(!(await optionalJson(root, 'style-lock.json')), 'style-already-locked');
    const { plan } = await currentStylePlan(workspace, runId);
    const retry = await readRetryPlan(root, plan);
    assert(retry && retry.candidates.some(c => c.candidate_id === candidateId), 'unknown-style-retry-candidate');
    authorizeRetry(plan, retry, decision);
    const saved = await optionalJson(root, base + '/retry/decision.json');
    assert(!saved || hash(saved) === hash(decision), 'style-retry-authorization-changed');
    const previous = await inspectStyleRetry(root, plan, candidateId, options);
    if (previous?.status === 'ready') return { ...previous, reused: true, provider_requests: 0 };
    assert(!previous, 'style-retry-already-dispatched-no-auto-retry');
    for (const [file, digest] of Object.entries(retry.code))
      assert(bytesHash(await readBytes(path.dirname(ownFile), file)) === digest, 'style-retry-code-changed');
    loadImageDecoder(options.node_modules ?? process.env.PPT_AGENT_NODE_MODULES);
    const key = plan.fixture ? null : (options.env ?? process.env).PPT_AGENT_IMAGE_API_KEY;
    assert(plan.fixture || (typeof key === 'string' && key.length > 0 && !/[\r\n]/.test(key)), 'provider-credential-required');
    if (!saved) await writeJson(root, base + '/retry/decision.json', decision);
    const candidate = plan.candidates.find(c => c.direction.candidate_id === candidateId);
    const folder = base + '/retry/attempts/' + candidateId, retry_hash = hash(retry), authorization_hash = hash(decision);
    await writeJson(root, folder + '/state.json', {status:'dispatched', retry_hash, authorization_hash});
    try {
      const response = await sendGeneration({endpoint:plan.endpoint, payload:candidate.payload, timeout_ms:plan.timeout_ms,
        api_key:key, fixture:plan.fixture});
      await writeBytes(root, folder + '/original-image.bin', response.original);
      const decoded = await decodeStyleImage(response.original, candidate.payload.size, options);
      await writeBytes(root, folder + '/image.png', decoded.png);
      assert((await currentStylePlan(workspace, runId)).plan_hash === hash(plan) &&
        hash(await readRetryPlan(root, plan)) === retry_hash, 'style-retry-inputs-changed');
      for (const [file, digest] of Object.entries(retry.code))
        assert(bytesHash(await readBytes(path.dirname(ownFile), file)) === digest, 'style-retry-code-changed');
      const receipt = {schema_version:1, candidate_id:candidateId, plan_hash:hash(plan), retry_hash, authorization_hash,
        original_hash:decoded.original_hash, image_hash:decoded.normalized_hash, width:decoded.width, height:decoded.height,
        decoder_versions:decoded.decoder_versions, fixture:plan.fixture, provider_executed:!plan.fixture,
        ...(decoded.normalization ? {normalization:decoded.normalization} : {}), actual_cost:null,
        billing_limit_enforced:false, quality:'low', response_hash:response.response_hash};
      await writeJson(root, folder + '/receipt.json', receipt);
      await writeJson(root, folder + '/state.json', {status:'succeeded', retry_hash, authorization_hash, receipt_hash:hash(receipt)});
      return {status:'style_retry_candidate_saved', candidate_id:candidateId, provider_requests:1, image:path.join(root,folder,'image.png')};
    } catch (error) {
      await writeJson(root, folder + '/state.json', {status:'requires-review', retry_hash, authorization_hash,
        error:failureCode(error), automatic_retry:false});
      throw new Error(failureCode(error));
    }
  });
}

export async function inspectStyleCandidate(root, plan, candidateId, options = {}) {
  assert(plan.candidates.some(c => c.direction.candidate_id === candidateId), 'unknown-style-candidate');
  const folder = base + '/candidates/' + candidateId;
  const state = await optionalJson(root, folder + '/state.json');
  if (!state) return { candidate_id: candidateId, status: 'pending' };
  const decision = await readJson(root, folder + '/authorization.json');
  authorize(plan, decision);
  assert(state.plan_hash === hash(plan) && state.authorization_hash === hash(decision) &&
    ['dispatched', 'requires-review', 'succeeded'].includes(state.status), 'invalid-style-candidate-state');
  if (state.status !== 'succeeded') return await inspectStyleRetry(root, plan, candidateId, options) ??
    { candidate_id: candidateId, status: 'requires-review', automatic_retry: false };
  const receipt = await readJson(root, folder + '/receipt.json');
  assert(record(receipt.decoder_versions) && Object.keys(receipt.decoder_versions).length > 0 &&
    Object.values(receipt.decoder_versions).every(v => typeof v === 'string' && v.length > 0 && v.length <= 120),
    'style-decoder-provenance-required');
  const size = plan.candidates.find(c => c.direction.candidate_id === candidateId).payload.size;
  const decoded = await decodeStyleImage(await readBytes(root, folder + '/original-image.bin'),size,options);
  const expected = { schema_version: 1, candidate_id: candidateId, plan_hash: hash(plan), authorization_hash: hash(decision),
    original_hash: decoded.original_hash, image_hash: decoded.normalized_hash, width: decoded.width, height: decoded.height,
    // Tool versions describe the original decoding. Revalidation proves the
    // retained original, derived bytes and immutable receipt, not version equality.
    decoder_versions: receipt.decoder_versions, fixture: plan.fixture, provider_executed: !plan.fixture,
    ...(decoded.normalization?{normalization:decoded.normalization}:{}),actual_cost: null, billing_limit_enforced: false, quality: 'low', response_hash: receipt.response_hash };
  assert(decoded.aspect_ratio_16_9 && size === decoded.width + 'x' + decoded.height, 'style-preview-dimension-mismatch');
  assert(/^[a-f0-9]{64}$/.test(receipt.response_hash) && hash(receipt) === hash(expected) && state.receipt_hash === hash(receipt) &&
    decoded.png.equals(await readBytes(root, folder + '/image.png')), 'style-candidate-evidence-changed');
  return { candidate_id: candidateId, status: 'ready', ...(decoded.normalization?{normalization:decoded.normalization}:{}),receipt_hash: hash(receipt), image_hash: receipt.image_hash,
    image: folder + '/image.png', receipt, fixture: plan.fixture };
}

export async function executeStyleCandidate(workspace, runId, candidateId, decision, options = {}) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    await noDownstream(root);
    assert(!(await optionalJson(root, 'style-lock.json')), 'style-already-locked');
    const { plan, plan_hash } = await currentStylePlan(workspace, runId, { requireCurrentCode: true });
    authorize(plan, decision);
    const candidate = plan.candidates.find(c => c.direction.candidate_id === candidateId);
    assert(candidate, 'unknown-style-candidate');
    const previous = await inspectStyleCandidate(root, plan, candidateId, options);
    if (previous.status === 'ready') return { ...previous, reused: true, provider_requests: 0 };
    assert(previous.status === 'pending', 'style-attempt-already-dispatched-no-auto-retry');
    const key = plan.fixture ? null : (options.env ?? process.env).PPT_AGENT_IMAGE_API_KEY;
    assert(plan.fixture || (typeof key === 'string' && key.length > 0 && !/[\r\n]/.test(key)), 'provider-credential-required');
    const folder = base + '/candidates/' + candidateId, authorization_hash = hash(decision);
    await writeJson(root, folder + '/authorization.json', decision);
    await writeJson(root, folder + '/state.json', { status: 'dispatched', plan_hash, authorization_hash });
    try {
      const response = await sendGeneration({ endpoint: plan.endpoint, payload: candidate.payload, timeout_ms: plan.timeout_ms,
        api_key: key, fixture: plan.fixture });
      await writeBytes(root, folder + '/original-image.bin', response.original);
      const decoded = await decodeStyleImage(response.original,candidate.payload.size,options);
      await writeBytes(root, folder + '/image.png', decoded.png);
      assert(decoded.aspect_ratio_16_9 && candidate.payload.size === decoded.width + 'x' + decoded.height, 'style-preview-dimension-mismatch');
      assert((await currentStylePlan(workspace, runId, { requireCurrentCode: true })).plan_hash === plan_hash, 'style-inputs-changed-during-execution');
      const receipt = { schema_version: 1, candidate_id: candidateId, plan_hash, authorization_hash,
        original_hash: decoded.original_hash, image_hash: decoded.normalized_hash, width: decoded.width, height: decoded.height,
        decoder_versions: decoded.decoder_versions, fixture: plan.fixture, provider_executed: !plan.fixture,
        ...(decoded.normalization?{normalization:decoded.normalization}:{}),actual_cost: null, billing_limit_enforced: false, quality: 'low', response_hash: response.response_hash };
      await writeJson(root, folder + '/receipt.json', receipt);
      await writeJson(root, folder + '/state.json', { status: 'succeeded', plan_hash, authorization_hash, receipt_hash: hash(receipt) });
      return { status: 'style_candidate_saved', candidate_id: candidateId, provider_requests: 1, image: path.join(root, folder, 'image.png') };
    } catch (error) {
      await writeJson(root, folder + '/state.json', { status: 'requires-review', plan_hash, authorization_hash, error: failureCode(error), automatic_retry: false });
      throw new Error(failureCode(error));
    }
  });
}

export async function styleSnapshot(workspace, runId, options = {}) {
  const { root, plan, plan_hash } = await currentStylePlan(workspace, runId);
  const candidates = [];
  for (const c of plan.candidates) candidates.push({ direction: c.direction, ...await inspectStyleCandidate(root, plan, c.direction.candidate_id, options) });
  const snapshot = { schema_version: 1, run_id: runId, plan_hash, candidates };
  return { root, plan, snapshot, snapshot_hash: hash(snapshot) };
}

export function styleReviewHtml(data) {
  return page('选择 PPT 风格', '<p>低画质模型样图，仅用于比较风格；不是最终内容或精确文字排版。此页面只读，不会自动批准。</p>' +
      (data.plan.fixture ? '<p>模拟测试图片不可批准。</p>' : '') + '<div class="grid">' + data.snapshot.candidates.map(c =>
        '<article><h2>' + esc(c.direction.name) + '</h2><p>' + esc(c.direction.rationale) + '</p>' +
        (c.status === 'ready' ? '<img src="../../' + esc(c.image.slice((base + '/').length)) + '" alt="' + esc(c.direction.name) + '">' : '<p>状态：' + c.status + '</p>') +
        '<pre>' + esc(JSON.stringify(c.direction, null, 2)) + '</pre><small>' + esc(c.candidate_id) + '</small></article>').join('') +
      '</div><p>版本：' + data.snapshot_hash + '</p>');
}

export async function reviewStyles(workspace, runId, options = {}) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    const data = await styleSnapshot(workspace, runId, options);
    const html = styleReviewHtml(data);
    const folder = base + '/reviews/' + data.snapshot_hash;
    const prior = await optionalJson(root, folder + '/snapshot.json');
    if (prior) {
      assert(hash(prior) === data.snapshot_hash && await readText(root, folder + '/index.html') === html, 'style-review-evidence-changed');
    } else {
      await writeJson(root, folder + '/snapshot.json', data.snapshot);
      await writeText(root, folder + '/index.html', html);
    }
    return { status: 'style_review', snapshot_hash: data.snapshot_hash, review: path.join(root, folder, 'index.html'),
      ready_count: data.snapshot.candidates.filter(c => c.status === 'ready').length, required_checks: styleChecks };
  });
}

// Kept outside the planning module to avoid material/layout validation cycles.
export async function validateStyleLock(...args) { return (await import('./style-lock.mjs')).validateStyleLock(...args); }

if (process.argv[1] && path.resolve(process.argv[1]) === ownFile) {
  const args = process.argv.slice(2), fixture = args.includes('--fixture');
  const [mode, workspace, runId, inputFile, candidateId] = args.filter(arg => arg !== '--fixture');
  Promise.resolve().then(async () => {
    const input = inputFile ? await readJson(path.dirname(path.resolve(inputFile)), path.basename(inputFile)) : {};
    const options = { node_modules: process.env.PPT_AGENT_NODE_MODULES, fixture };
    if (mode === 'question') return styleQuestion(workspace, runId, input);
    if (mode === 'plan') return planStyles(workspace, runId, input, options);
    if (mode === 'execute') return executeStyleCandidate(workspace, runId, candidateId, input, options);
    if (mode === 'retry-plan') return prepareStyleRetry(workspace, runId, input.candidate_ids);
    if (mode === 'retry-execute') return executeStyleRetry(workspace, runId, candidateId, input, options);
    if (mode === 'review') return reviewStyles(workspace, runId, options);
    if (mode === 'validate') return validateStyleLock(workspace, runId, options);
    if (mode === 'approve') return (await import('./style-lock.mjs')).approveStyle(workspace, runId, input, options);
    throw new Error('invalid-style-command');
  }).then(value => process.stdout.write(JSON.stringify(value) + '\n')).catch(error => {
    process.stderr.write(JSON.stringify({ error: failureCode(error) }) + '\n'); process.exitCode = 1;
  });
}
