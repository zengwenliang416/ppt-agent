import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { hash } from '../skills/_shared/scripts/run-files.mjs';
import { layoutFixture, system } from './fixtures/layout.mjs';
import { prepareLayoutCalibration } from '../skills/ppt-imagegen/scripts/layout-preview.mjs';
import { providerEndpoint, bytesHash, loadImageDecoder, sendGeneration, inspectProviderImage, decodeProviderImage,
  normalizeNearAspect, nearAspectPolicy, aspectRelativeError } from '../skills/ppt-imagegen/scripts/images-provider.mjs';
import { composeLayoutPage } from '../skills/ppt-imagegen/scripts/layout-compose.mjs';
import { planLayoutVisual, executeLayoutVisual, inspectLayoutVisual, recoverLayoutVisual } from '../skills/ppt-imagegen/scripts/layout-visual.mjs';

const options = { node_modules: process.env.PPT_AGENT_NODE_MODULES, font_file: process.env.PPT_AGENT_TEST_FONT, fixture: true,
  env: { PPT_AGENT_IMAGE_API_KEY: 'synthetic-secret-never-transmitted' } };
const integration = { skip: !options.font_file ? 'Explicit raster test font and sharp required' : false };
async function server(t, handle) {
  const calls = [];
  const instance = http.createServer(async (req, res) => {
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    const bytes = Buffer.concat(chunks);
    const multipart = (req.headers['content-type'] ?? '').startsWith('multipart/form-data');
    const data = multipart ? await new Request('http://127.0.0.1', {method:'POST',headers:req.headers,body:bytes}).formData() : null;
    const body = multipart ? Object.fromEntries([...data.entries()].filter(([key]) => key !== 'image[]').map(([key,value]) => [key,key==='n'?Number(value):value])) : JSON.parse(bytes.toString() || '{}');
    const images = multipart ? await Promise.all(data.getAll('image[]').map(async f => ({name:f.name,type:f.type,bytes:Buffer.from(await f.arrayBuffer())}))) : [];
    calls.push({ path: req.url, headers: req.headers, body, images });
    await handle(req, res, calls.length);
  });
  await new Promise(resolve => instance.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { instance.close(resolve); instance.closeAllConnections(); }));
  return { base_url: 'http://127.0.0.1:' + instance.address().port + '/v1', calls };
}
async function image(sharp, width = 1280, height = 720) {
  return sharp({ create: { width, height, channels: 3, background: '#d9e7de' } }).png().toBuffer();
}
async function fixture(t, handle, prepareDesigns = () => {}) {
  const c = await layoutFixture(t, () => {}, async () => {}, prepareDesigns);
  const prepared = await prepareLayoutCalibration(c.workspace, c.runId, system, options);
  const endpoint = await server(t, handle);
  const input = { page_id: prepared.calibration.page_ids[0], attempt_id: 'initial', visual_direction: 'Synthetic quiet background', max_cost: 1,
    capability: { model: 'synthetic-image-model', qualities: ['low', 'high'], highest_quality: 'high', native_size: '1280x720', sizes: ['1280x720'],
      cost_per_image: 1, pricing_ref: 'synthetic-price-not-billing', evidence_ref: 'synthetic-transport-only' }, provider: { base_url: endpoint.base_url, timeout_ms: 2000 } };
  return { ...c, prepared, endpoint, input };
}
const authorization = plan => ({ scope: 'layout-visual-execution', decision: 'approve', approved_by: 'user',
  approved_at: new Date().toISOString(), user_message_ref: 'synthetic:provider-test-only', job_hash: plan.job_hash,
  max_requests: 1, max_cost: plan.job.request.max_cost, data_scope: plan.job.data_scope });
const plan = c => planLayoutVisual(c.workspace, c.runId, c.input, options);
const execute = (c, approval) => executeLayoutVisual(c.workspace, c.runId, c.input, approval, options);

test('provider URL policy allows only HTTPS or explicit credential-free loopback fixtures', () => {
  assert.equal(providerEndpoint('https://example.com/v1/'), 'https://example.com/v1/images/generations');
  for (const url of ['http://example.com/v1', 'https://user:pass@example.com/v1', 'https://example.com/v1?key=secret', 'https://example.com/v1#secret']) assert.throws(() => providerEndpoint(url));
  assert.throws(() => providerEndpoint('https://example.com/v1', true), /loopback/);
  assert.throws(() => providerEndpoint('http://localhost/v1', true), /loopback/);
});

test('transport rejects redirects and URL image responses without making a second request', async t => {
  const endpoint = await server(t, (req, res, n) => {
    if (n === 1) { res.writeHead(302, { Location: '/redirect' }); res.end(); }
    else { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ data: [{ url: 'http://127.0.0.1/private' }] })); }
  });
  const send = () => sendGeneration({ endpoint: providerEndpoint(endpoint.base_url, true), payload: {}, timeout_ms: 1000, fixture: true });
  await assert.rejects(send(), /provider-transport-uncertain/);
  assert.equal(endpoint.calls.length, 1);
  await assert.rejects(send(), /provider-inline-image-required/);
  assert.equal(endpoint.calls.length, 2);
});

test('transport caps responses and never returns raw upstream error strings', async t => {
  const endpoint = await server(t, (req, res, n) => {
    if (n === 1) { res.writeHead(401, { 'Content-Type': 'application/json' }); res.end('{"error":"Bearer secret-value"}'); }
    else { res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': 30 * 1024 * 1024 }); res.end('{}'); }
  });
  const send = () => sendGeneration({ endpoint: providerEndpoint(endpoint.base_url, true), payload: {}, timeout_ms: 1000, fixture: true });
  await assert.rejects(send(), { message: 'provider-http-401' });
  await assert.rejects(send(), { message: 'provider-response-too-large' });
});

test('transport rejects malformed JSON, multiple results and noncanonical Base64', async t => {
  const bodies = ['{', JSON.stringify({ data: [{ b64_json: 'AAAA' }, { b64_json: 'AAAA' }] }),
    JSON.stringify({ data: [{ b64_json: 'invalid%base64==' }] }), JSON.stringify({ data: [{ b64_json: '' }] })];
  const network = t.mock.method(globalThis, 'fetch', async () => new Response(bodies.shift(), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  const send = () => sendGeneration({ endpoint: 'http://127.0.0.1:12345/v1/images/generations', payload: {}, timeout_ms: 1000, fixture: true });
  await assert.rejects(send(), /provider-invalid-json/);
  await assert.rejects(send(), /provider-single-image-required/);
  await assert.rejects(send(), /provider-invalid-base64/);
  await assert.rejects(send(), /provider-invalid-base64/);
  assert.equal(network.mock.callCount(), 4);
});

test('job planning binds prompt, exact destination and limits without dispatching or exposing credentials', integration, async t => {
  const c = await fixture(t, (_req, res) => res.end('{}'));
  const planned = await plan(c);
  assert.equal(c.endpoint.calls.length, 0);
  assert.equal(planned.job.payload.quality, 'low');
  assert.equal(planned.job.payload.n, 1);
  assert(JSON.stringify(planned.job).includes(c.pages[0].copy.body));
  assert.equal(planned.job.pipeline_contract, 'full-page-text-v1');
  assert.equal(planned.job.request.render_mode, 'full-slide');
  assert.equal(planned.job.reference_images.length, 1);
  assert.equal(planned.job.data_scope, 'full-page-content-layout-and-reference-image');
  assert(!JSON.stringify(planned).includes(options.env.PPT_AGENT_IMAGE_API_KEY));
  await assert.rejects(execute(c, { ...authorization(planned), max_requests: 2 }), /exact-visual-execution/);
  await assert.rejects(execute(c, { ...authorization(planned), job_hash: hash('stale') }), /exact-visual-execution/);
  assert.equal(c.endpoint.calls.length, 0);
  const invalid = { ...c.input, page_id: c.prepared.remaining_page_ids[0] };
  await assert.rejects(planLayoutVisual(c.workspace, c.runId, invalid, options), /calibration-page-required/);
});

test('unknown Provider pricing requires an explicit single-request cost acknowledgement', integration, async t => {
  const png = await image(loadImageDecoder(options.node_modules));
  const c = await fixture(t, (_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] }));
  });
  c.input.max_cost = null;
  c.input.capability = { model: 'synthetic-unknown-price', qualities: ['low'], native_size: '1280x720', sizes: ['1280x720'],
    pricing_status: 'unknown', cost_per_image: null, pricing_ref: 'synthetic-price-unavailable', evidence_ref: 'synthetic-transport-only' };
  const planned = await plan(c);
  assert.equal(planned.job.estimated_cost, null);
  assert.equal(planned.job.request.pricing_status, 'unknown');
  await assert.rejects(execute(c, authorization(planned)), /exact-visual-execution/);
  assert.equal(c.endpoint.calls.length, 0);
  const result = await execute(c, { ...authorization(planned), acknowledge_unknown_cost: true });
  assert.equal(result.status, 'model_page_saved');
  assert.equal(c.endpoint.calls.length, 1);
});

test('single authorized generation decodes bytes, preserves original and reuses without resending', integration, async t => {
  const png = await image(loadImageDecoder(options.node_modules));
  const c = await fixture(t, (_req, res) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ data: [{ b64_json: png.toString('base64'), revised_prompt: 'Untrusted and deliberately not retained' }] })); });
  const planned = await plan(c), approval = authorization(planned);
  const result = await execute(c, approval);
  assert.equal(c.endpoint.calls.length, 1);
  assert.equal(c.endpoint.calls[0].headers.authorization, undefined);
  assert.deepEqual(c.endpoint.calls[0].body, planned.job.payload);
  assert.equal(c.endpoint.calls[0].path, '/v1/images/edits');
  assert.equal(c.endpoint.calls[0].images.length, 1);
  assert.equal(c.endpoint.calls[0].images[0].type, 'image/png');
  assert.equal(bytesHash(c.endpoint.calls[0].images[0].bytes), planned.job.reference_images[0].sha256);
  assert.deepEqual(c.endpoint.calls[0].images[0].bytes, await fs.readFile(path.join(c.root, planned.job.reference_images[0].path)));
  assert.equal(result.receipt.decoded, true);
  assert.equal(result.receipt.fixture, true);
  assert.equal(result.receipt.provider_executed, false);
  assert.equal(result.receipt.actual_cost, null);
  assert.equal(result.receipt.layout_approved, false);
  assert.deepEqual(result.receipt.decoded_dimensions, { width: 1280, height: 720 });
  assert.equal((await execute(c, approval)).reused, true);
  assert.equal((await inspectLayoutVisual(c.workspace, c.runId, c.input, options)).status, 'model_page_saved');
  assert.equal(c.endpoint.calls.length, 1);
  const folder = path.dirname(result.image);
  assert.deepEqual(await fs.readFile(path.join(folder, 'original-image.bin')), png);
  const saved = await fs.readFile(path.join(folder, 'receipt.json'), 'utf8');
  assert(!saved.includes('Untrusted') && !saved.includes(options.env.PPT_AGENT_IMAGE_API_KEY));
  await fs.writeFile(result.image, 'tampered');
  await assert.rejects(execute(c, approval), /visual-image-changed/);
  assert.equal(c.endpoint.calls.length, 1);
});

test('timeouts remain outcome-unknown and the same attempt cannot automatically resend', integration, async t => {
  const c = await fixture(t, () => {});
  c.input.provider.timeout_ms = 50;
  const planned = await plan(c), approval = authorization(planned);
  await assert.rejects(execute(c, approval), /provider-transport-uncertain/);
  assert.equal(c.endpoint.calls.length, 1);
  await assert.rejects(execute(c, approval), /visual-attempt-already-dispatched/);
  const state = await inspectLayoutVisual(c.workspace, c.runId, c.input, options);
  assert.equal(state.automatic_retry, false);
  assert.equal(state.status, 'requires-review');
  assert.equal(c.endpoint.calls.length, 1);
});

test('dimension mismatch is measured rather than rewritten as requested resolution', integration, async t => {
  const png = await image(loadImageDecoder(options.node_modules), 640, 360);
  const c = await fixture(t, (_req, res) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] })); });
  const result = await execute(c, authorization(await plan(c)));
  assert.equal(result.receipt.dimensions_match_request, false);
  assert.deepEqual(result.receipt.requested_dimensions, { width: 1280, height: 720 });
  assert.deepEqual(result.receipt.decoded_dimensions, { width: 640, height: 360 });
  assert(result.receipt.issues.includes('provider-dimension-mismatch'));
});

test('decoder rejects malformed rasters, non-raster documents and non-16:9 images', integration, async () => {
  const sharp = loadImageDecoder(options.node_modules);
  await assert.rejects(decodeProviderImage(Buffer.from('<svg/>'), sharp), /unsupported-provider-image-format/);
  await assert.rejects(decodeProviderImage(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), sharp), /provider-image-decode-failed/);
  await assert.rejects(decodeProviderImage(await image(sharp, 500, 500), sharp), /provider-image-not-16x9/);
});

test('near-16:9 normalization is deterministic, bounded and returns the exact requested canvas', integration, async () => {
  const sharp = loadImageDecoder(options.node_modules);
  const decoded = await inspectProviderImage(await image(sharp, 1672, 941), sharp);
  assert.equal(decoded.aspect_ratio_16_9, false);
  assert(aspectRelativeError(decoded.width, decoded.height) < nearAspectPolicy.max_relative_error);
  const first = await normalizeNearAspect(decoded, 1536, 864, sharp);
  const second = await normalizeNearAspect(decoded, 1536, 864, sharp);
  assert.equal(first.aspect_policy.policy_id, 'near-16x9-cover-v1');
  assert.deepEqual(first.normalized_dimensions, { width: 1536, height: 864 });
  assert.equal(first.normalized_hash, second.normalized_hash);
  assert(first.png.equals(second.png));
  await assert.rejects(normalizeNearAspect(await inspectProviderImage(await image(sharp, 1024, 1024), sharp), 1536, 864, sharp),
    /provider-image-not-16x9/);
});

test('near-16:9 Provider output becomes a reviewable exact-size derivative without a retry', integration, async t => {
  const png = await image(loadImageDecoder(options.node_modules), 1672, 941);
  const c = await fixture(t, (_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] }));
  });
  const planned = await plan(c), approval = authorization(planned);
  const result = await execute(c, approval);
  assert.equal(c.endpoint.calls.length, 1);
  assert.equal(result.receipt.aspect_normalized, true);
  assert.equal(result.receipt.aspect_policy.policy_id, 'near-16x9-cover-v1');
  assert(result.receipt.aspect_relative_error <= nearAspectPolicy.max_relative_error);
  assert.deepEqual(result.receipt.decoded_dimensions, { width: 1672, height: 941 });
  assert.deepEqual(result.receipt.normalized_dimensions, { width: 1280, height: 720 });
  assert.equal(result.receipt.dimensions_match_request, false);
  assert.equal(result.receipt.normalized_dimensions_match_request, true);
  assert(result.receipt.issues.includes('provider-near-aspect-normalized'));
  const folder = path.dirname(result.image);
  const output = await loadImageDecoder(options.node_modules)(result.image).metadata();
  assert.deepEqual({ width: output.width, height: output.height }, { width: 1280, height: 720 });
  await assert.rejects(fs.stat(path.join(folder, 'response-diagnostic.json')), { code: 'ENOENT' });
  assert.equal((await inspectLayoutVisual(c.workspace, c.runId, c.input, options)).status, 'model_page_saved');
  assert.equal((await execute(c, approval)).reused, true);
  assert.equal(c.endpoint.calls.length, 1);
});

test('offline recovery adopts quarantined near-aspect evidence without a Provider call', integration, async t => {
  const c = await layoutFixture(t);
  const runOptions = { ...options, fixture: false, env: {} };
  await prepareLayoutCalibration(c.workspace, c.runId, system, runOptions);
  const sourceInput = { page_id: c.pages[0].page_id, attempt_id: 'source-quarantined',
    visual_direction: 'Synthetic quiet background', max_cost: 1,
    capability: { model: 'source-model', qualities: ['low'], native_size: '1536x864', sizes: ['1536x864'],
      cost_per_image: 1, pricing_ref: 'synthetic-source-price', evidence_ref: 'synthetic-source-evidence' },
    provider: { base_url: 'https://example.invalid/v1', timeout_ms: 120000 } };
  const sourcePlan = await planLayoutVisual(c.workspace, c.runId, sourceInput, runOptions);
  const sourceJob = { ...sourcePlan.job, fixture: false, endpoint: 'https://example.invalid/v1/images/edits' };
  const sourceHash = hash(sourceJob);
  const sourceFolder = path.join(c.root, 'imagegen/layout/visual-jobs', sourceHash);
  const sharp = loadImageDecoder(options.node_modules);
  const original = await image(sharp, 1672, 941);
  const decoded = await inspectProviderImage(original, sharp);
  const diagnostic = { schema_version: 1, job_hash: sourceHash, authorization_hash: hash('source-authorization'),
    request_hash: sourceJob.request_hash, response_hash: 'a'.repeat(64), http_status: 200,
    original_hash: decoded.original_hash, normalized_hash: decoded.normalized_hash, original_format: decoded.format,
    encoded_dimensions: decoded.encoded_dimensions, orientation: decoded.orientation, decoder_versions: decoded.decoder_versions,
    decoded_dimensions: { width: decoded.width, height: decoded.height }, requested_dimensions: { width: 1536, height: 864 },
    aspect_ratio_16_9: false, aspect_relative_error: aspectRelativeError(decoded.width, decoded.height),
    dimensions_match_request: false, decoded: true, fixture: false, provider_executed: true,
    actual_cost: null, billing_limit_enforced: false, layout_approved: false };
  await fs.mkdir(sourceFolder, { recursive: true });
  await fs.writeFile(path.join(sourceFolder, 'job.json'), JSON.stringify(sourceJob));
  await fs.writeFile(path.join(sourceFolder, 'original-image.bin'), original);
  await fs.writeFile(path.join(sourceFolder, 'response-diagnostic.json'), JSON.stringify(diagnostic));
  await fs.writeFile(path.join(sourceFolder, 'state.json'), JSON.stringify({ schema_version: 1, status: 'requires-review',
    job_hash: sourceHash, authorization_hash: diagnostic.authorization_hash, error: 'provider-image-not-16x9',
    response_diagnostic_hash: hash(diagnostic), original_hash: decoded.original_hash, automatic_retry: false }));
  const recoveryInput = { ...sourceInput, attempt_id: 'offline-near-aspect-recovery-1', recovery_source_job_hash: sourceHash };
  const planned = await planLayoutVisual(c.workspace, c.runId, recoveryInput, runOptions);
  const decision = { scope: 'layout-visual-normalization', decision: 'approve', approved_by: 'user',
    approved_at: new Date().toISOString(), user_message_ref: 'synthetic:offline-recovery-approval',
    job_hash: planned.job_hash, source_job_hash: sourceHash, policy_id: 'near-16x9-cover-v1', max_requests: 0 };
  const result = await recoverLayoutVisual(c.workspace, c.runId, recoveryInput, decision, runOptions);
  assert.equal(result.recovered, true);
  assert.equal(result.receipt.aspect_normalized, true);
  assert.deepEqual(result.receipt.normalized_dimensions, { width: 1536, height: 864 });
  assert.equal((await inspectLayoutVisual(c.workspace, c.runId, recoveryInput, runOptions)).status, 'model_page_saved');
  assert.equal((await recoverLayoutVisual(c.workspace, c.runId, recoveryInput, decision, runOptions)).reused, true);
  await assert.rejects(executeLayoutVisual(c.workspace, c.runId, recoveryInput, decision, runOptions), /offline-recovery-use-recover-command/);
});

test('non-16:9 Provider output is quarantined with measured dimensions and cannot be retried', integration, async t => {
  const png = await image(loadImageDecoder(options.node_modules), 1024, 1024);
  const c = await fixture(t, (_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] }));
  });
  const planned = await plan(c), approval = authorization(planned);
  await assert.rejects(execute(c, approval), /provider-image-not-16x9/);
  assert.equal(c.endpoint.calls.length, 1);
  const folder = path.join(c.root, 'imagegen/layout/visual-jobs', planned.job_hash);
  const state = JSON.parse(await fs.readFile(path.join(folder, 'state.json')));
  const diagnostic = JSON.parse(await fs.readFile(path.join(folder, 'response-diagnostic.json')));
  assert.equal(state.status, 'requires-review');
  assert.equal(state.error, 'provider-image-not-16x9');
  assert.deepEqual(diagnostic.decoded_dimensions, { width: 1024, height: 1024 });
  assert.deepEqual(diagnostic.requested_dimensions, { width: 1280, height: 720 });
  assert.equal(diagnostic.aspect_ratio_16_9, false);
  assert(diagnostic.aspect_relative_error > nearAspectPolicy.max_relative_error);
  assert.deepEqual(await fs.readFile(path.join(folder, 'original-image.bin')), png);
  assert((await fs.stat(path.join(folder, 'unapproved-preview.png'))).size > 0);
  await assert.rejects(fs.stat(path.join(folder, 'receipt.json')), { code: 'ENOENT' });
  await assert.rejects(fs.stat(path.join(folder, 'model-page.png')), { code: 'ENOENT' });
  const inspected = await inspectLayoutVisual(c.workspace, c.runId, c.input, options);
  assert.equal(inspected.status, 'requires-review');
  assert.equal(inspected.reason, 'provider-image-not-16x9');
  assert.equal(inspected.diagnostic_present, true);
  assert.deepEqual(inspected.decoded_dimensions, { width: 1024, height: 1024 });
  assert.equal(await fs.realpath(inspected.unapproved_preview), await fs.realpath(path.join(folder, 'unapproved-preview.png')));
  await assert.rejects(execute(c, approval), /visual-attempt-already-dispatched/);
  assert.equal(c.endpoint.calls.length, 1);
});

test('rejected Provider evidence is revalidated before inspection', integration, async t => {
  const png = await image(loadImageDecoder(options.node_modules), 1024, 1024);
  const c = await fixture(t, (_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] }));
  });
  const planned = await plan(c);
  await assert.rejects(execute(c, authorization(planned)), /provider-image-not-16x9/);
  const folder = path.join(c.root, 'imagegen/layout/visual-jobs', planned.job_hash);
  await fs.writeFile(path.join(folder, 'unapproved-preview.png'), 'tampered');
  await assert.rejects(inspectLayoutVisual(c.workspace, c.runId, c.input, options), /invalid-rejected-visual-evidence/);
  assert.equal(c.endpoint.calls.length, 1);
});

test('changed upstream files during generation block the saved result from succeeding', integration, async t => {
  const png = await image(loadImageDecoder(options.node_modules));
  let source;
  const c = await fixture(t, async (_req, res) => {
    await fs.writeFile(source, 'changed-while-generating');
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] }));
  });
  source = path.join(c.workspace, 'public.txt');
  const planned = await plan(c);
  await assert.rejects(execute(c, authorization(planned)), /material-input-changed/);
  const state = JSON.parse(await fs.readFile(path.join(c.root, 'imagegen/layout/visual-jobs', planned.job_hash, 'state.json')));
  assert.equal(state.status, 'requires-review');
  assert.equal(c.endpoint.calls.length, 1);
});

test('missing production credential fails before dispatch, and fixture authorization cannot cross to production', integration, async t => {
  const c = await fixture(t, (_req, res) => res.end('{}'));
  const mockPlan = await plan(c);
  const productionInput = { ...c.input, provider: { base_url: 'https://example.invalid/v1', timeout_ms: 1000 } };
  const productionOptions = { ...options, fixture: false, env: {} };
  const productionPlan = await planLayoutVisual(c.workspace, c.runId, productionInput, productionOptions);
  const network = t.mock.method(globalThis, 'fetch', () => { throw new Error('unexpected-network'); });
  await assert.rejects(executeLayoutVisual(c.workspace, c.runId, productionInput, authorization(mockPlan), productionOptions), /exact-visual-execution/);
  await assert.rejects(executeLayoutVisual(c.workspace, c.runId, productionInput, authorization(productionPlan), productionOptions), /provider-credential-required/);
  assert.equal(network.mock.callCount(), 0);
  await assert.rejects(fs.stat(path.join(c.root, 'imagegen/layout/visual-jobs', productionPlan.job_hash, 'state.json')), { code: 'ENOENT' });
});

test('production transport sends credential only in header and does not return echoed secrets', async t => {
  const secret = 'synthetic-test-credential';
  const network = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, 'https://example.invalid/v1/images/generations');
    assert.equal(init.headers.Authorization, 'Bearer ' + secret);
    assert.equal(init.redirect, 'error');
    assert(!init.body.includes(secret));
    return new Response(JSON.stringify({ error: 'Bearer ' + secret }), { status: 403, headers: { 'Content-Type': 'application/json' } });
  });
  await assert.rejects(sendGeneration({ endpoint: 'https://example.invalid/v1/images/generations', payload: { prompt: 'fixture' },
    api_key: secret, fixture: false, timeout_ms: 1000 }), { message: 'provider-http-403' });
  assert.equal(network.mock.callCount(), 1);
});

test('persisted dispatch marker prevents a resend after process interruption', integration, async t => {
  const c = await fixture(t, (_req, res) => res.end('{}'));
  const planned = await plan(c), approval = authorization(planned);
  const folder = path.join(c.root, 'imagegen/layout/visual-jobs', planned.job_hash);
  await fs.writeFile(path.join(folder, 'authorization.json'), JSON.stringify(approval));
  await fs.writeFile(path.join(folder, 'state.json'), JSON.stringify({ schema_version: 1, status: 'dispatched', job_hash: planned.job_hash, authorization_hash: hash(approval) }));
  assert.equal((await inspectLayoutVisual(c.workspace, c.runId, c.input, options)).reason, 'dispatch-outcome-unknown');
  await assert.rejects(execute(c, approval), /visual-attempt-already-dispatched/);
  assert.equal(c.endpoint.calls.length, 0);
});

test('receipt flags cannot hide dimension mismatch even when receipt and state hashes are rewritten', integration, async t => {
  const png = await image(loadImageDecoder(options.node_modules), 640, 360);
  const c = await fixture(t, (_req, res) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] })); });
  const result = await execute(c, authorization(await plan(c)));
  const folder = path.dirname(result.image);
  const receipt = JSON.parse(await fs.readFile(path.join(folder, 'receipt.json')));
  const state = JSON.parse(await fs.readFile(path.join(folder, 'state.json')));
  receipt.dimensions_match_request = true;
  receipt.issues = [];
  state.receipt_hash = hash(receipt);
  await fs.writeFile(path.join(folder, 'receipt.json'), JSON.stringify(receipt));
  await fs.writeFile(path.join(folder, 'state.json'), JSON.stringify(state));
  await assert.rejects(inspectLayoutVisual(c.workspace, c.runId, c.input, options), /invalid-visual-receipt-semantics/);
  assert.equal(c.endpoint.calls.length, 1);
});


test('tampered immutable reference images block replan and execution without overwriting evidence', integration, async t => {
  const c = await fixture(t, (_req,res)=>res.end('{}'));
  const planned = await plan(c),file = path.join(c.root,planned.job.reference_images[0].path);
  await fs.writeFile(file,'tampered reference evidence');
  await assert.rejects(plan(c), /reference-image-changed/);
  await assert.rejects(execute(c,authorization(planned)), /reference-image-changed/);
  assert.equal(await fs.readFile(file,'utf8'),'tampered reference evidence');
  assert.equal(c.endpoint.calls.length,0);
  await assert.rejects(fs.stat(path.join(c.root,'imagegen/layout/visual-jobs',planned.job_hash,'state.json')), {code:'ENOENT'});
});


test('full-page edits transmit exact Chinese copy, numbers, citations and resolved table with a clean reference image', integration, async t => {
  const sharp=loadImageDecoder(options.node_modules), png=await image(sharp);
  const c=await fixture(t,(_req,res)=>{res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({data:[{b64_json:png.toString('base64')}]}));},pages=>{
    for(const p of pages)p.visual_plan.structured_objects=[{type:'table',id:'metrics',label:'示例统计（非业务数据）',x:720,y:300,width:500,height:210,
      columns:['指标','数值'],rows:[['飞行次数','72'],['累计距离','17.0 千米']]}];
  });
  const planned=await plan(c), body=planned.job.payload.prompt;
  assert(body.includes(c.pages[0].copy.title));assert(body.includes(c.pages[0].copy.body));
  assert(body.includes('飞行次数')&&body.includes('17.0 千米'));
  assert(body.includes(planned.job.content_manifest.citations[0]));
  assert.doesNotMatch(body,/Do not generate any text|composited locally|never draw their labels/);
  const ref=planned.job.reference_images[0],prep=c.prepared.pages.find(p=>p.page_id===c.input.page_id);
  assert.notDeepEqual(await fs.readFile(path.join(c.root,ref.path)),await fs.readFile(path.join(c.root,prep.files.composite)));
  const generated=await execute(c,authorization(planned));
  assert.equal(bytesHash(c.endpoint.calls[0].images[0].bytes),ref.sha256);
  const before=JSON.stringify(c.pages[0].copy),composed=await composeLayoutPage(c.workspace,c.runId,{visual_input:c.input},options);
  const manifest=JSON.parse(await fs.readFile(path.join(path.dirname(composed.image),'manifest.json')));
  assert.equal(manifest.hashes.composite,manifest.hashes.visual);
  assert.equal(JSON.stringify(manifest.recipe.copy),before);
  assert.equal(manifest.recipe.content_manifest.structured_scene.tables[0].rows[2][1],'17.0 千米');
  assert(composed.issues.includes('full-page-content-review-required'));
  assert.equal(composed.layout_approved,false);
  assert.equal(generated.receipt.pipeline_contract,'full-page-text-v1');
});
