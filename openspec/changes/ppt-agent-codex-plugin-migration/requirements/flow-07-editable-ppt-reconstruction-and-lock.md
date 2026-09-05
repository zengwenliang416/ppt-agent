# Flow 07 Decision: Editable PPT Reconstruction And Lock

## Status

- Decision state: confirmed
- Confirmed by: user
- Confirmed at: 2026-08-30
- Parent change: `ppt-agent-codex-plugin-migration`
- Scope: seventh plugin workflow only

This record confirms the migration and adaptation of
`ningzimu/image-to-editable-ppt-skill` into the plugin-owned
`skills/ppt-slide` Skill. It does not approve the later final delivery,
installation, release, archive, development, or implementation stages.

## Purpose And Boundary

Flow 07 converts the current, explicitly approved page specifications,
composition layers, assets, and highest-quality page images into one
object-level editable PowerPoint deck.

It consumes:

- `narrative/page-spec-lock.json`;
- `imagegen/layout/layout-lock.json`;
- `imagegen/final/final-image-lock.json`;
- every selected page version, layer, recipe, asset, dataset, font decision,
  permission, and provenance record referenced by those locks.

It produces:

- one independently rebuildable page Manifest per page;
- one validated single-page PPTX and preview per page;
- one final object-level editable PPTX;
- page and deck validation evidence;
- a review surface and immutable review snapshot;
- `editable-ppt-lock.json`.

Flow 07 does not:

- change the approved narrative, copy, data, page order, or layout;
- create new style directions or freely redesign pages;
- regenerate final page images;
- retain the upstream Skill's general image, PDF, or scanned-PPT routing;
- introduce a second image-generation backend;
- treat a full-slide raster with editable text overlays as editable
  reconstruction;
- perform the later final delivery, marketplace installation, or release.

## Source Migration Baseline

The migration baseline is:

- source repository:
  `https://github.com/ningzimu/image-to-editable-ppt-skill`;
- pinned source commit:
  `fb869763127fd31ba7288d905671ffc4ea542f60`;
- source commit time: `2026-07-28T15:00:28+08:00`;
- source license: MIT.

The plugin MUST preserve the MIT license and a machine-readable source notice
containing the source repository, pinned commit, migration date, and a summary
of plugin-specific changes.

The source is adapted rather than copied unchanged. The migration retains:

- the self-contained `editppt` CLI;
- page-local worker ownership;
- `prepare -> run next -> dispatch/local -> record -> finalize`;
- page-level `manifest.json` as the authoritative build source;
- page-local validation and deterministic final assembly;
- active dispatch leases, reset rules, partial progress, and resume;
- native text, shape, image, formula, notes, and package validation support.

The migration removes or replaces:

- general visual-slide conversion triggers;
- arbitrary image, PDF, and image-based PPT intake as a public Skill route;
- the independent Codex OAuth and OpenAI-compatible image backend;
- direct reads of `~/.codex/auth.json` and `~/.editppt/config.yaml`;
- OCR-first content reconstruction when approved structured content exists;
- upstream warning semantics that can hide a blocking editability failure.

## Skill Identity And Yao Governed Boundary

The locked target identity is:

```text
/Volumes/zwl/open_sources/ppt-agent/skills/ppt-slide
```

The Skill name is `ppt-slide`. It is an internal Flow 07 role Skill invoked by
the lead `ppt` Skill after a valid `final-image-lock.json`; it is not a generic
image-to-PPT converter.

`ppt-slide` MUST be migrated and optimized through:

```text
/Users/wenliang_zeng/.codex/skills/yao-meta-skill/SKILL.md
```

using Governed mode. The Yao engine is read-only. The target path, Skill
identity, allowed write root, pinned upstream commit, command policy, and
rollback boundary MUST be recorded before any writer runs.

The Governed package MUST:

- keep `SKILL.md` within the initial-load budget;
- move detailed contracts and decision trees into `references/`;
- keep deterministic preparation, Manifest, validation, packaging, and
  migration behavior in scripts or the bundled CLI;
- include Skill IR, compiler output, positive triggers, negative triggers,
  near-neighbor triggers, and at least five output evals;
- include lifecycle ownership and `review_cadence: per-release`;
- include a `trust report`;
- include `reports/output_quality_scorecard.md`;
- include package, install, upgrade, drift, waiver, conformance, Atlas, and
  Review Studio evidence;
- label unavailable telemetry, benchmark, approval, provider, or real-run
  evidence as `missing evidence`;
- preserve the literal labels `file-backed fixture`, `input_files`,
  `output contract`, and `rollback boundary`.

## Required Inputs And Authority Order

Flow 07 requires current, approved, hash-valid inputs:

- `research-lock.json`;
- `requirements-lock.json`;
- `style-lock.json`;
- `materials/material-freeze.json`;
- `narrative/narrative-lock.json`;
- `narrative/page-spec-lock.json`;
- `imagegen/layout/layout-lock.json`;
- `imagegen/final/final-image-lock.json`;
- every selected native and standard-4K image referenced by the final lock;
- every layout visual layer, exact-content layer, composition recipe, asset,
  dataset, permission, and font decision needed to reconstruct the page.

The authority order is:

1. approved structured page content, datasets, speaker guidance, and asset
   assignments from `page-spec-lock.json`;
2. geometry, layers, crop, masks, and composition from `layout-lock.json`;
3. selected final image versions and visual appearance from
   `final-image-lock.json`;
4. deterministic source assets and data-pack records;
5. OCR or visual inference only for validation or a specifically recorded
   missing field.

OCR MUST NOT override approved copy, values, labels, citations, or data. A
conflict between the image and an approved structured lock is a blocking
Issue and routes to the owning upstream flow rather than silently selecting one
value.

Missing, stale, failed, placeholder-backed, Issue-bearing, unapproved, or
Hash-mismatched inputs block Flow 07.

## PPT Agent Prepare Adapter

The migrated CLI adds a PPT Agent preparation profile that consumes the locked
Flow 07 inputs rather than treating the 4K images as an unstructured deck.

Preparation MUST:

- validate every upstream lock and referenced file;
- preserve stable `page_id` values and approved page order;
- copy or reference the exact selected final image for each page;
- populate exact text, data, layout, asset, font, notes, and provenance hints
  from approved structured artifacts;
- generate `deck_manifest.json`, `page_jobs.json`, `notes_manifest.json`,
  `run_state.json`, and one `page_request.json` per page;
- preserve upstream Hashes and include one deterministic reconstruction request
  Hash per page;
- record the source migration version, bundled CLI version, renderer version,
  and package version;
- write state only through CLI commands and atomic file operations.

The PPT Agent adapter MUST feed the existing `editppt` state machine. It MUST
NOT introduce a second page-job ledger, duplicate page Manifest, or parallel
handoff/result Manifest layer.

## Page Reconstruction Contract

Each page reconstructor owns exactly one page directory. Multi-page decks use
bounded page workers; a single-page deck may use the lead task only after a
recorded local dispatch claim.

Every page MUST produce:

```text
pages/<page_id>/
  source.png
  page_request.json
  worker-prompt.md
  manifest.json
  page.pptx
  preview.png
  split-assets-contact.png
  validation.json
  page_result.json
  assets/
```

`manifest.json` is the only page build authority. `page.pptx` and
`preview.png` MUST be deterministically built from that Manifest. Custom
page-local PowerPoint code that cannot be reproduced from the Manifest is
forbidden.

`editppt run record` MUST reject a page when:

- `validation.json` does not contain top-level `passed: true`;
- required positioned objects are missing source coordinates;
- the Manifest cannot independently rebuild the page;
- required assets or fonts are missing without an approved substitution;
- exact text or data differs from the structured locks;
- the page uses the selected full-slide image as a flattened background;
- a blocking editability or provenance Issue remains.

`editppt run finalize` MUST rebuild the deck from recorded page Manifests in
approved page order and validate the final PPTX independently.

## Object-Level Editability Contract

The following elements MUST be native editable PowerPoint objects when their
approved structured inputs exist:

- titles, body copy, labels, captions, citations, footers, and page numbers;
- rectangles, circles, lines, arrows, connectors, and other simple geometry;
- tables with structured rows and columns;
- charts with a valid `dataset_id` and supported chart semantics;
- process, timeline, comparison, and framework structures represented by
  supported native shapes and connectors;
- formulas supported by the bundled formula renderer;
- speaker notes derived from approved structured guidance.

The following elements MAY remain independent bitmap objects:

- photographs;
- complex illustrations;
- painterly or textured backgrounds;
- complex icons or decorative marks that cannot be truthfully reconstructed as
  native geometry;
- visual effects that have no stable editable PowerPoint equivalent.

Every bitmap object MUST:

- be independently selectable, movable, scalable, replaceable, and removable;
- have an explicit page role and positioned bounding box;
- preserve source path, input Hash, output Hash, crop, mask, and upstream
  permission/provenance;
- avoid embedding unrelated page content in the same asset;
- not contain editable text, data, Logo, or simple shape content that should
  have been reconstructed natively.

Low-confidence table, chart, formula, or structured-region fallback to a bitmap
is a blocking Issue when the required structured input exists. If no structured
input exists, the decision and limitation MUST be explicit and user-approved
before the page can lock.

## Image And Asset Policy

Flow 07 MUST reuse approved assets and layers from Flow 05 and Flow 06.

The migrated Skill MUST NOT:

- generate or edit new images through its own backend;
- read Codex OAuth files or private image-provider configuration;
- call an external image Provider directly;
- reconstruct a page by prompting a model to create a clean background or
  asset sheet when equivalent approved layers already exist.

If an essential independent asset is absent, corrupt, unauthorized, or cannot
be separated from an approved layer, the page becomes blocked and routes:

- to Flow 05 for composition-layer or asset separation changes;
- to Flow 06 for selected final-image or highest-quality visual repair;
- to Flow 04 when the required content, data, asset assignment, or page
  structure changes.

Flow 07 cannot hide an upstream missing asset with a newly generated
approximation.

## OCR, Fonts, And Text Fidelity

OCR is optional validation evidence, not the primary content source.

It MAY:

- compare rendered text regions against the final image;
- detect accidental omissions, line-wrap drift, or unexpected raster text;
- provide a candidate for a field absent from structured artifacts;
- support source-pixel measurement and geometry validation.

It MUST NOT:

- replace approved copy or data;
- require a remote OCR service when structured content is complete;
- upload confidential content without explicit permission;
- persist OCR tokens or credentials.

Font handling MUST record:

- requested font family and style;
- resolved local font;
- substitution reason;
- metrics or geometry impact;
- license and embedding decision when applicable.

A font substitution that materially changes wrapping, hierarchy, geometry, or
visual fidelity creates a blocking Issue.

## Worker Concurrency, Failure, And Resume

The bundled `editppt` state machine remains the durable execution authority:

- `pending`;
- `dispatched`;
- `recorded`;
- `accepted` or `complete`.

Dispatch is an active lease. A page MUST NOT be reset only because it is slow.
Reset requires terminal worker evidence, explicit cancellation, repeated lost
reachability with no page-local progress, or an approved rework of a recorded
page.

Successful pages remain valid when another page fails. Resume processes only
pages whose reconstruction request Hash is missing, failed, stale,
invalidated, changed, or mismatched.

Re-dispatch MUST follow a recorded diagnosis or changed input, tool,
configuration, or implementation. Repeating an identical failed request is
forbidden.

## Validation And Review

Flow 07 applies three independent gate layers.

### Deterministic Gate

Checks include:

- upstream lock validity and Hash linkage;
- exact copy, values, labels, citations, and notes;
- page order and stable page ids;
- native object counts and expected object roles;
- shape, table, chart, formula, image, and notes structure;
- positioned coordinates and safe areas;
- font availability, substitution, and text overflow;
- asset existence, permission, provenance, crop, mask, and Hashes;
- Manifest rebuild independence;
- PPTX ZIP/package, relationship, media, and slide-count integrity;
- rejection of a full-slide raster plus editable overlay pattern.

### Visual Gate

Checks compare each reconstructed preview with the selected final image for:

- geometry and major alignment;
- typography hierarchy and wrapping;
- color and contrast;
- image crop and focal position;
- chart, table, Logo, citation, and asset placement;
- missing, duplicated, malformed, or unexpectedly flattened content;
- page-level and whole-deck continuity.

### User Gate

The user reviews:

- page status and selected preview;
- source final image versus reconstructed page;
- structural editability summary;
- native versus bitmap object inventory;
- text, data, font, asset, and provenance differences;
- blocking Issues and optional Suggestions;
- final deck validation.

The review surface is local, light-only, responsive, and read-oriented. It MAY
reuse the generic localhost controlled-review transport for page selection and
explicit approval, but browser state, HTML existence, screenshots, or
collaboration messages cannot satisfy the lock.

## Issue And Suggestion Policy

Flow 07 distinguishes:

- `Issue`: a reproducible failure of content, structure, editability,
  provenance, permission, geometry, package integrity, or required fidelity;
- `Suggestion`: an optional improvement that does not violate the approved
  contract.

Every Issue MUST be resolved before page record, finalization, or whole-deck
locking. `accepted-with-warning` is not a valid completion state.

An expected capability boundary, such as a photograph remaining a separately
editable bitmap object, is not an Issue when it satisfies the declared
editability contract and provenance requirements.

## Invalidation And Upstream Routing

Flow 07 uses dependency-scoped invalidation:

- copy, data, Claim, speaker guidance, asset assignment, page order, or page
  structure changes return to Flow 04 and invalidate affected Flow 05, Flow 06,
  and Flow 07 artifacts;
- layout geometry, layer, crop, mask, or composition changes return to Flow 05
  and invalidate affected Flow 06 and Flow 07 pages;
- final visual version or highest-quality visual changes return to Flow 06 and
  invalidate affected Flow 07 pages;
- page-local font, native shape, Manifest, or supported reconstruction changes
  invalidate only the affected Flow 07 page;
- shared CLI, renderer, validator, font-policy, or Manifest-schema changes
  invalidate all dependent Flow 07 pages.

The final lock MUST name every upstream Hash and the exact page reconstruction
request Hashes it covers.

## Editable PPT Lock

Explicit whole-deck user approval writes `editable-ppt-lock.json`.

The lock MUST include:

- schema version and run id;
- source repository, pinned source commit, migration version, plugin version,
  Skill version, bundled CLI version, renderer version, and validator version;
- every upstream lock path and Hash;
- approved page order and stable page ids;
- per-page reconstruction request Hash;
- per-page Manifest, PPTX, preview, validation, and result paths and Hashes;
- per-page native text, shape, table, chart, formula, image, and notes counts;
- per-page bitmap capability boundaries and provenance;
- font resolutions and substitutions;
- Issues and Suggestions;
- final deck path and Hash;
- final validation path and Hash;
- explicit zero-Issue state;
- explicit user approval, time, and approved deck Hash.

Only the final PPTX and page artifacts selected by the current lock may enter
the next workflow.

## Flow 07 State

```text
validating_editable_inputs
  -> preparing_editppt_run
  -> dispatching_pages
  -> reconstructing_pages
  -> page_validation
  -> recording_pages
  -> finalizing_editable_deck
  -> whole_deck_validation
  -> editable_ppt_review
  -> editable_ppt_locked
```

Failed pages retain a concrete failure category, stage, attempt, last valid
artifact, request Hash, retryability, and next action. The deck cannot finalize
or lock while any page is incomplete or Issue-bearing.

## Flow 07 Artifacts

```text
${RUN_DIR}/editable-ppt/
  source-provenance.json
  deck_manifest.json
  page_jobs.json
  run_state.json
  notes_manifest.json
  pages/<page_id>/
    source.png
    page_request.json
    worker-prompt.md
    manifest.json
    page.pptx
    preview.png
    split-assets-contact.png
    validation.json
    page_result.json
    assets/
  final/
    deck.editable.pptx
    validation.json
    run_summary.json
  editable-ppt-issues.json
  editable-ppt-suggestions.json
  editable-ppt-review.html
  editable-ppt-review-snapshot.html
  editable-ppt-lock.json
```

## Acceptance Summary

Flow 07 is complete only when:

- the migrated `ppt-slide` package satisfies the Yao Governed gates;
- every required upstream lock and file is current and hash-valid;
- every page is recorded from an independently rebuildable Manifest;
- exact content and data match approved structured artifacts;
- required native-editable objects are native;
- every bitmap object is independent and provenance-backed;
- no full-slide flattened fallback exists;
- every page and the final PPTX pass deterministic and visual validation;
- every blocking Issue is resolved;
- the user explicitly approves the final editable deck;
- `editable-ppt-lock.json` validates against all selected artifacts and Hashes.

The owning SpecNav Requirements and later Prototype contracts remain blocked
until every remaining plugin workflow is discussed and all
`unresolved_gaps` are empty.
