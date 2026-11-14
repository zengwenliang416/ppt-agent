# Layout Model-Page Review Artifacts

The `layout-compose` entrypoint consumes a validated `full-page-text-v1` model
page. It normalizes that page to the review canvas, creates a thumbnail and
records input/output lineage. It does not call a Provider or approve calibration.
It must not cover generated pixels with local text, reading plates, structured
objects or review badges. See [full-page generation](full-page-generation.md).

## Invocation

Use the same explicit font/runtime configuration as preparation and the original
page-job input. Input JSON contains `visual_input`, the object previously passed
to `layout-visual`. Omit `settings` or use `{}`. Local overlay settings such as
`plate_opacity` are rejected with `local-overlay-settings-not-supported`; do not
use them to repair a model image.

```text
node scripts/layout-compose.mjs compose WORKSPACE RUN_ID INPUT_JSON FONT_FILE
node scripts/layout-compose.mjs validate WORKSPACE RUN_ID INPUT_JSON FONT_FILE
node scripts/layout-compose.mjs review WORKSPACE RUN_ID FONT_FILE
```

Use `--fixture` only for the synthetic loopback job mode. Fixture provenance
cannot be removed by normalization or selection. No input permits arbitrary copy,
font, data, asset, order or source-image replacement. A changed semantic page uses
the upstream controlled revision path; a model mistake uses an authorized new
image attempt and fresh review.

## Content Boundary And Pixels

Approved copy, source evidence and `structured_scene` remain independently
available for comparison. Their deterministic glyph and structured layers are
layout/content references. When retained in the composition bundle, they are
marked `reference-only`; they are not painted over the model page.

The page recipe uses `local_text_role: "reference-only"` and
`layer_order: ["model-page"]`. Size normalization preserves the recorded native
or policy-normalized source, creates a 1280x720 review image and derives a
320x180 thumbnail. Native dimensions and review dimensions remain distinct.
The UI and metadata communicate fixture and pending-review state without
modifying the page image. A changed job produces a new content-hashed version;
unchanged valid inputs reuse the existing version.

Model text is not guaranteed by the exact input. Compare every title, body line,
number, unit, table entry, chart label and citation against the approved source.
Record missing, invented or incorrect content as blocking Issues and recheck a
new version after repair. Do not silently correct the approved source to match
model output or hide mistakes under fixed local glyphs.

## Artifacts And Validation

`imagegen/layout/compositions/<composition_hash>/` retains `composite.png`,
`thumbnail.png`, `manifest.json` and read-only review evidence. Existing content
and structured-layer filenames may remain as reference artifacts; their presence
does not mean they are part of the page pixels.

The hash basis binds `pipeline_contract`, upstream/preparation/page hashes,
Provider job and receipt, reference inputs, normalization and renderer versions.
Validation rechecks source bytes, semantic references, dimensions, page pixels
and thumbnail derivation. Rewriting manifest hashes does not make a different
image valid. Corrupted artifacts are not silently repaired or overwritten.

`composition-state.json` selects the current working version per page, not its
approval. Calibration review records observations tied to that exact version;
only the lead records the user's explicit stage decision. After approval,
validation remains available while changes require the supported reopen path.

A review can show missing pages explicitly. A complete page set only means the
three current model-page artifacts exist: it does not imply calibration approval,
exact content, a full-deck lock or real Provider quality. Fixture, dimension,
missing-content, missing-asset and unresolved-Issue gates remain in force.

## Existing Runs And Evidence

Old visual-layer-plus-local-glyph compositions stay available as historical
records. Do not treat their pixels, job permissions or approvals as
`full-page-text-v1`, silently reinterpret them, or delete locks to proceed.
Use supported checkpoint/revision paths and fresh exact requests; report an
unsupported transition without mutating the old Run.

Local composition and transport tests can establish deterministic pixel handling,
immutability, stale-input rejection and fixture isolation. They do not establish
real model text quality, actual price or the user's page acceptance. The same
workbench remains the user interaction surface; stage review HTML is evidence,
not a second approval channel.
