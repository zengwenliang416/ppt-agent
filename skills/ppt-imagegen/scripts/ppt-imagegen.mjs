import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const check = (condition, message) => { if (!condition) throw new Error(message); };
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value) &&
  (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
export const PROFILES = Object.freeze({
  'style-preview': { quality: 'low', role: 'style-candidate' },
  'layout-preview': { quality: 'low', role: 'layout-visual-layer' },
  'final-render': { quality: 'highest', role: 'final-native' }
});
const canonical = value => Array.isArray(value) ? value.map(canonical) :
  value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])])) : value;
export const requestHash = input => crypto.createHash('sha256').update(JSON.stringify(canonical(input))).digest('hex');

export function buildRequest(input, capability) {
  check(isRecord(input) && isRecord(capability), 'request-and-capability-required');
  check(typeof input.profile === 'string' && Object.hasOwn(PROFILES, input.profile), 'unsupported-profile');
  check(typeof input.prompt === 'string' && input.prompt.trim() && input.prompt.length <= 16000, 'invalid-prompt');
  check(!/(sk-[\w-]{12,}|Bearer\s+\S+|(?:api[_-]?key|password|token|secret)\s*[:=]\s*\S+)/i.test(input.prompt), 'credential-shaped-prompt');
  check(typeof capability.model === 'string' && capability.model.trim(), 'model-required');
  check(typeof capability.evidence_ref === 'string' && capability.evidence_ref.trim(), 'capability-evidence-required');
  check(Array.isArray(capability.qualities) && capability.qualities.length > 0 && capability.qualities.every(q => typeof q === 'string' && q.trim()), 'invalid-capability-qualities');
  if (capability.highest_quality !== undefined) check(capability.qualities.includes(capability.highest_quality), 'highest-quality-undeclared');
  if (input.profile === 'final-render') check(typeof capability.highest_quality === 'string', 'highest-quality-undeclared');
  const quality = input.profile === 'final-render' ? capability.highest_quality : 'low';
  check(capability.qualities.includes(quality), 'quality-unsupported');
  check(input.quality === undefined || input.quality === quality, 'quality-profile-mismatch');
  const size = input.size ?? capability.native_size;
  const match = typeof size === 'string' && /^(\d+)x(\d+)$/.exec(size);
  check(match && +match[1] > 0 && +match[1] <= 16384 && +match[2] > 0 && +match[2] <= 16384 && +match[1] * 9 === +match[2] * 16, 'native-16x9-required');
  check(Array.isArray(capability.sizes) && capability.sizes.includes(size), 'size-unsupported');
  check(Number.isInteger(input.count) && input.count > 0 && input.count <= 6, 'invalid-image-count');
  if (input.profile === 'style-preview') check(input.count >= 4, 'four-to-six-style-candidates-required');
  else check(input.count === 1, 'page-scoped-request-required');
  check(input.render_mode === 'visual-layer' || input.render_mode === 'full-slide', 'render-mode-required');
  if (input.exact_content === true) check(input.render_mode === 'visual-layer', 'exact-content-requires-visual-layer');
  check(typeof capability.pricing_ref === 'string' && capability.pricing_ref.trim(), 'price-evidence-required');
  const knownPricing = (capability.pricing_status === undefined || capability.pricing_status === 'known') &&
    Number.isFinite(capability.cost_per_image) && capability.cost_per_image > 0;
  const unknownPricing = capability.pricing_status === 'unknown' && capability.cost_per_image === null;
  check(knownPricing || unknownPricing, 'price-evidence-required');
  if (knownPricing) check(Number.isFinite(input.max_cost) && input.max_cost > 0, 'bounded-budget-required');
  else {
    check(input.max_cost === null, 'unknown-pricing-requires-null-budget');
    check(input.count === 1 || input.profile === 'style-preview', 'unknown-pricing-single-request-required');
  }
  const estimatedCost = knownPricing ? capability.cost_per_image * input.count : null;
  if (knownPricing) check(estimatedCost <= input.max_cost, 'budget-exceeded');
  check(Array.isArray(input.reference_hashes ?? []) && (input.reference_hashes ?? []).every(x => /^[a-f0-9]{64}$/.test(x)), 'invalid-reference-hashes');
  check(input.upstream_hashes === undefined || isRecord(input.upstream_hashes), 'invalid-upstream-hashes');
  const request = {
    model: capability.model, quality, size, n: 1,
    profile: input.profile, render_mode: input.render_mode,
    count: input.count, prompt_hash: requestHash(input.prompt),
    reference_hashes: input.reference_hashes ?? [],
    upstream_hashes: input.upstream_hashes ?? {},
    capability_hash: requestHash(capability), pricing_status: knownPricing ? 'known' : 'unknown', max_cost: input.max_cost
  };
  check(Object.values(request.upstream_hashes).every(x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x)), 'invalid-upstream-hashes');
  return {
    schema_version: 1, dry_run: true, request, request_hash: requestHash(request),
    estimated_cost: estimatedCost, pricing_status: knownPricing ? 'known' : 'unknown',
    expected_dimensions: { width: +match[1], height: +match[2] },
    native_4k_verified: false, provider_verified: false,
    blockers_before_execution: ['phase-lock-validation-required', 'provider-execution-not-implemented']
  };
}

// Header inspection reports encoded dimensions, not image decodability or visual quality.
export function imageDimensions(bytes) {
  check(Buffer.isBuffer(bytes) && bytes.length >= 12, 'invalid-image');
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    check(bytes.length >= 33 && bytes.readUInt32BE(8) === 13 && bytes.toString('ascii', 12, 16) === 'IHDR', 'invalid-png');
    return dimensions('png', bytes.readUInt32BE(16), bytes.readUInt32BE(20));
  }
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') {
    check(bytes.readUInt32LE(4) + 8 === bytes.length, 'invalid-webp');
    const type = bytes.toString('ascii', 12, 16);
    if (type === 'VP8X') {
      check(bytes.length >= 30 && bytes.readUInt32LE(16) >= 10, 'invalid-webp');
      return dimensions('webp', 1 + bytes.readUIntLE(24, 3), 1 + bytes.readUIntLE(27, 3));
    }
    if (type === 'VP8L') {
      check(bytes.length >= 25 && bytes[20] === 0x2f, 'invalid-webp');
      return dimensions('webp', 1 + (bytes.readUInt32LE(21) & 0x3fff), 1 + ((bytes.readUInt32LE(21) >>> 14) & 0x3fff));
    }
    if (type === 'VP8 ') {
      check(bytes.length >= 30 && bytes.subarray(23, 26).equals(Buffer.from([157, 1, 42])), 'invalid-webp');
      return dimensions('webp', bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff);
    }
    throw new Error('unsupported-webp-header');
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    const sof = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
    while (offset < bytes.length) {
      check(bytes[offset++] === 0xff, 'invalid-jpeg');
      while (bytes[offset] === 0xff) offset++;
      const marker = bytes[offset++];
      if (marker === 0xda || marker === 0xd9) break;
      if (marker === 1 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      check(offset + 2 <= bytes.length, 'invalid-jpeg');
      const length = bytes.readUInt16BE(offset);
      check(length >= 2 && offset + length <= bytes.length, 'invalid-jpeg');
      if (sof.has(marker)) {
        check(length >= 8, 'invalid-jpeg');
        return dimensions('jpeg', bytes.readUInt16BE(offset + 5), bytes.readUInt16BE(offset + 3));
      }
      offset += length;
    }
    throw new Error('missing-jpeg-dimensions');
  }
  throw new Error('unsupported-image-format');
}

function dimensions(format, width, height) {
  check(width > 0 && height > 0 && width <= 100000 && height <= 100000, 'invalid-image-dimensions');
  return { format, width, height, encoded_4k: width === 3840 && height === 2160, decoded: false };
}

async function main(args) {
  check(args.length === 3 && args[0] === 'plan', 'usage: ppt-imagegen.mjs plan INPUT_JSON CAPABILITY_JSON');
  for (const f of args.slice(1)) check((await fs.stat(f)).size <= 65536, 'oversized-input');
  return buildRequest(JSON.parse(await fs.readFile(args[1], 'utf8')), JSON.parse(await fs.readFile(args[2], 'utf8')));
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(value => process.stdout.write(JSON.stringify(value, null, 2) + '\n')).catch(error => {
    process.stderr.write(JSON.stringify({ error: error.code ?? (error instanceof SyntaxError ? 'invalid-json' : error.message) }) + '\n');
    process.exitCode = 1;
  });
}
