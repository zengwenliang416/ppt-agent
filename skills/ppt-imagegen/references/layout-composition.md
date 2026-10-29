# Calibration Hybrid Composition

The layout-compose CLI combines an existing, validated visual-job result with
the exact prepared glyph layers. It performs no Provider call, does not consume
credentials, and does not approve calibration or layout. Source preparation,
visual originals, normalized visuals and older compositions remain unchanged.

## Invocation

Use the same current font/runtime configuration as preparation and the original
visual-job input. Input JSON contains visual_input (the object previously passed
to layout-visual) and optional settings containing only plate_opacity from 0 to 1
(default 0.9). These are proposed review settings, not a style approval.

```text
node scripts/layout-compose.mjs compose WORKSPACE RUN_ID INPUT_JSON FONT_FILE
node scripts/layout-compose.mjs validate WORKSPACE RUN_ID INPUT_JSON FONT_FILE
node scripts/layout-compose.mjs review WORKSPACE RUN_ID FONT_FILE
```

Use --fixture at the end only for the synthetic loopback visual-job mode. Fixture
provenance cannot be discarded by composition. No input permits copy, font-size,
data, asset, page-order, visual-job or arbitrary SVG replacement.

## Exact Content Boundary

Preparation's original content SVG includes an opaque paper background plus two
placeholder/review text images. Copying that complete SVG over the generated
visual would hide the visual and retain an incorrect placeholder label.

Composition instead parses only the closed SVG grammar emitted by preparation.
Every glyph image must match the stored bytes, dimensions and placement; content
region text and font sizes must match the prepared copy/geometry contract. Extra
markup, external references, text overflow or unsupported elements fail closed.
The background and two known review-only glyph layers are removed by their exact
positions, not loose text/regex substitutions. Business copy and source citations
retain the original PNG glyph bytes. They are not reflowed or re-generated.

The resulting content-overlay.svg is transparent and raster-backed. It is not
editable vector text or a PowerPoint file. The recipe retains exact copy, region
geometry, source hashes and each retained glyph hash.

## Reproducible Layer Order

1. Resize the existing exact 16:9 visual or policy-approved near-aspect
   derivative to the 1280x720 review canvas using
   contain/centre; flatten source transparency on the approved paper color.
2. Add region-scoped paper-color reading plates with the recorded opacity.
3. Overlay the validated structured-object layer (flow nodes, connectors,
   architecture nodes, metrics and tables) rendered locally from the page plan.
4. Overlay the unchanged glyph/citation layer.
5. Add a review badge: SYNTHETIC VISUAL / NOT APPROVED for fixtures, or LAYOUT
   REVIEW / NOT APPROVED for non-fixture jobs.

Each layer is retained separately. Thumbnail pixels are derived locally from
the composite. Provider-requested, Provider-decoded and composite dimensions
remain distinct. Source metadata is not rewritten to match the review canvas.
Changes in opacity or visual jobs produce a different content-hashed composition
without modifying the old version; unchanged valid inputs reuse the same version.

The visual placeholder and missing-composition Issues are replaced by the actual
composition evidence, but not by approval. Visual-content review, font/style
coverage, contrast/layout review, any dimension mismatch, missing data/assets and
fixture provenance remain explicit blockers. No warning-acceptance bypass exists.

## Artifacts And Validation

imagegen/layout/compositions/<composition_hash>/ contains:

- visual-review.png, reading-plates.svg, structured-overlay.svg,
  content-overlay.svg, review-badges.svg
- composite.png and thumbnail.png
- manifest.json (basis, input, recipe, per-layer hashes, Issues)
- review.html (read-only single-page inspection)

The hash basis binds upstream/preparation/page/visual receipt/content hashes,
proposed settings and compositor source/tool versions. validate recomputes layers
from verified sources and reconstructs the composite and thumbnail. Merely
rewriting file hashes cannot substitute a different plate, structured-object
layer, glyph layer or image.
Corrupted artifacts are not silently repaired or overwritten.

composition-state.json tracks the latest working preview per calibration page,
not its approval. The separate layout-calibration workflow records observations
and the lead's explicit decision; see layout-calibration.md. After approval,
validation stays available but compose requires explicit reopening. These are
immutable review images, whose NOT APPROVED badges do not assert a full-deck lock.

Old compositions remain addressable.
After a new preparation, the working map starts afresh; stale pages cannot carry
over. A checkpoint routes to validate-layout-compositions, requiring current
font/runtime/visual revalidation rather than accepting image existence.

The review command validates the current working map and writes
composition-review.html plus composition-review.json. Missing pages are shown
explicitly. A complete_page_set only means all three current compositions exist;
calibration_ready and layout_approved remain false. Concurrent changes to the
working map or preparation invalidate review generation.

## Remaining Work And Evidence

Current surfaces are static single-page and three-page reviews, not the complete
annotation, version-comparison or localhost editing workflow. Smoke approval,
whole-deck expansion, issue-resolution decisions, real visual-content quality
checks, data/Logo composition and the final layout lock remain pending.

tests/composition.test.mjs verifies retained glyphs, visible background pixels,
reconstruction, immutability, local-only recomposition, tamper rejection, stale
inputs and blocked fixture calibration. tests/demo-composition.mjs retains a
synthetic three-page example using PPT_AGENT_TEST_FONT and the configured sharp
runtime; it never calls a real Provider or records a real business approval.
