# Near-16:9 Normalization

The Provider original is immutable and remains the source artifact. A decoded
visual may enter deterministic normalization only when all of these conditions
hold:

- it is a valid single-frame PNG, JPEG or WebP within the byte and pixel limits;
- its decoded dimensions are not already exact 16:9;
- relative aspect error
  `abs(width * 9 - height * 16) / (height * 16)` is at most `0.001`;
- the requested dimensions are an exact positive 16:9 canvas.

Policy `near-16x9-cover-v1` uses Sharp `resize` with `fit=cover`,
`position=centre` and `kernel=lanczos3`. It produces a metadata-stripped PNG at
the exact requested dimensions. This is a deterministic derived visual, not a
claim that the Provider returned the requested size or native 16:9 output.

The receipt records:

- original encoded and decoded dimensions;
- requested and normalized dimensions;
- whether original dimensions matched the request;
- whether normalized dimensions match the request;
- relative aspect error;
- policy id, threshold, fit, position and kernel;
- original and derived hashes.

The issue `provider-near-aspect-normalized` remains visible through composition.
It may be cleared only by the existing human calibration checks, especially
visual safe regions, geometry/hierarchy and visual content. It is not a
technical blocker by itself. Larger aspect deviations remain quarantined as
`requires-review` and cannot enter composition.

Changing the threshold, formula, fit, focal position, kernel or output format
requires a new policy id, new tests and new review evidence. The executor never
rewrites an old original or receipt, silently pads/crops a rejected attempt, or
retries the Provider.
