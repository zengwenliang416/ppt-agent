# Final Page Composition And Approval

All public plan, execute, compose, review and lock commands revalidate the current
layout lock and saved render-mode plan using the explicit font/runtime. A caller
cannot supply a fabricated plan, overwrite plan_hash, or skip the layout validator.
Old v1 visual-only final locks are not upgraded or accepted automatically.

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
requires recalibration rather than silently changing the model. This version
supports geometry/palette guidance only, with no image attachment; visual
composition preservation requires the human layout_preservation observation.

## Distinct Artifacts

- jobs/JOB_HASH/original-image.bin preserves Provider bytes.
- jobs/JOB_HASH/native-image.png is the orientation-normalized visual layer.
- jobs/JOB_HASH/final-image.png is the legacy filename for the standard 4K
  visual layer, NOT a completed slide.
- compositions/COMPOSITION_HASH/composite.png is the completed 3840x2160 page.
- content.png and plates.png preserve the deterministic text/citation and
  reading-plate layers; thumbnail.png is a local derivative.

Text is rerendered at dpi=216 with original font size, text and region geometry.
No Pango height/autofit or font shrinking is allowed. Overflow blocks composition.
The current renderer accepts non-quantitative, no-dataset, no-assigned-asset pages
only; unsupported content stays blocked.

Original dimensions up to 3840x2160 must exactly match the declared native size.
Lower-resolution visuals are independently upscaled using Lanczos3. Only a
decoded 3840x2160 Provider visual is visual_native_4k. The completed page is a
local composition, never relabeled as Provider-native output.

## Review Decisions

calibration-approve uses scope=final-calibration and approve_final_calibration=true.
final-approve uses scope=final-image and approve_final_image=true, plus the current
calibration_lock_hash. Both require plan_hash, selected_versions mapping each
page_id to its composition_hash, and page_checks.

Each page_checks[page_id] has exactly these keys: exact_content, glyph_coverage,
readability, layout_preservation, visual_artifacts, visual_safe_regions,
4k_provenance. Each observation is {result: "pass", evidence_ref: "..."}.
A failing observation cannot be approved; repair the affected page first.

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

The lock's standard_image points to the complete composed page. Downstream must
use the validator, not the mere existence of that path or a true flag.

## Remaining Work

Native data/chart/asset composition, reference-image refinement, interactive
annotation/repair/reopen, large-deck concurrency and real highest-quality Provider
verification remain missing evidence. Local intercepted transport tests are not
user approval, pricing evidence, visual acceptance or editable PPTX delivery.
