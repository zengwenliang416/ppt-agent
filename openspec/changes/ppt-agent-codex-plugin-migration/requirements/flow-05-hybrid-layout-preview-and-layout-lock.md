# Flow 05 Decision: Hybrid Layout Preview And Layout Lock

## Status

- Decision state: confirmed
- Confirmed by: user
- Confirmed at: 2026-08-30
- Parent change: `ppt-agent-codex-plugin-migration`
- Scope: fifth plugin workflow only

This record confirms the complete low-quality layout-preview and layout-lock
workflow. It does not approve highest-quality rendering, downstream
`ppt-slide` processing, final SVG or PPTX construction, final review, delivery,
development, or implementation.

## Purpose And Boundary

Flow 05 converts approved page specifications into a complete, reviewable,
low-cost deck preview that accurately represents:

- real page copy;
- real data and chart labels;
- approved Logos and assets;
- generated backgrounds and primary visuals;
- actual region geometry and visual hierarchy;
- whole-deck style, density, and rhythm.

Flow 04 locks semantic content and layout intent. Flow 05 validates the real
visual composition through rendered 16:9 previews and locks a reproducible
layered layout.

Flow 05 does not produce the final highest-quality slide images. It does not
own the user's later `ppt-slide` processing method.

## Required Inputs

Flow 05 requires current, approved, hash-valid inputs:

- `research-lock.json`;
- `requirements-lock.json`;
- `style-lock.json`;
- `materials/material-freeze.json`;
- `narrative/narrative-lock.json`;
- `narrative/page-spec-lock.json`;
- `narrative/page-specs.json`;
- all referenced datasets, assets, snapshots, and permissions.

Missing or stale inputs block generation. Legacy `outline.json`, generated
wireframes, page-spec JSON existence, or prior preview images cannot replace
the current locks.

## Ownership

`ppt-imagegen` owns Flow 05 through the `layout-preview` profile.

It owns:

- low-cost visual-layer generation;
- deterministic content-layer construction;
- layered composition and preview output;
- three-page layout calibration;
- page issue detection and repair routing;
- bounded automatic repair;
- preview version history;
- page-scoped generation state, retries, resume, and invalidation;
- layered layout-lock inputs.

Deterministic scripts own:

- real text, data, chart, Logo, and approved-asset placement;
- geometry, clipping, masks, alignment, and composition recipes;
- thumbnail derivation;
- preview and lock validation;
- issue aggregation and deck-level diagnostics;
- version and Hash validation.

The lead `ppt` Skill owns:

- local review-session orchestration;
- the three-page calibration approval;
- final whole-deck approval;
- `layout-lock.json` approval writes;
- routing page-spec amendments back to Flow 04.

The local review transport is shared with Flow 04. Review transport is generic;
narrative and layout operations retain separate allowlists, schemas, and state.

`ppt-slide` is not invoked by Flow 05.

## Hybrid Preview Composition

Every page preview is built from three reproducible parts:

### Visual Layer

The image provider generates only presentation-safe visual content such as:

- background;
- illustration;
- photograph-like or abstract primary visual;
- decorative texture;
- visual atmosphere;
- non-text visual motifs.

The visual-layer prompt preserves declared safe regions and forbids generated
body copy, data values, Logos, chart labels, citations, and other content that
must remain exact.

### Deterministic Content Layer

The deterministic renderer places:

- exact approved titles and body copy;
- exact data values, units, labels, and citations;
- reproducible charts and diagrams;
- approved Logos;
- approved user or workspace assets;
- captions, annotations, and source labels.

The content layer is derived from the current page specification and uses the
current style roles and approved asset permissions.

### Composition Recipe

The composition recipe records:

- canvas and safe-area geometry;
- region bounds and stacking order;
- crop, fit, and focal-point rules;
- clipping paths and masks;
- opacity and blend behavior;
- alignment and spacing;
- typography-role references;
- visual-layer and content-layer hashes;
- deterministic renderer and tool versions.

The final low-quality preview is a flattened PNG for review, but the layered
inputs and recipe remain separately addressable.

## Preview Quality Policy

The complete deck uses one consistent review canvas:

- final composite size: `1280x720`;
- aspect ratio: 16:9;
- content layer: deterministic and sharp at the review canvas;
- visual layer: the Provider's lowest quality that remains compositionally
  reviewable.

Requested visual-layer dimensions, decoded visual-layer dimensions, and final
composite dimensions are separate facts.

Gallery and filmstrip thumbnails are deterministically derived from the
`1280x720` composite and never trigger additional Provider calls.

When a complex or blurred page cannot be judged, the user or validator may
request a page-scoped enhanced preview. Enhancement:

- applies only to the visual layer unless the content layer also changed;
- preserves the approved composition recipe;
- writes a new version;
- does not change the final-render quality gate.

The workflow must not describe a `1280x720` composite as a Provider-native
resolution when the decoded visual layer differs.

## Three-Page Layout Calibration

Before generating the complete deck, Flow 05 generates:

1. the cover page;
2. one representative content page;
3. the most complex page.

The calibration validates:

- style continuity with `style-lock.json`;
- exact visible copy and data;
- visual/content-layer integration;
- main visual position and safe regions;
- real material handling;
- chart and Logo fidelity;
- density and composition;
- mixed-rendering correctness.

Calibration is a mandatory user Hard Stop. The workflow writes
`layout-smoke-approval.json` only after explicit approval.

The remaining pages cannot start before that approval.

Calibration differs from the Flow 06 highest-quality calibration:

- Flow 05 calibration approves the low-cost layout and mixed composition
  mechanism.
- The later calibration approves final model quality, detail, and layout
  preservation.

A style-lock, shared typography, renderer, or composition-rule change
invalidates the complete layout calibration. A page-local change invalidates
only the affected calibration page when the shared system remains unchanged.

## Review Surface

Flow 05 reuses the localhost-only review infrastructure confirmed in Flow 04.

The layout review provides:

- gallery view for whole-deck scanning;
- filmstrip view for sequence and rhythm;
- presentation view for realistic navigation;
- version-difference view;
- visual-annotation view.

Each page shows:

- current status;
- selected version;
- initial and repaired versions;
- technical and aesthetic scores;
- detected Issues and Suggestions;
- repair history and cost;
- visual-layer, content-layer, recipe, and final composite hashes;
- exact requested and actual dimensions;
- generation, validation, and amendment state.

Browser state remains advisory. All changes and approvals use versioned
allowlisted operations through the shared local service.

## Visual Annotation And Structured Issues

The user may draw one or more bounded regions on a preview and record:

- issue type;
- expected result;
- optional written detail;
- regions that must be preserved;
- regions that may be edited;
- page or deck scope.

Issue categories include:

- position and alignment;
- spacing and density;
- visual hierarchy;
- text capacity or readability;
- chart or data presentation;
- asset use;
- background or main visual;
- color and contrast;
- style consistency;
- cross-page rhythm;
- material repetition;
- composition or focal point.

An annotation writes a typed issue with a stable id, target page and version,
normalized region geometry, before Hash, desired outcome, severity, and
resolution state.

Unmarked regions are preserved by default.

Whole-page regeneration is available only as an explicit user-selected repair
when local repair cannot resolve the issue.

## Automatic Layered Repair Routing

The repair router separates deterministic and generative work.

Deterministic repair handles:

- real text and line breaks;
- numbers, units, chart labels, and citations;
- Logos and approved assets;
- region sizes, ordering, spacing, and alignment;
- crop, masks, and composition rules;
- deterministic charts and diagrams.

Image-provider repair handles:

- background;
- primary visual content;
- subject position;
- generated texture;
- non-text atmosphere and visual motifs.

Provider repair receives the current visual layer, issue regions, preserved
regions, editable regions, and the approved composition constraints.

Cross-layer issues may trigger both routes, but every changed layer remains
separately hashed. Repair cannot silently replace unaffected layers.

## Bounded Automatic Repair

Each page may receive at most two complete automatic repair rounds after the
initial preview.

Both deterministic and generative changes count toward the round limit.
Transport retries for Provider timeouts or transient protocol failures are
tracked separately and do not count as design repair rounds.

Every repair round:

- starts from a concrete Issue list;
- declares preserved and editable regions;
- produces a new immutable version;
- reruns page and deck validation;
- compares passed and failed metrics with the previous version;
- rejects a candidate that regresses an already passing critical metric;
- records Provider, model, Profile, request, response, tools, hashes, cost, and
  issue resolution.

After two rounds, unresolved Issues stop for user action. The workflow cannot
continue automatically or consume unbounded generation attempts.

## Version Retention And Recommendation

The initial version and both repair versions remain available.

The review surface shows:

- before and after;
- resolved and newly introduced Issues;
- technical and aesthetic scores;
- changed regions and layers;
- Provider and deterministic operations;
- cost and elapsed time.

The system recommends one version based on current validation and quality
scores. Recommendation is not approval.

The user selects the page version. Unselected versions remain audit artifacts
but cannot enter the layout lock.

## Page-Specification Amendments

Flow 05 cannot freely change approved page content.

The current review surface may propose a page-spec amendment for:

- spelling;
- punctuation;
- line breaks;
- typographic normalization;
- wording compression that preserves meaning, Claims, data, audience intent,
  narrative role, and material assignment.

Every amendment:

- records before and after copy;
- states why layout fit requires it;
- reruns Flow 04 page-spec validation;
- updates the affected page Hash;
- refreshes the whole-deck `page-spec-lock.json`;
- invalidates dependent layout versions.

The following changes must return to Flow 04:

- core conclusion;
- factual meaning;
- Claim selection;
- data value, definition, or dataset;
- material or asset assignment;
- narrative role;
- page order or section structure;
- speaking-time or page-budget change.

An unvalidated amendment cannot enter a layout preview or layout lock.

## Issue-Zero Gate

Flow 05 distinguishes:

- **Issue**: a reproducible problem that must be fixed;
- **Suggestion**: a non-blocking optional aesthetic improvement.

Blocking Issues include:

- missing, stale, or mismatched locks;
- missing page or selected version;
- text overflow, clipping, collision, or unreadability;
- incorrect or missing data, chart labels, citations, or Logos;
- missing or unauthorized assets;
- broken safe areas or aspect ratio;
- severe contrast or visual hierarchy failure;
- style-lock violation;
- cross-page rhythm or density failure;
- unresolved annotation;
- Provider placeholder;
- broken layer or composition Hash;
- stale page-spec amendment;
- failed page generation or validation.

Every Issue must be resolved. Flow 05 does not support
`accepted-with-warning` for a blocking Issue.

Suggestions do not block and are not counted as hidden Issues.

## Partial Progress And Failure Handling

Page work is independent and incrementally durable.

When one page fails:

- successful pages continue;
- the failed page records stage, category, error, retryability, attempts, and
  last valid version;
- transient Provider failures use bounded technical retries;
- deterministic or validation failures stop that page for repair;
- unrelated pages continue in bounded parallel;
- resume processes only missing, failed, stale, or invalidated pages.

The complete layout lock remains blocked until every page succeeds and the
Issue count is zero.

The workflow never silently substitutes a different preview mode for a failed
page.

## Provider-Unavailable Fallback

When the image Provider is unavailable, Flow 05 may continue to build:

- real text and data layers;
- deterministic charts and diagrams;
- approved Logo and asset layers;
- composition recipes;
- an explicit visual-layer placeholder with the failure reason.

The placeholder preview supports content and geometry review only.

A placeholder:

- is visibly labeled;
- records Provider state and retry path;
- cannot satisfy the three-page calibration;
- cannot be selected for final layout approval;
- cannot enter `layout-lock.json`.

The workflow does not treat a placeholder as a completed visual preview.

## Whole-Deck Approval

Page decisions are incremental, but approval is deck-wide.

Each page may be:

- `pending`;
- `generating`;
- `repairing`;
- `needs-change`;
- `ready`;
- `failed`.

There is no `accepted-with-warning` final state.

`layout-lock.json` is written only when:

- `layout-smoke-approval.json` is current and approved;
- every page has one explicitly selected `ready` version;
- every page has a real visual layer;
- every page and deck Issue count is zero;
- every content layer matches the current page-spec lock;
- all data, charts, Logos, assets, and permissions validate;
- all selected compositions match the current style lock;
- whole-deck style, sequence, density, rhythm, and repetition checks pass;
- the user explicitly approves the complete deck.

## Reproducible Layered Layout Lock

The lock records deck-wide and per-page state.

Deck-wide state includes:

- upstream lock hashes;
- layout-smoke approval Hash;
- page sequence;
- shared style and typography references;
- renderer, compositor, and validation versions;
- whole-deck rhythm and diagnostic Hash;
- explicit approval record.

Per-page state includes:

- stable `page_id` and current order;
- current page-spec Hash;
- selected preview version;
- visual-layer path and Hash;
- content-layer path and Hash;
- composition-recipe path and Hash;
- approved asset and dataset hashes;
- region geometry, stack order, crop, mask, and focal-point rules;
- Provider, model, Profile, request, and actual dimensions;
- annotation and repair history Hash;
- final flattened preview path and Hash;
- zero-Issue status.

The selected flattened preview proves what the user saw. The layered recipe
allows Flow 06 to preserve and reconstruct the approved
composition.

Image existence or manifest existence cannot replace the lock.

## Resume And Targeted Invalidation

Resume validates:

- upstream locks;
- three-page calibration approval;
- per-page requests and responses;
- layer and composition hashes;
- page-spec amendments;
- selected versions;
- Issue and annotation state;
- deck diagnostics;
- layout lock.

Invalidation rules include:

- style-lock or shared composition-system change invalidates calibration and
  all pages;
- page-spec change invalidates only the affected page unless it changes order
  or deck-level narrative;
- page order change returns to Flow 04;
- asset, dataset, or permission change invalidates dependent pages;
- visual-layer change invalidates the selected composite for that page;
- content-layer or recipe change invalidates the composite but may reuse an
  unchanged visual layer;
- renderer or compositor version change invalidates affected composites and
  the layout lock;
- annotation or Issue change invalidates the affected selected page state;
- Provider model change matters only when the visual layer is regenerated;
- three-page calibration changes invalidate the full-deck generation gate.

Unchanged, hash-valid pages and layers are reused.

## State Model

```text
validating_inputs
  -> generating_layout_calibration
  -> layout_calibration_review
  -> layout_calibration_approved
  -> generating_full_deck
  -> page_validation
  -> automatic_repair_round_1 (conditional)
  -> automatic_repair_round_2 (conditional)
  -> layout_review
  -> page_spec_amendment (conditional)
  -> whole_deck_validation
  -> layout_locked
```

Mandatory user stops:

1. approve the three-page low-quality layout calibration;
2. approve the complete zero-Issue deck and `layout-lock.json`.

## Artifacts

```text
${RUN_DIR}/imagegen/layout/
  smoke/
    slide-{page_id}.png
    layout-smoke-manifest.json
    layout-smoke-approval.json
  visual-layers/
    slide-{page_id}/version-{nn}.png
  content-layers/
    slide-{page_id}/version-{nn}.svg
  recipes/
    slide-{page_id}/version-{nn}.json
  composites/
    slide-{page_id}/version-{nn}.png
  thumbnails/
    slide-{page_id}.png
  layout-preview-manifest.json
  layout-annotations.json
  layout-issues.json
  layout-versions.json
  page-spec-amendments.json
  layout-diagnostics.json
  layout-workflow-state.json
  layout-review.html
  layout-review-snapshot.html
  layout-lock.json
```

Flow 06 may start only from a current, explicitly
approved, zero-Issue `layout-lock.json`.
