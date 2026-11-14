import crypto from 'node:crypto';
import path from 'node:path';
import { createRequire } from 'node:module';
import { assert, record } from '../../_shared/scripts/run-files.mjs';

export const bytesHash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const responseLimit = 24 * 1024 * 1024;
const imageLimit = 16 * 1024 * 1024;
const pixelLimit = 16 * 1024 * 1024;
export const nearAspectPolicy = Object.freeze({
  schema_version: 1,
  policy_id: 'near-16x9-cover-v1',
  max_relative_error: 0.001,
  fit: 'cover',
  position: 'centre',
  kernel: 'lanczos3'
});

export function providerEndpoint(baseUrl, fixture = false, operation = 'generations') {
  assert(typeof baseUrl === 'string' && baseUrl.length <= 512, 'provider-endpoint-required');
  let url;
  try { url = new URL(baseUrl); } catch { throw new Error('invalid-provider-endpoint'); }
  assert(!url.username && !url.password && !url.search && !url.hash && /^\/[a-z0-9/_-]*$/i.test(url.pathname), 'unsafe-provider-endpoint');
  if (fixture) assert(url.protocol === 'http:' && url.hostname === '127.0.0.1', 'fixture-requires-loopback-endpoint');
  else assert(url.protocol === 'https:', 'provider-https-required');
  assert(['generations', 'edits'].includes(operation), 'invalid-provider-operation');
  return url.origin + url.pathname.replace(/\/+$/, '') + '/images/' + operation;
}

export function loadImageDecoder(nodeModules) {
  const require = nodeModules ? createRequire(path.join(path.resolve(nodeModules), '__ppt-runtime__.cjs')) : createRequire(import.meta.url);
  try { return require('sharp'); } catch (error) {
    if (error.code === 'MODULE_NOT_FOUND') throw new Error('sharp-runtime-required');
    throw error;
  }
}

export async function inspectProviderImage(original, sharp) {
  assert(Buffer.isBuffer(original) && original.length > 0 && original.length <= imageLimit, 'invalid-provider-image-size');
  assert(original.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
    (original[0] === 0xff && original[1] === 0xd8) ||
    (original.toString('ascii', 0, 4) === 'RIFF' && original.toString('ascii', 8, 12) === 'WEBP'), 'unsupported-provider-image-format');
  try {
    const meta = await sharp(original, { limitInputPixels: pixelLimit, animated: true }).metadata();
    assert(['png', 'jpeg', 'webp'].includes(meta.format) && (meta.pages ?? 1) === 1, 'unsupported-provider-image-format');
    // Decode all pixels and remove metadata in the derived PNG; original bytes remain separate.
    const { data, info } = await sharp(original, { limitInputPixels: pixelLimit }).rotate().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const png = await sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } }).png().toBuffer();
    assert(png.length <= imageLimit, 'normalized-image-too-large');
    return { png, format: meta.format, width: info.width, height: info.height, original_hash: bytesHash(original), normalized_hash: bytesHash(png),
      encoded_dimensions: { width: meta.width, height: meta.height }, orientation: meta.orientation ?? 1,
      decoder_versions: sharp.versions, decoded: true, aspect_ratio_16_9: info.width * 9 === info.height * 16 };
  } catch (error) {
    if (['unsupported-provider-image-format', 'normalized-image-too-large'].includes(error.message)) throw error;
    throw new Error('provider-image-decode-failed');
  }
}

export async function decodeProviderImage(original, sharp) {
  const decoded = await inspectProviderImage(original, sharp);
  assert(decoded.aspect_ratio_16_9, 'provider-image-not-16x9');
  return decoded;
}

export function aspectRelativeError(width, height) {
  assert(Number.isInteger(width) && width > 0 && Number.isInteger(height) && height > 0, 'invalid-provider-image-dimensions');
  return Math.abs(width * 9 - height * 16) / (height * 16);
}

export async function normalizeNearAspect(decoded, requestedWidth, requestedHeight, sharp) {
  assert(record(decoded) && Buffer.isBuffer(decoded.png) && decoded.decoded === true &&
    Number.isInteger(requestedWidth) && requestedWidth > 0 && Number.isInteger(requestedHeight) && requestedHeight > 0 &&
    requestedWidth * 9 === requestedHeight * 16, 'invalid-aspect-normalization-input');
  const relativeError = aspectRelativeError(decoded.width, decoded.height);
  assert(!decoded.aspect_ratio_16_9 && relativeError <= nearAspectPolicy.max_relative_error, 'provider-image-not-16x9');
  const png = await sharp(decoded.png, { limitInputPixels: pixelLimit }).resize(requestedWidth, requestedHeight, {
    fit: nearAspectPolicy.fit, position: nearAspectPolicy.position, kernel: nearAspectPolicy.kernel
  }).png().toBuffer();
  assert(png.length <= imageLimit, 'normalized-image-too-large');
  const meta = await sharp(png, { limitInputPixels: pixelLimit }).metadata();
  assert(meta.format === 'png' && meta.width === requestedWidth && meta.height === requestedHeight, 'aspect-normalization-failed');
  return {
    png,
    normalized_hash: bytesHash(png),
    normalized_dimensions: { width: requestedWidth, height: requestedHeight },
    source_dimensions: { width: decoded.width, height: decoded.height },
    aspect_relative_error: relativeError,
    aspect_normalized: true,
    aspect_policy: nearAspectPolicy
  };
}

export async function sendGeneration({ endpoint, payload, timeout_ms, api_key, fixture, reference_images = [] }) {
  const operation = endpoint?.endsWith('/images/edits') ? 'edits' : 'generations';
  const suffix = '/images/' + operation;
  assert(typeof endpoint === 'string' && endpoint.endsWith(suffix) &&
    providerEndpoint(endpoint.slice(0, -suffix.length), fixture, operation) === endpoint, 'invalid-provider-endpoint');
  assert(Array.isArray(reference_images) && (operation === 'edits' ? reference_images.length > 0 && reference_images.length <= 4 : reference_images.length === 0), 'provider-reference-images-required');
  let body, headers = fixture ? {} : { Authorization: 'Bearer ' + api_key };
  if (operation === 'edits') {
    body = new FormData();
    for (const [key, value] of Object.entries(payload)) body.append(key, String(value));
    for (const image of reference_images) {
      assert(record(image) && Buffer.isBuffer(image.bytes) && image.bytes.length <= imageLimit && image.mime_type === 'image/png' && bytesHash(image.bytes) === image.sha256, 'provider-reference-image-changed');
      body.append('image[]', new Blob([image.bytes], { type: image.mime_type }), image.sha256 + '.png');
    }
  } else { headers['Content-Type'] = 'application/json'; body = JSON.stringify(payload); }
  assert(Number.isInteger(timeout_ms) && timeout_ms >= 50 && timeout_ms <= 180000, 'invalid-provider-timeout');
  assert(fixture || (typeof api_key === 'string' && api_key.length > 0 && !/[\r\n]/.test(api_key)), 'provider-credential-required');
  let response, bytes;
  try {
    response = await fetch(endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(timeout_ms),
      headers, body });
    if (response.status !== 200) { await response.body?.cancel(); throw new Error('provider-http-' + response.status); }
    assert((response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase() === 'application/json', 'provider-json-required');
    const declared = response.headers.get('content-length');
    if (declared) assert(/^\d+$/.test(declared) && Number(declared) <= responseLimit, 'provider-response-too-large');
    assert(response.body, 'provider-empty-response');
    const reader = response.body.getReader();
    const chunks = [];
    let length = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.length;
        assert(length <= responseLimit, 'provider-response-too-large');
        chunks.push(Buffer.from(value));
      }
    } finally { await reader.cancel().catch(() => {}); }
    bytes = Buffer.concat(chunks);
  } catch (error) {
    await response?.body?.cancel().catch(() => {});
    if (/^provider-(?:http-\d{3}|json-required|empty-response|response-too-large)$/.test(error.message)) throw error;
    // Fetch errors can include URLs or echoed credentials. Never persist their raw text.
    throw new Error('provider-transport-uncertain');
  }
  let result;
  try { result = JSON.parse(bytes.toString('utf8')); } catch { throw new Error('provider-invalid-json'); }
  assert(record(result) && !result.error && Array.isArray(result.data) && result.data.length === 1 && record(result.data[0]), 'provider-single-image-required');
  const entry = result.data[0];
  assert(!Object.hasOwn(entry, 'url') && typeof entry.b64_json === 'string', 'provider-inline-image-required');
  const encoded = entry.b64_json;
  assert(encoded.length <= Math.ceil(imageLimit / 3) * 4 && encoded.length % 4 === 0 &&
    /^[A-Za-z0-9+/]*={0,2}$/.test(encoded), 'provider-invalid-base64');
  const original = Buffer.from(encoded, 'base64');
  assert(original.length > 0 && original.toString('base64') === encoded, 'provider-invalid-base64');
  return { original, response_hash: bytesHash(bytes), http_status: response.status };
}
