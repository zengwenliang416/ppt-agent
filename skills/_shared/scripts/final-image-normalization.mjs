import { assert } from './run-files.mjs';
import { inspectProviderImage, normalizeNearAspect, aspectRelativeError, bytesHash } from '../../ppt-imagegen/scripts/images-provider.mjs';

// The decoded native PNG preserves all provider pixels. Only the standard
// derivative is resized/cropped; requested size is never treated as observed.
export async function normalizeFinalImage(original, requested, standard, sharp) {
  assert(standard.width === 3840 && standard.height === 2160, 'final-4k-canvas-required');
  const decoded = await inspectProviderImage(original, sharp);
  const exact = decoded.aspect_ratio_16_9;
  const near = exact ? null : await normalizeNearAspect(decoded, standard.width, standard.height, sharp);
  const unchanged = decoded.width === standard.width && decoded.height === standard.height;
  const image = near?.png ?? (unchanged ? decoded.png : await sharp(decoded.png, { limitInputPixels: 16 * 1024 * 1024 })
    .resize(standard.width, standard.height, { fit: 'fill', kernel: 'lanczos3' }).png().toBuffer());
  const resized = !unchanged;
  const requestedMatch = decoded.width === requested.width && decoded.height === requested.height;
  const fields = {
    original_hash: decoded.original_hash, native_image_hash: bytesHash(decoded.png), image_hash: bytesHash(image),
    original_format: decoded.format, decoder_versions: decoded.decoder_versions,
    encoded_dimensions: decoded.encoded_dimensions, orientation: decoded.orientation,
    decoded_dimensions: { width: decoded.width, height: decoded.height },
    native_rendered_dimensions: { width: decoded.width, height: decoded.height },
    rendered_dimensions: standard, requested_dimensions: requested, standard_dimensions: standard,
    requested_dimensions_matched: requestedMatch,
    upscaled_4k: decoded.width < standard.width || decoded.height < standard.height,
    upscale: resized ? { tool: 'sharp', kernel: 'lanczos3', fit: exact ? 'fill' : 'cover',
      position: exact ? null : 'centre', input_hash: bytesHash(decoded.png), output_hash: bytesHash(image) } : null,
    aspect_ratio_16_9: exact, aspect_relative_error: aspectRelativeError(decoded.width, decoded.height),
    aspect_normalized: !exact, aspect_policy: near?.aspect_policy ?? null,
    native_4k_verified: unchanged && exact,
    issues: ['final-composition-and-review-required',
      ...(!requestedMatch ? ['provider-returned-dimensions-differ-from-request'] : []),
      ...(!exact ? ['near-16x9-standard-derivative-cropped-review-required'] : [])]
  };
  return { native: decoded.png, image, fields };
}
