import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { lockedFinalFixture, decision } from './fixtures/final.mjs';
import { hash } from '../skills/_shared/scripts/run-files.mjs';
import { bytesHash, loadImageDecoder } from '../skills/ppt-imagegen/scripts/images-provider.mjs';
import { normalizeFinalImage } from '../skills/_shared/scripts/final-image-normalization.mjs';
import { planFinalRender, executeFinalRender, recoverFinalRender } from '../skills/ppt-imagegen/scripts/final-render.mjs';
import { composeFinalPage } from '../skills/ppt-imagegen/scripts/final-compose.mjs';

const integration = { skip: !process.env.PPT_AGENT_TEST_FONT || !process.env.PPT_AGENT_NODE_MODULES ? 'Explicit font and Sharp required' : false };
const read = async (c, file) => JSON.parse(await fs.readFile(path.join(c.root, file), 'utf8'));
async function write(c, file, value) {
  const target = path.join(c.root, file); await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, Buffer.isBuffer(value) ? value : JSON.stringify(value));
}
const request = c => ({ plan_hash: hash(c.plan), page_id: c.plan.calibration_page_ids[0], attempt_id: 'dimension-test',
  scope: 'calibration', visual_direction: 'Synthetic source dimension regression', max_cost: 1,
  capability: { model: 'synthetic-final', qualities: ['low', 'high'], highest_quality: 'high', native_size: '1280x720',
    sizes: ['1280x720'], cost_per_image: 1, pricing_ref: 'synthetic-price', evidence_ref: 'synthetic-capability' },
  provider: { base_url: 'https://example.invalid/v1' } });
const approve = jobHash => decision('final-render-execution', { job_hash: jobHash, max_requests: 1, max_cost: 1,
  data_scope: 'full-page-content-layout-and-reference-image' });
const approveRecovery = planned => decision('final-render-recovery', { job_hash: planned.job_hash,
  recovery_source_job_hash: planned.recovery_source_job_hash, original_sha256: planned.original_sha256, max_requests: 0, max_cost: 0 });

test('native pixels stay at actual size; exact and near aspect derivatives identify real 4K', integration, async () => {
  const sharp = loadImageDecoder(process.env.PPT_AGENT_NODE_MODULES);
  for (const [width, height] of [[1672, 941], [1280, 720], [3840, 2160]]) {
    const original = await sharp({ create: { width, height, channels: 3, background: '#517d78' } }).png().toBuffer();
    const normalized = await normalizeFinalImage(original, { width: 1280, height: 720 }, { width: 3840, height: 2160 }, sharp);
    assert.equal((await sharp(normalized.native).metadata()).width, width);
    assert.equal((await sharp(normalized.native).metadata()).height, height);
    assert.equal(normalized.fields.native_4k_verified, width === 3840);
    assert.equal(normalized.fields.aspect_normalized, height === 941);
    assert.equal(normalized.fields.upscaled_4k, width < 3840);
    assert.equal((await sharp(normalized.image).metadata()).width, 3840);
    assert.deepEqual(await sharp(normalized.native).ensureAlpha().raw().toBuffer(), await sharp(original).ensureAlpha().raw().toBuffer());
  }
  const wrong = await sharp({ create: { width: 1280, height: 900, channels: 3, background: '#517d78' } }).png().toBuffer();
  await assert.rejects(normalizeFinalImage(wrong, { width: 1280, height: 720 }, { width: 3840, height: 2160 }, sharp), /provider-image-not-16x9/);
});

test('new HTTP diagnostics survive invalid dimensions; near aspect saved results revalidate pixels', integration, async t => {
  const c = await lockedFinalFixture(t);
  const near = await c.sharp({ create: { width: 1672, height: 941, channels: 3, background: '#517d78' } }).png().toBuffer();
  const wrong = await c.sharp({ create: { width: 1280, height: 900, channels: 3, background: '#517d78' } }).png().toBuffer();
  let image = near, calls = 0;
  t.mock.method(globalThis, 'fetch', async () => { calls++; return new Response(JSON.stringify({ data: [{ b64_json: image.toString('base64') }] }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }); });
  const input = request(c), planned = await planFinalRender(c.workspace, c.runId, c.plan, input, c.options);
  const saved = await executeFinalRender(c.workspace, c.runId, c.plan, input, approve(planned.job_hash), c.options);
  assert.deepEqual(saved.receipt.decoded_dimensions, { width: 1672, height: 941 });
  assert.deepEqual(saved.receipt.requested_dimensions, { width: 1280, height: 720 });
  assert(saved.receipt.issues.includes('provider-returned-dimensions-differ-from-request'));
  assert.equal(saved.receipt.upscale.fit, 'cover');
  assert.equal((await executeFinalRender(c.workspace, c.runId, c.plan, input, approve(planned.job_hash), c.options)).reused, true);
  const nativeFile = `imagegen/final/jobs/${planned.job_hash}/native-image.png`;
  const originalNative = await fs.readFile(path.join(c.root, nativeFile));
  await write(c, nativeFile, wrong);
  await assert.rejects(executeFinalRender(c.workspace, c.runId, c.plan, input, approve(planned.job_hash), c.options), /lineage-invalid/);
  await write(c, nativeFile, originalNative);
  const diagnosticFile = `imagegen/final/jobs/${planned.job_hash}/response-diagnostic.json`;
  const validDiagnostic = await read(c, diagnosticFile);
  await write(c, diagnosticFile, { ...validDiagnostic, original_sha256: '0'.repeat(64) });
  await assert.rejects(executeFinalRender(c.workspace, c.runId, c.plan, input, approve(planned.job_hash), c.options), /response-diagnostic-changed/);
  await write(c, diagnosticFile, validDiagnostic);
  const next = { ...input, attempt_id: 'bad-aspect' }, nextPlan = await planFinalRender(c.workspace, c.runId, c.plan, next, c.options);
  image = wrong;
  await assert.rejects(executeFinalRender(c.workspace, c.runId, c.plan, next, approve(nextPlan.job_hash), c.options), /provider-image-not-16x9/);
  const diagnostic = await read(c, `imagegen/final/jobs/${nextPlan.job_hash}/response-diagnostic.json`);
  assert.equal(diagnostic.original_sha256, bytesHash(wrong));
  assert.equal(diagnostic.http_status, 200);
  assert.equal((await read(c, `imagegen/final/jobs/${nextPlan.job_hash}/state.json`)).response_diagnostic_hash, hash(diagnostic));
  assert.equal(calls, 2);
});

test('explicit local recovery preserves failed evidence, binds current content, and never calls fetch', integration, async t => {
  const c = await lockedFinalFixture(t), input = request(c);
  const ready = await planFinalRender(c.workspace, c.runId, c.plan, input, c.options);
  const originalJob = await read(c, `imagegen/final/jobs/${ready.job_hash}/job.json`);
  // Simulate a preserved legacy failure with its actual old implementation hash;
  // no HTTP response hash was saved by that implementation.
  const sourceJob = { ...originalJob, source_hashes: { ...originalJob.source_hashes, 'final-render.mjs': 'a'.repeat(64) } };
  const sourceHash = hash(sourceJob), folder = `imagegen/final/jobs/${sourceHash}`;
  const authorization = approve(sourceHash);
  const failed = { schema_version: 1, status: 'requires-review', job_hash: sourceHash,
    authorization_hash: hash(authorization), error: 'final-provider-dimension-mismatch', actual_cost: null, automatic_retry: false };
  const original = await c.sharp({ create: { width: 1672, height: 941, channels: 3, background: '#517d78' } }).png().toBuffer();
  await write(c, folder + '/job.json', sourceJob); await write(c, folder + '/authorization.json', authorization);
  await write(c, folder + '/state.json', failed); await write(c, folder + '/original-image.bin', original);
  let calls = 0; t.mock.method(globalThis, 'fetch', () => { calls++; throw new Error('recovery-must-never-fetch'); });
  const recoveryInput = { source_job_hash: sourceHash, original_sha256: bytesHash(original) };
  const plan = await recoverFinalRender(c.workspace, c.runId, c.plan, recoveryInput, null, c.options);
  assert.equal(plan.provider_requests, 0); assert.notEqual(plan.job_hash, sourceHash);
  await assert.rejects(recoverFinalRender(c.workspace, c.runId, c.plan, recoveryInput, approve(plan.job_hash), c.options), /exact-final-recovery-authorization-required/);
  await assert.rejects(executeFinalRender(c.workspace, c.runId, c.plan, recoveryInput, approve(plan.job_hash), c.options), /local-entrypoint/);
  await write(c, folder + '/state.json', { ...failed, status: 'dispatched' });
  await assert.rejects(recoverFinalRender(c.workspace, c.runId, c.plan, recoveryInput, null, c.options), /source-state-not-supported/);
  await write(c, folder + '/state.json', failed);
  await write(c, folder + '/original-image.bin', Buffer.from('tampered'));
  await assert.rejects(recoverFinalRender(c.workspace, c.runId, c.plan, recoveryInput, approveRecovery(plan), c.options), /original-changed/);
  await write(c, folder + '/original-image.bin', original);
  // A validly hashed/authorized historical job with changed copy is still stale.
  const staleJob = { ...sourceJob, payload: { ...sourceJob.payload, prompt: sourceJob.payload.prompt + '\nchanged content' } };
  const staleHash = hash(staleJob), staleFolder = `imagegen/final/jobs/${staleHash}`, staleAuthorization = approve(staleHash);
  await write(c, staleFolder + '/job.json', staleJob); await write(c, staleFolder + '/authorization.json', staleAuthorization);
  await write(c, staleFolder + '/state.json', { ...failed, job_hash: staleHash, authorization_hash: hash(staleAuthorization) });
  await write(c, staleFolder + '/original-image.bin', original);
  await assert.rejects(recoverFinalRender(c.workspace, c.runId, c.plan,
    { source_job_hash: staleHash, original_sha256: bytesHash(original) }, null, c.options), /current-inputs-changed/);
  const recovered = await recoverFinalRender(c.workspace, c.runId, c.plan, recoveryInput, approveRecovery(plan), c.options);
  assert.equal(recovered.receipt.response_hash, null);
  assert.equal(recovered.receipt.provider_requests, 0);
  assert.equal(recovered.receipt.provider_executed, false);
  assert.equal(recovered.receipt.execution_mode, 'local-recovery');
  assert.equal(recovered.receipt.native_4k_verified, false);
  assert.deepEqual(await read(c, folder + '/state.json'), failed);
  assert.deepEqual(await read(c, folder + '/authorization.json'), authorization);
  assert.deepEqual(await fs.readFile(path.join(c.root, folder, 'original-image.bin')), original);
  assert.equal((await recoverFinalRender(c.workspace, c.runId, c.plan, recoveryInput, approveRecovery(plan), c.options)).reused, true);
  await composeFinalPage(c.workspace, c.runId, c.plan, recovered.job_hash, c.options);
  await write(c, folder + '/response-diagnostic.json', { schema_version: 1, job_hash: sourceHash,
    authorization_hash: hash(authorization), endpoint: sourceJob.endpoint, request_hash: sourceJob.request_hash,
    requested_dimensions: sourceJob.native_dimensions, original_sha256: '0'.repeat(64), response_hash: 'b'.repeat(64), http_status: 200 });
  await assert.rejects(recoverFinalRender(c.workspace, c.runId, c.plan, recoveryInput, null, c.options), /response-diagnostic-changed/);
  await fs.unlink(path.join(c.root, folder, 'response-diagnostic.json'));
  assert.equal(calls, 0);
});
