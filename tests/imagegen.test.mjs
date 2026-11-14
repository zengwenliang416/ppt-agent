import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRequest, imageDimensions, requestHash } from '../skills/ppt-imagegen/scripts/ppt-imagegen.mjs';

const capability = { model: 'fixture-model', evidence_ref: 'fixture-only', qualities: ['low', 'high'], highest_quality: 'high', native_size: '1536x864', sizes: ['1536x864'], cost_per_image: 1, pricing_ref: 'fixture-only' };
const request = { profile: 'style-preview', prompt: 'Public sample style direction', count: 4, render_mode: 'visual-layer', max_cost: 4 };

test('low previews and highest final request use explicit capability without asserting generation', () => {
  const plan = buildRequest(request, capability);
  assert.equal(plan.request.quality, 'low');
  assert.equal(plan.provider_verified, false);
  assert.equal(plan.native_4k_verified, false);
  assert.equal(buildRequest({ ...request, profile: 'final-render', count: 1 }, capability).request.quality, 'high');
});

test('unknown pricing stays explicit for page requests and bounded style comparisons without invented prices', () => {
  const unknown = { model: 'fixture-unknown-price', evidence_ref: 'catalog-only', qualities: ['low'],
    native_size: '1536x864', sizes: ['1536x864'], pricing_status: 'unknown', cost_per_image: null,
    pricing_ref: 'provider-price-not-published' };
  const plan = buildRequest({ ...request, profile: 'layout-preview', count: 1, max_cost: null }, unknown);
  assert.equal(plan.pricing_status, 'unknown');
  assert.equal(plan.estimated_cost, null);
  assert.equal(plan.request.max_cost, null);
  assert.equal(plan.request.quality, 'low');
  const styles=buildRequest({...request,max_cost:null},unknown);assert.equal(styles.estimated_cost,null);assert.equal(styles.request.n,1);assert.equal(styles.request.count,request.count);
  for(const count of [0,3,7])assert.throws(()=>buildRequest({...request,count,max_cost:null},unknown));
  assert.throws(()=>buildRequest({...request,profile:'layout-preview',count:4,max_cost:null},unknown),/page-scoped-request-required/);
  assert.throws(() => buildRequest({ ...request, profile: 'layout-preview', count: 1, max_cost: 1 }, unknown), /unknown-pricing-requires-null-budget/);
  assert.throws(() => buildRequest({ ...request, profile: 'final-render', count: 1, max_cost: null }, unknown), /highest-quality-undeclared/);
});

test('profile, count, quality, exact content and budget combinations fail closed', () => {
  for (const change of [{ profile: 'social' }, { count: 3 }, { quality: 'high' }, { size: '1024x1024' }, { max_cost: 3 }, { render_mode: 'visual-layer', exact_content: true }]) {
    assert.throws(() => buildRequest({ ...request, ...change }, capability));
  }
  assert.throws(() => buildRequest(request, { ...capability, qualities: ['high'] }), /quality-unsupported/);
  assert.throws(() => buildRequest({ ...request, prompt: 'token=secret' }, capability), /credential/);
});

test('canonical hashes survive property ordering but bind prompts and capability', () => {
  assert.equal(requestHash({ b: 2, a: 1 }), requestHash({ a: 1, b: 2 }));
  assert.notEqual(buildRequest(request, capability).request_hash, buildRequest({ ...request, prompt: 'another direction' }, capability).request_hash);
  assert.notEqual(buildRequest(request, capability).request_hash, buildRequest(request, { ...capability, evidence_ref: 'revision-2' }).request_hash);
});

test('header dimensions are not claimed as decoded or native 4K evidence', () => {
  const png = Buffer.alloc(33);
  Buffer.from([137,80,78,71,13,10,26,10]).copy(png);
  png.writeUInt32BE(13, 8); png.write('IHDR', 12);
  png.writeUInt32BE(3840, 16); png.writeUInt32BE(2160, 20);
  assert.deepEqual(imageDimensions(png), { format: 'png', width: 3840, height: 2160, encoded_4k: true, decoded: false });
  assert.throws(() => imageDimensions(png.subarray(0, 20)), /invalid-png/);
});

test('WebP extended and JPEG progressive dimensions are recognized', () => {
  const webp = Buffer.alloc(30);
  webp.write('RIFF'); webp.writeUInt32LE(22, 4); webp.write('WEBPVP8X', 8);
  webp.writeUInt32LE(10, 16); webp.writeUIntLE(1279, 24, 3); webp.writeUIntLE(719, 27, 3);
  assert.equal(imageDimensions(webp).width, 1280);
  const jpeg = Buffer.from([255,216,255,194,0,11,8,2,208,5,0,1,1,17,0,255,217]);
  assert.equal(imageDimensions(jpeg).height, 720);
  assert.throws(() => imageDimensions(Buffer.alloc(30)), /unsupported-image/);
});

test('inherited object properties cannot be used as image profiles', () => {
  for (const profile of ['toString', 'constructor', '__proto__']) {
    assert.throws(() => buildRequest({ ...request, profile, count: 1 }, capability), /unsupported-profile/);
  }
});

test('malformed upstream hash objects cannot pass as provenance', () => {
  for (const upstream_hashes of [[], '', 42, true, null]) {
    assert.throws(() => buildRequest({ ...request, upstream_hashes }, capability), /invalid-upstream-hashes/);
  }
});
