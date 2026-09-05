# Flow 06 Decision: Highest-Quality Page Images And Final Image Lock

## Status

- Decision state: confirmed
- Confirmed by: user
- Confirmed at: 2026-08-30
- Parent change: `ppt-agent-codex-plugin-migration`
- Scope: sixth plugin workflow only

This record confirms the complete highest-quality page-image workflow. It does
not approve the user's later `ppt-slide` processing method, final SVG or PPTX
construction, final delivery, development, or implementation.

## Purpose And Boundary

Flow 06 converts approved presentation intent and layout into one selected
highest-quality image for every page.

It consumes the current:

- `style-lock.json`;
- `narrative/page-spec-lock.json`;
- `imagegen/layout/layout-lock.json`;
- selected low-quality layout-preview versions;
- referenced assets, datasets, Claims, permissions, and composition recipes.

Flow 06 owns:

- per-page render-mode planning;
- highest-quality Provider rendering;
- deterministic exact-content composition where required;
- three-page highest-quality calibration;
- Provider/model/Profile locking after calibration;
- native-output preservation and deterministic 4K derivatives;
- page validation, Issues, Suggestions, versions, repair, cost, and timing;
- partial failure, bounded retry, targeted resume, and invalidation;
- explicit whole-deck image approval and `final-image-lock.json`.

Flow 06 does not:

- change the approved narrative;
- freely redesign the approved layout;
- invoke or define the user's later `ppt-slide` processing method;
- create SVG, PPTX, speaker notes, or final delivery artifacts.

## Required Inputs

Flow 06 requires current, approved, hash-valid inputs:

- `research-lock.json`;
- `requirements-lock.json`;
- `style-lock.json`;
- `materials/material-freeze.json`;
- `narrative/narrative-lock.json`;
- `narrative/page-spec-lock.json`;
- `imagegen/layout/layout-lock.json`;
- every selected Flow 05 visual layer, exact-content layer, composition recipe,
  flattened preview, dataset, asset, and permission referenced by the lock.

Missing, stale, incomplete, failed, placeholder-backed, Issue-bearing, or Hash-
mismatched upstream inputs block Flow 06.

The existence of page specifications, layout previews, final image files,
review HTML, browser state, screenshots, or legacy approval fields cannot
replace the current locks.

## Ownership

`ppt-imagegen` owns Flow 06 through the `final-render` profile.

It owns:

- render-mode planning;
- Provider request construction and response decoding;
- highest-quality page rendering;
- exact-content composition for `visual-layer` pages;
- controlled full-slide validation for eligible pages;
- page request hashes;
- native and standard-4K asset production;
- issue detection and repair inputs;
- immutable version history;
- calibration inputs;
- cost and timing accounting;
- page-scoped failure, resume, and invalidation state;
- `final-image-lock.json` inputs.

Deterministic scripts own:

- render-mode plan validation;
- exact copy, data, chart, Logo, citation, and approved-asset placement;
- geometry and layout-drift comparison;
- native dimension and Hash detection;
- deterministic 4K upscaling;
- page and deck diagnostics;
- immutable version and request-hash validation;
- Issue-zero and final-lock validation.

The lead `ppt` Skill owns:

- the calibration review session;
- page-version selection;
- the three-page calibration Hard Stop;
- the final whole-deck image approval;
- approval writes in `final-calibration-approval.json` and
  `final-image-lock.json`;
- amendment routing back to Flow 04 or Flow 05.

`ppt-slide` is not invoked by Flow 06.

## Per-Page Mixed Render Mode

Flow 06 uses one explicit render mode per page.

### Visual-Layer Mode

`visual-layer` is the default for:

- content-heavy pages;
- data and chart pages;
- comparison, process, timeline, and framework pages;
- pages with exact Logos, quotations, citations, or labels;
- pages whose text or quantitative truth must remain deterministic.

The Provider generates only the highest-quality visual layer. Deterministic
rendering places the approved exact content using the current layout recipe.

### Full-Slide Mode

`full-slide` may be used for low-text visual pages such as:

- cover pages;
- section dividers;
- visual interludes;
- closing pages.

It is allowed only when exact-content risk remains within the approved
validation policy. Any required exact Logo, title, legal line, or citation may
still be overlaid deterministically.

### Render-Mode Plan

Before calibration, the workflow writes `render-mode-plan.json`.

For each page it records:

- stable `page_id`;
- selected mode and rationale;
- exact-content risk;
- deterministic overlay requirements;
- Provider reference inputs;
- approved composition recipe;
- preserved and editable regions;
- validation profile;
- request dependencies and Hashes.

The user may change a page's mode before highest-quality calibration approval.
Changing any calibrated page's mode, or changing a shared mode policy after
calibration approval, invalidates the calibration.

## Layout Preservation And Controlled Refinement

Flow 06 treats `layout-lock.json` as the composition authority.

It must preserve:

- page content and narrative role;
- region structure and order;
- major geometry and alignment;
- safe areas;
- primary visual position and focal relationship;
- chart, Logo, citation, and asset placement;
- intended density, hierarchy, and visual weight.

It may refine:

- detail;
- lighting;
- materials;
- texture;
- edge quality;
- controlled crop;
- visual realism or illustration fidelity;
- other page-local aesthetic detail that does not change the approved
  composition.

The workflow may not freely move regions, replace the composition, change the
content hierarchy, or reinterpret the page as a new design.

Layout comparison records allowed tolerances by page and region. Exceeding
those tolerances creates a blocking layout-drift Issue.

## Three-Page Highest-Quality Calibration

Before generating the remaining pages, Flow 06 renders:

1. the cover page;
2. one representative content page;
3. the most complex page.

The calibration set uses the current render-mode plan and includes both
rendering modes when the deck uses both modes.

Calibration validates:

- preservation of the approved layout;
- final model detail and fidelity;
- exact content and data;
- composition and safe regions;
- charts, Logos, citations, and approved assets;
- visual-layer and deterministic-layer integration;
- cross-page style continuity;
- native dimensions and standard 4K derivation;
- Provider/model/Profile behavior;
- cost and elapsed-time assumptions.

Each calibration page must independently reach `ready` with zero blocking
Issues and one selected version.

After all three pages are ready, the workflow performs one batch Hard Stop.
Explicit user approval writes `final-calibration-approval.json`.

Remaining pages cannot start before that approval.

## Provider, Model, And Profile Lock

Calibration approval locks:

- Provider;
- model;
- `final-render` Profile;
- endpoint behavior relevant to generation;
- render-mode plan Hash;
- quality and aspect-ratio parameters;
- reference-image policy;
- seed or reproducibility controls when supported;
- requested dimensions;
- actual decoded dimensions observed during calibration;
- deterministic renderer and compositor versions.

The workflow cannot silently change Provider, model, Profile, or material
generation parameters.

If the Provider configuration must change after calibration, the workflow
invalidates `final-calibration-approval.json` and repeats the complete
three-page calibration.

## Native Output And Standard 4K Derivative

The Provider's highest supported native 16:9 output is preserved unchanged.

For every selected version, the workflow records:

- requested dimensions;
- decoded native dimensions;
- native path and Hash;
- native quality claim;
- standard delivery path and Hash;
- deterministic upscaling tool, version, parameters, and input Hash when used.

An image is labeled `NATIVE_4K` only when its decoded dimensions are exactly
`3840x2160`.

When the native output is not `3840x2160`, the workflow generates a separate
deterministic `3840x2160` derivative labeled `UPSCALED_4K`.

The native output remains the source of truth for future repair. Repeated
repair or enhancement must not start from the upscaled derivative.

The standard downstream image is always `3840x2160`:

- use the native file when it is `NATIVE_4K`;
- otherwise use the explicitly labeled `UPSCALED_4K` derivative.

`final-image-lock.json` retains both the native source and the selected
standard 4K derivative.

## Page Generation And Request Hashes

Each page has a deterministic request Hash covering:

- upstream lock Hashes;
- stable page id and page-spec Hash;
- selected Flow 05 layout version and recipe Hash;
- render-mode plan entry;
- Provider, model, Profile, and locked parameters;
- referenced image, asset, dataset, and permission Hashes;
- exact-content layer inputs;
- prompt and negative-constraint Hashes;
- renderer, compositor, validator, and upscaler versions.

Generation is page-scoped and incremental.

A matching selected, approved, and Hash-valid page may be reused. A missing,
failed, stale, invalidated, or Hash-mismatched page must be regenerated or
repaired.

## Quality Gates

Flow 06 uses three independent gate layers.

### Deterministic Gate

The deterministic gate validates:

- exact visible copy;
- values, units, chart labels, and dataset lineage;
- Logos, citations, and approved assets;
- upstream locks and permissions;
- file existence, format, dimensions, and Hashes;
- request and version linkage;
- native and standard 4K provenance.

### Visual Gate

The visual gate checks:

- layout drift;
- blur, noise, banding, artifacts, and compression;
- pseudo-text;
- malformed objects, people, hands, charts, or icons;
- unintended crop or safe-area violations;
- broken layer integration;
- page-local style mismatch;
- whole-deck style, lighting, material, and visual-language continuity.

### User Gate

The user:

- selects one version for each page;
- approves the complete three-page calibration;
- approves the complete final-image deck.

Automatic checks may create Issues or Suggestions. They cannot write approval.

## Issues, Suggestions, And Page Readiness

Flow 06 distinguishes:

- blocking `Issue`;
- non-blocking `Suggestion`.

Blocking Issues include:

- wrong or missing exact content;
- wrong data, Logo, citation, or asset;
- stale or missing upstream locks;
- layout drift outside tolerance;
- invalid dimensions or Hashes;
- missing native source or standard 4K derivative;
- pseudo-text or malformed important visual content;
- unacceptable crop, blur, noise, or artifacts;
- cross-page style discontinuity;
- unresolved annotation;
- Provider placeholder;
- failed or missing page.

Every blocking Issue must be resolved. Flow 06 does not support
`accepted-with-warning`.

A page reaches `ready` only when:

- all deterministic and visual checks pass;
- every Issue is resolved;
- one version is explicitly selected;
- its native and standard 4K files are valid;
- all request, version, upstream, and output Hashes match.

Suggestions may remain and are recorded in the final lock.

## Initial Generation And Repair

The first generated version is immutable.

When it contains blocking Issues, the workflow automatically performs one
targeted repair round.

The first repair:

- starts from concrete Issues;
- uses the native source version;
- preserves unaffected regions;
- changes only declared editable regions or deterministic layers;
- retains the approved composition;
- writes a new immutable version;
- reruns page and deck diagnostics.

If Issues remain after the first repair, the workflow shows:

- remaining Issues;
- proposed modification scope;
- preserved and editable regions;
- expected cost and time;
- layout and style drift risk.

The second repair requires explicit user approval.

After the second repair, unresolved Issues stop automatic processing. The page
cannot become ready or enter the final image lock.

Provider transport retries are bounded and tracked separately from the two
design-repair rounds.

## Version History

For every page, the workflow preserves:

- initial version;
- first repair version when executed;
- second repair version when approved and executed;
- native file and standard 4K derivative for each version;
- request and response metadata;
- before/after region differences;
- resolved, remaining, and introduced Issues;
- Suggestions;
- deterministic and visual diagnostics;
- changed layers and Provider/tool operations;
- cost, elapsed time, and retry counts;
- every input and output Hash.

The system may recommend a version. Recommendation cannot select or approve it.

## Content Amendments

Flow 06 may propose only meaning-preserving amendments:

- spelling;
- punctuation;
- line breaks;
- typography normalization;
- copy compression that does not change meaning.

An amendment must:

1. update the canonical page specification;
2. rerun Flow 04 validation;
3. refresh the whole-deck `page-spec-lock.json`;
4. rerun affected Flow 05 layout validation;
5. refresh `layout-lock.json` for affected pages;
6. invalidate and regenerate only dependent Flow 06 pages.

Changes to facts, data, conclusions, Claims, assets, material assignment,
narrative role, page order, structure, speaking time, or page budget return to
Flow 04 and Flow 05.

## Partial Failure And Resume

Successful pages remain valid when another page fails.

Each failed page records:

- failure category and message;
- failed stage;
- retryability;
- transport attempts;
- design-repair round;
- last valid version;
- input and request Hashes;
- next safe action.

Resume processes only pages that are:

- missing;
- failed;
- stale;
- invalidated;
- affected by an upstream change;
- affected by a configuration change;
- Hash-mismatched.

Any failed, missing, stale, placeholder-backed, or Issue-bearing page blocks
Flow 06 completion.

## Provider Unavailable

When the image Provider is unavailable:

- affected pages pause;
- successful pages remain valid;
- the workflow may show the deterministic content layer and an explicit visual
  placeholder;
- the placeholder is labeled incomplete;
- the placeholder cannot become `ready`;
- the placeholder cannot satisfy calibration;
- the placeholder cannot enter `final-image-lock.json`.

When the Provider recovers, resume processes only affected pages.

Changing Provider or model instead of waiting requires a new three-page
calibration.

## Review Surface

Flow 06 reuses the generic localhost-only review transport confirmed in Flow
04 and Flow 05.

It uses a separate Flow 06 operation schema and durable state.

The review surface provides:

- gallery view;
- filmstrip view;
- presentation view;
- native-resolution zoom;
- low-quality versus highest-quality comparison;
- version-difference view;
- bounded region annotation;
- page status, request Hash, native dimensions, standard 4K status, cost,
  elapsed time, Issues, Suggestions, and repair history.

All mutations use versioned allowlisted operations, server-side validation,
Run path isolation, stale-Hash rejection, and atomic writes.

Browser DOM, localStorage, screenshots, review HTML, and collaboration messages
are not approval authority.

## Budget And Concurrency

Before calibration and before the remaining batch, the workflow estimates:

- Provider calls;
- expected cost;
- repair reserve;
- deterministic rendering and upscaling cost;
- expected elapsed time;
- proposed concurrency.

The workflow uses budget-aware bounded concurrency inside the approved budget.

It pauses for approval when:

- projected cost exceeds the approved budget;
- Provider pricing materially changes;
- repair demand exceeds the reserve;
- retry cost becomes abnormal;
- the remaining estimate is no longer reliable.

Each page records actual Provider cost, deterministic processing cost, elapsed
time, retry count, and repair count.

The workflow cannot switch models merely to increase speed or reduce cost
without invalidating calibration.

## Final Whole-Deck Approval

After every page is `ready`, the workflow performs whole-deck validation for:

- page order and coverage;
- exact content and data;
- layout preservation;
- style, lighting, material, and visual-language continuity;
- repeated or inconsistent visuals;
- dimensions and 4K provenance;
- Issue-zero status;
- request, version, and lock Hash consistency;
- total cost and elapsed time.

The user then approves the complete final-image deck.

Approval writes `final-image-lock.json`.

## Final Image Lock

`final-image-lock.json` records:

- schema and workflow version;
- explicit whole-deck user approval;
- all upstream lock paths and Hashes;
- `render-mode-plan.json` path and Hash;
- calibration page ids, versions, diagnostics, and Hashes;
- `final-calibration-approval.json` path and Hash;
- Provider, model, Profile, and locked parameters;
- renderer, compositor, validator, and upscaler versions;
- page order;
- whole-deck diagnostics;
- total actual cost and elapsed time;
- zero-Issue state.

For every page it records:

- stable page id and page-spec Hash;
- selected Flow 05 layout version and recipe Hash;
- render mode;
- request Hash;
- selected Flow 06 version;
- native image path, dimensions, Hash, and `NATIVE_4K` status;
- standard `3840x2160` path, Hash, and `UPSCALED_4K` status;
- exact-content and Provider-layer Hashes where applicable;
- asset, dataset, Claim, permission, and reference Hashes;
- repair and transport retry history;
- deterministic and visual diagnostics;
- resolved Issues and retained Suggestions;
- page cost and elapsed time;
- explicit page-version selection;
- ready and zero-Issue status.

Downstream processing may read only the selected versions recorded in the
current final image lock.

## State And Invalidation

```text
validating_final_inputs
  -> planning_render_modes
  -> generating_final_calibration
  -> final_calibration_page_review
  -> final_calibration_batch_review
  -> final_calibration_approved
  -> generating_remaining_pages
  -> deterministic_and_visual_validation
  -> automatic_repair_round_1 (conditional)
  -> awaiting_repair_round_2_approval (conditional)
  -> repair_round_2 (conditional)
  -> page_selection
  -> whole_deck_final_validation
  -> final_image_review
  -> final_image_locked
```

Provider, model, Profile, shared render-mode policy, shared style, renderer,
compositor, validator, or upscaler changes invalidate calibration and all
dependent pages.

Page-spec, selected layout version, recipe, asset, dataset, permission,
reference, annotation, Issue, or page-local render-mode changes invalidate only
dependent pages unless they change the deck order, narrative, or shared system.

Narrative or order changes return to Flow 04 and Flow 05. Unchanged hash-valid
pages and native outputs are reused.

## Artifacts

```text
${RUN_DIR}/imagegen/final/
  render-mode-plan.json
  calibration/
    slide-{page_id}/version-{nn}.native.png
    slide-{page_id}/version-{nn}.3840x2160.png
    final-calibration-manifest.json
    final-calibration-approval.json
  pages/
    slide-{page_id}/
      version-{nn}.native.png
      version-{nn}.3840x2160.png
      version-{nn}.meta.json
  requests/
    slide-{page_id}/version-{nn}.request.json
  final-image-issues.json
  final-image-suggestions.json
  final-image-versions.json
  final-image-diagnostics.json
  final-image-costs.json
  final-image-workflow-state.json
  final-image-review.html
  final-image-review-snapshot.html
  final-image-lock.json
```

## Acceptance Summary

Flow 06 is complete only when:

- every required upstream lock is current;
- the render-mode plan is valid;
- the three-page highest-quality calibration is explicitly approved;
- Provider, model, Profile, and parameters remain calibration-consistent;
- every page has a selected immutable version;
- every page has a valid native source and standard `3840x2160` image;
- native and upscaled quality claims are truthful;
- every blocking Issue is resolved;
- whole-deck diagnostics pass;
- the user explicitly approves the complete final-image deck;
- `final-image-lock.json` validates all referenced paths and Hashes.

Anything less remains incomplete.

## Deferred Decisions

Flow 07 and later plugin workflows remain unresolved. In particular, this
decision does not define:

- how `ppt-slide` consumes the final image lock;
- final SVG construction;
- PPTX construction;
- final review ownership;
- delivery, installation, release, or Operations behavior beyond already
  confirmed shared constraints.
