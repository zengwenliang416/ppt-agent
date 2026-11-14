# Final Model-Page Normalization And Approval

All public plan, execute, compose, review and lock commands revalidate the current
layout lock and saved render-mode plan using the explicit font/runtime. A caller
cannot supply a fabricated plan, overwrite plan_hash, or skip the layout validator.
The current pipeline is `full-page-text-v1` with `render_mode=full-slide` for every
page. Old visual-only or local-glyph-composition locks are not upgraded, relabeled
or accepted automatically. See full-page-generation.md.

## Commands

```text
node final-render-plan.mjs prepare WORKSPACE RUN_ID FONT_FILE
node final-render.mjs plan WORKSPACE RUN_ID PLAN_JSON INPUT_JSON FONT_FILE [--fixture]
node final-render.mjs execute WORKSPACE RUN_ID PLAN_JSON INPUT_JSON FONT_FILE [--fixture]
node final-compose.mjs WORKSPACE RUN_ID PLAN_JSON JOB_HASH FONT_FILE
node final-review.mjs WORKSPACE RUN_ID PLAN_JSON FONT_FILE
node final-render.mjs calibration-approve WORKSPACE RUN_ID PLAN_JSON DECISION_JSON FONT_FILE
node final-render.mjs calibration-validate WORKSPACE RUN_ID PLAN_JSON FONT_FILE
node final-render.mjs final-approve WORKSPACE RUN_ID PLAN_JSON DECISION_JSON FONT_FILE
node final-render.mjs validate WORKSPACE RUN_ID PLAN_JSON FONT_FILE
```

INPUT_JSON contains input and, for execute, decision. Scope is calibration only
for the three planned calibration pages; other pages require scope=batch and a
currently verified calibration approval. Provider requests still carry explicit
request records and job hashes. Session authorization follows the user's current
instructions; do not ask again for already authorized work.

Calibration freezes endpoint, capability/model, highest declared quality, native
size, reference policy, code/decoder and font versions. A configuration change
requires recalibration rather than silently changing the model. The request uses
`/images/edits` multipart and actually sends the hash-bound content/layout PNG and
approved low-quality layout page alongside complete semantic content and guidance. `job.reference_images` records
attachment path, hash, MIME type and role. Authorization binds
`data_scope=full-page-content-layout-and-reference-image`; old no-attachment
decisions do not authorize it. Image-reference use does not prove layout fidelity;
the human layout_preservation observation is still required.

## Distinct Artifacts

- jobs/JOB_HASH/original-image.bin preserves Provider bytes.
- jobs/JOB_HASH/native-image.png is the orientation-normalized complete model page.
- jobs/JOB_HASH/final-image.png is the standard 4K derivative of that complete page.
- compositions/COMPOSITION_HASH/composite.png registers the selected 3840x2160
  model page for review and locking, without local content overlays.
- Prepared text/structured layers retained alongside the page are reference-only;
  thumbnail.png is a local derivative.

The image model generates all visible page text. `final-compose` may retain
locally rendered reference layers, but it does not use their fixed-font text,
reading plates, citations or structured objects as final page pixels or overlay
them on the image. Reference font/geometry checks keep inputs reproducible, not final
typography authoritative. All data and asset bindings must be complete, including
Provider permission for assets in the reference; unsupported content stays blocked.

Original dimensions up to 3840x2160 must exactly match the declared native size.
Lower-resolution model pages are independently upscaled using Lanczos3. Only an
actually decoded 3840x2160 Provider image establishes native 4K. Normalization,
registration or a 3840x2160 output canvas never turns an upscaled page into
Provider-native output. Preserve both original and derived hashes/dimensions.

## Review Decisions

calibration-approve uses scope=final-calibration and approve_final_calibration=true.
final-approve uses scope=final-image and approve_final_image=true, plus the current
calibration_lock_hash. Both require plan_hash, selected_versions mapping each
page_id to its composition_hash, and page_checks.

Each page_checks[page_id] has exactly these keys: exact_content, glyph_coverage,
readability, layout_preservation, visual_artifacts, visual_safe_regions,
4k_provenance. Each observation is {result: "pass", evidence_ref: "..."}.
A failing observation cannot be approved; repair the affected page first.
`exact_content` compares all text, numbers, units, table/chart values and citations
with the approved semantic input. A typo, omission or invented value is an Issue,
not permission to change source data or overlay local glyphs. OCR can assist but
cannot replace visual inspection. Recheck the newly generated version and retain
the failed original and its observations.

Whole-deck approval additionally requires deck_checks: page_order, exact_content,
layout_preservation, visual_continuity, material_repetition, dimensions,
4k_provenance, zero_issues, in the same observation format. The usual user decision
identity, time and message reference are required. Do not invent observations.

Approval records are immutable with hash-addressed historical copies. Generation
receipts retain their historical pending-review marker; the selected composition
and bound observations resolve that marker without rewriting the receipt.
Fixtures cannot be approved. Locked calibration pages cannot be changed, and the
final lock closes further generation/composition. Read-only validation and reuse
of an existing successful request remain possible.

The lock's standard_image points to the complete model-page derivative. Downstream must
use the validator, not the mere existence of that path or a true flag.

## Remaining Work

Real Provider reference-image compatibility, highest-quality typography, accurate
data/citations, visual acceptance and actual cost require separate evidence.
Automatic annotation repair/reopen and large-deck concurrency are not implied by
this path. Local intercepted transport tests are not user approval, pricing
evidence, model-quality acceptance or editable PPTX delivery. Flow 07 must rebuild
objects against the approved page; a text-bearing full-page image beneath
editable text does not satisfy that requirement.
