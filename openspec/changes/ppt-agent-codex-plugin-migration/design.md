# Design: Codex Plugin Migration

## Decision Summary

PPT Agent becomes a Codex-only plugin. The repository keeps one canonical lead
workflow skill, four bounded role skills, and one bundled presentation
image-generation skill. Phase 1 becomes an evidence-backed intake and routing
stage rather than an argument-only initializer. Flow 02 becomes a two-pass
requirements and complete-research workflow with claim-level evidence,
conditional plan approval, coverage gates, and dual locks. Flow 03 becomes a
deterministic material-curation workflow with information-claim modules,
reproducible datasets, selected asset snapshots, usage permissions,
conditional decisions, and a material freeze. Flow 04 becomes a controlled
narrative-planning workflow with conditional variants, an interactive
fishbone, semantic wireframes, near-final page copy, whole-deck diagnostics,
and independent narrative and page-spec locks. Flow 05 becomes a hybrid
low-cost layout workflow with generated visual layers, deterministic exact
content, a three-page user calibration, annotated repair, immutable versions,
zero-Issue whole-deck approval, and a reproducible layered layout lock. Shared
prompts, styles, assets, and scripts remain package resources. Flow 06 becomes
a highest-quality page-image workflow with per-page mixed rendering, controlled
layout refinement, a three-page final calibration, locked Provider
configuration, native and standard-4K provenance, bounded repair, budget-aware
resume, zero-Issue whole-deck approval, and a final image lock. Flow 07 adapts
the pinned `image-to-editable-ppt-skill` runtime into plugin-owned `ppt-slide`,
uses approved structured artifacts before pixel inference, reconstructs native
PowerPoint objects from authoritative page Manifests, finalizes through the
bundled `editppt` state machine, and writes an explicitly approved
`editable-ppt-lock.json`. Flow 08 replaces the legacy SVG-centric delivery
runtime with an editable-lock-driven atomic package containing the exact
approved PPTX, reconstructed-page HTML preview, approved notes, validation
summaries, requested optional derivatives, `delivery-manifest.json`, and an
explicitly accepted `delivery-lock.json`.
Claude-specific command and agent files are removed only after their behavior
is represented and validated in Codex skills.

## Target Package

```text
.codex-plugin/plugin.json
.agents/plugins/marketplace.json
skills/
  ppt/SKILL.md
  ppt-research/SKILL.md
  ppt-content/
    SKILL.md
    references/
      material-contracts.md
      narrative-contracts.md
    scripts/
      inventory-materials.mjs
      build-material-pack.mjs
      validate-material-pack.mjs
      build-narrative-package.mjs
      build-narrative-review.mjs
      validate-narrative-package.mjs
  ppt-slide/
    SKILL.md
    LICENSE
    SOURCE.md
    manifest.json
    agents/
    prompts/
      page-worker.md
    references/
      workflow.md
      manifest-schema.md
      page-decision-tree.md
      ppt-agent-input-contract.md
    scripts/
      build-page-worker-prompt.py
      prepare-ppt-agent-run.py
      validate-editable-ppt.py
      build-editable-ppt-review.py
      validate-editable-ppt-lock.py
    cli/
      pyproject.toml
      editppt/
    evals/
    reports/
  ppt-review/SKILL.md
  ppt-imagegen/
    SKILL.md
    manifest.json
    agents/
    references/
      workflow.md
      profiles.md
      prompt-contract.md
      artifact-contracts.md
    scripts/
      ppt-imagegen.mjs
      build-selection-page.mjs
      compose-layout-preview.mjs
      build-layout-review.mjs
      repair-layout-preview.mjs
      validate-layout-preview.mjs
      build-render-mode-plan.mjs
      render-final-images.mjs
      build-final-image-review.mjs
      repair-final-image.mjs
      upscale-final-image.mjs
      validate-final-images.mjs
      validate-image-workflow.mjs
    evals/
    reports/
  agent-reach/
  gemini-cli/
  _shared/
    scripts/
      serve-review.mjs
      deliver-deck.mjs
      export-delivery-pdf.mjs
      validate-delivery-package.mjs
      validate-delivery-lock.mjs
```

## Workflow Ownership

- `ppt`: request capture, bounded workspace discovery, intent routing, run
  initialization, hard stops, phase order, resume, bounded collaboration,
  manifest aggregation, and delivery invocation.
- `ppt-research`: research-plan decomposition, isolated complete-research
  tracks, source and claim normalization, risk-based verification, conflict
  analysis, coverage, and synthesis. It cannot approve plans or requirements.
- `ppt-content`: Flow 03 material-pack curation and Flow 04 narrative planning
  through bounded `narrative-plan` and `page-spec` modes. It owns semantic
  narrative and page content but cannot approve its own output. Deterministic
  asset, fishbone, validation, and lock operations remain scripts or
  lead-skill responsibilities.
- `ppt-slide`: Flow 07 object-level editable PowerPoint reconstruction. It
  adapts the pinned upstream `editppt` runtime, consumes approved page-spec,
  layout, and final-image locks, owns page Manifest construction and native
  object reconstruction, and cannot regenerate presentation imagery.
- `ppt-review`: optional cross-model or technical verification capability
  invoked within an owning Flow 05, Flow 06, or Flow 07 gate. It does not own
  sequential phase state, repair, selection, approval, delivery, or locks.
- `ppt-imagegen`: low-cost visual style exploration and per-page image
  production after content/layout approval. It owns Flow 05 hybrid layout
  layers, composition, calibration, annotations, repair routing, immutable
  versions, layout state and layered lock inputs. It owns Flow 06 render-mode
  planning, highest-quality generation, deterministic final composition,
  native and standard-4K outputs, final calibration inputs, page Issues,
  versions, repair, request hashes, cost/timing state, resume, invalidation,
  and final-image-lock inputs.

The lead `ppt` skill owns explicit narrative, page-spec, layout-calibration,
whole-deck layout, page-version selection, final-calibration, final-image
whole-deck, editable-PPT whole-deck, and final delivery-package approvals. Flow
04, Flow 05, Flow 06, Flow 07, and Flow 08 may share a generic localhost review
transport with separate operation schemas.

`ppt-imagegen` does not own editable-PPT construction. `ppt-slide` consumes only
the page versions and structured artifacts selected by the current locks.
The shared delivery runtime consumes only the current editable lock and
normalized delivery request; it cannot rebuild or mutate the deck.

The filesystem is durable truth. Codex collaboration messages are optional
coordination and cannot satisfy a phase gate.

## Phase 1 Intake And Routing

Phase 1 writes `request.json`, `context-inventory.json`, `route.json`, and
`workflow-state.json` before dispatching a downstream phase. It distinguishes
explicit user constraints from workspace facts and model inference. It asks
only for information that blocks the selected next output.

Supported routes include full deck generation, visual template exploration,
existing-deck review, existing-deck revision, run resume, existing-artifact
delivery, and material preparation. The route may select template exploration,
but a new style-preview run waits for approved Flow 02 research and
requirements locks before it calls `ppt-imagegen`.

## Flow 02 Requirements Research And Evidence Lock

Flow 02 consumes the Phase 1 request, context inventory, route, and workflow
state. It uses two clarification passes:

1. Before research, the lead asks only the minimum questions needed to bound
   purpose, audience, use context, time range, source policy, and
   confidentiality.
2. After research, the lead asks only questions exposed by evidence conflicts,
   scope tradeoffs, narrative choices, or critical gaps.

The first pass produces `brief-draft.json` and `research-plan.json`. The plan
defines independent research tracks, source tiers, fact cutoff, claim
criticality, budgets, completion rules, and escalation rules.

Plan approval is conditional. Normal bounded public research begins
automatically after the minimum brief. Broad, conflicting, long-running,
paid, authenticated, private, sensitive, or strict-source work stops for user
approval before retrieval.

The source order is:

1. user and workspace evidence;
2. primary, official, regulatory, academic, or first-party sources;
3. high-quality media and industry sources for context and corroboration;
4. community, video, and social sources only for relevant opinion, examples,
   adoption signals, or audience evidence.

Authenticated, private, cookie-backed, or paid sources are never used
silently. Credentials and private content are not persisted.

Each research track writes an isolated file. Sources are normalized into
`research/sources.jsonl`; important factual statements become stable
`claim_id` records in `research/claims.jsonl`; disagreements and missing
evidence are written to conflict and gap artifacts.

Verification is risk-based. Critical numerical, date, market, policy,
regulatory, or time-sensitive claims prefer primary evidence plus an
independent corroborating source. Important trends and cases require
high-quality support and opposing evidence when a credible disagreement
exists. Contextual facts may use one reliable source.

Research completion is a coverage gate constrained by query, source, time,
retry, and concurrency budgets. Every research question ends as verified,
conflicted, or insufficient; critical claims pass verification; source
diversity and freshness meet the plan; and no critical gap remains. Budget
exhaustion before completion forces a user decision instead of a false success.

Flow 02 ends at one local review surface covering the final Brief, coverage,
claims, sources, conflicts, gaps, and narrative choices. One interaction writes
two independent locks:

- `research-lock.json` hashes the plan, sources, claims, conflicts, gaps, and
  coverage.
- `requirements-lock.json` hashes the approved purpose, audience, messages,
  scope, constraints, page/time budget, source policy, and research-lock hash.

`requirements.md` existence is not approval. Resume requires both approval
fields and matching hashes.

```text
briefing
  -> research_planning
  -> awaiting_plan_approval (conditional)
  -> researching
  -> evidence_validation
  -> post_research_clarification
  -> final_review
  -> research_locked
  -> requirements_locked
```

Purpose, audience, or core-message changes invalidate the plan, both locks, and
affected downstream artifacts. Fact cutoff or source-policy changes
invalidate affected tracks and claims. Page/time budget changes preserve
valid evidence but invalidate outline and later page work. Tone or wording
changes invalidate only affected narrative artifacts when the evidence remains
valid.

When style is not explicit, Flow 01 style-preview starts after both locks are
valid and before outline, layout, or final page generation.

## Research Artifacts

```text
${RUN_DIR}/
  brief-draft.json
  research-plan.json
  research-state.json
  research/
    tracks/<track-id>.json
    sources.jsonl
    claims.jsonl
    conflicts.jsonl
  research-gaps.json
  research-coverage.json
  research-report.md
  research-review.html
  research-lock.json
  requirements.md
  requirements-lock.json
```

## Flow 03 Material Curation And Structured Content Pack

Flow 03 consumes current research and requirements locks, the Claim and source
ledgers, research gaps, the workspace context inventory, and the current style
state. It does not perform general research or decide final narrative order,
chapter structure, slide allocation, or layout.

`ppt-content` owns semantic curation through a `material-pack` mode. Supporting
scripts own deterministic inventory, hashing, selected snapshots, extraction,
OCR candidates, thumbnails, contact sheets, format normalization, reproducible
datasets, review generation, and freeze validation.

No new top-level `ppt-material` Skill is introduced.

The workflow first inventories user and workspace files without copying every
file. The inventory records path, content hash, type, size, structural
metadata, dimensions, source, ownership, license basis, sensitivity,
availability, and parse status. Only assets selected by a content module are
copied into the Run, with source and snapshot hashes.

Deterministic derivatives preserve input/output hashes, tool and version,
parameters, and lineage. OCR remains a confidence-labeled candidate and never
replaces source text without verification. The flow does not generate creative
images, retouch artwork, invent data, change factual meaning, or select final
layouts.

`content-modules.json` is organized around information claims. A module has one
candidate core message, supporting and conflicting Claims, datasets, cases,
quotes, assets, audience value, density, speaking-time estimate, visual
complexity, candidate visual forms, dependencies, limitations, alternatives,
priority, and invalidation rules. Modules do not contain final page ids or
section order.

The complete inventory remains available. Every material is classified as
`must-use`, `recommended`, `reserve`, or `forbidden`. Relevance, evidence,
freshness, audience fit, visual value, uniqueness, rights, page-space cost, and
speaking-time cost influence priority. No lower-priority material is silently
deleted.

All quantitative visuals consume versioned datasets under
`materials/data-pack/`. Dataset contracts preserve original values, units,
currency, statistical definition, time range, missing-value rules, Claims,
sources, formulas, transformations, tool versions, and hashes. The workflow
rejects unverified OCR numbers, manual guesses, mixed definitions, missing
units, and hidden transformations.

Asset permissions are recorded independently for local analysis, external
provider reference, final embedding, and external publication. Unknown-license
web images are reference-only. Internal, private, or sensitive assets are not
uploaded to external providers by default.

After Flow 02 locks:

1. semantic modules and asset inventory may run in parallel with style
   exploration;
2. semantic modules remain independent of style candidates;
3. after style approval, visual fit, selected assets, derivatives, and
   snapshots are finalized;
4. the material freeze references the current style lock or explicit style
   constraint hash.

Small material gaps inside the approved Flow 02 scope, source policy, and
budget may trigger a targeted research amendment. New scope, critical
conflict, cutoff change, source-policy change, or insufficient budget reopens
Flow 02. No amendment is usable until affected upstream locks are valid.

Flow 03 uses conditional approval. A complete, safe package automatically
writes `material-freeze.json` with `approval_required=false`; that is machine
validation, not user approval. Missing must-use content, uncertain rights,
sensitivity, severe overload, mutually exclusive candidates, an approval-bound
research amendment, or an explicit user request creates
`material-decisions.json` and stops for a decision.

The flow always writes `material-review.html`.

```text
inventorying
  -> deriving
  -> semantic_curation
  -> awaiting_style_lock
  -> visual_adaptation
  -> coverage_validation
  -> awaiting_material_decision (conditional)
  -> frozen
```

Claim changes rebuild only dependent modules and datasets. Page/time-budget
changes recalculate priority and coverage. Style changes recalculate visual
fit, selected assets, and style derivatives. Source-file changes invalidate
only their snapshots, derivatives, and dependent modules. Permission changes
immediately block disallowed use. A material-pack hash mismatch blocks outline
planning.

`materials.md` existence is not a phase gate.

## Material Artifacts

```text
${RUN_DIR}/materials/
  asset-inventory.json
  asset-usage-policy.json
  snapshots/
  derivatives/
  data-pack/
  content-modules.json
  quote-case-pack.json
  visual-opportunities.json
  material-coverage.json
  material-decisions.json
  material-review.html
  material-pack.json
  material-freeze.json
```

## Flow 04 Narrative Fishbone And Page Specification Lock

Flow 04 consumes current research, requirements, style, and material locks. A
missing or stale upstream Hash blocks the flow. The active workflow does not
resume from `outline.json.approved`, `outline-preview.md`, or review-HTML
existence.

`ppt-content` first selects a narrative framework using presentation purpose,
audience, evidence shape, speaking context, and page/time budget. It generates
one recommended narrative by default. When different frameworks, emphasis
choices, evidence conflicts, or audience tradeoffs would materially change the
deck, it generates two or three candidates with rationale, coverage, budget,
strengths, risks, and reserved material.

Only the selected candidate proceeds.

The generated review surface uses a fishbone model:

- the main spine contains the complete page sequence and section progression;
- upper branches expose page conclusions, near-final copy, Claims, datasets,
  cases, quotes, assets, speaker guidance, and timing;
- lower branches expose semantic layout regions, relative proportions,
  density, visual weight, visual focus, and transitions.

The page exposes zoom, section collapse, risk filters, candidate comparison,
page-detail drawers, and deck-level diagnostics for missing or duplicate
messages, broken transitions, unsupported facts, invalid datasets, unauthorized
assets, consecutive high-density pages, must-use coverage, page/time overflow,
and weak setup, climax, resolution, or action.

Every page uses a stable `page_id` independent of its display order. Page
numbers are derived from the current sequence.

### Controlled Review Operations

The fishbone supports typed operations for:

- page and section reorder;
- add, remove, merge, and split;
- page conclusion, emphasis, or narrative-role changes;
- approved module, Claim, dataset, case, quote, and asset reassignment;
- near-final visible-copy changes;
- speaker talking points, transitions, and timing;
- semantic layout grammar and region order or proportion changes;
- explicit budget-overload decisions.

Every operation records target, actor, time, reason, before Hash, and proposed
change. The server revalidates upstream locks, evidence, data, permissions,
budget, style, density, and deck continuity before an atomic canonical write.
Stale before-Hash operations are rejected.

Browser DOM, localStorage, screenshots, HTML files, collaboration messages, and
generated JSON existence are not approval authority.

The editor cannot invent facts or data, attach disallowed assets, bypass
budgets, perform pixel-level freeform drawing, or write outside the selected
Run.

### Semantic Wireframes

Each page contains a machine-readable semantic region tree and a generated
wireframe thumbnail. Regions cover titles, core conclusions, primary visuals,
charts, metrics, evidence, comparison, process, timeline, quotes, cases,
supporting copy, annotations, sources, and calls to action.

The user may switch layout grammar, reorder regions, adjust relative
proportions, and select primary versus secondary regions. The wireframe shows
content hierarchy, approximate line count, material slots, density, and visual
focus.

Exact coordinates, typography sizes, decorative elements, and rendered
composition remain Flow 05 work. The current style lock constrains typography
roles, composition language, density, and forbidden elements.

### Near-Final Page Content

Page specifications lock visible titles, core sentences, labels, values,
units, chart text, captions, short evidence copy, calls to action, and asset
references. Structured speaker guidance retains talking points, a transition
line, estimated timing, and optional caveats. A word-for-word speech is not
required.

Text-capacity validation uses the current style roles and semantic regions.
Overload cannot pass through silent font reduction.

### Dual Approval Locks

The first explicit approval writes `narrative-lock.json`. It hashes the
selected candidate, framework, rationale, section order, stable page ids,
provisional order, budget allocation, deck message, setup, climax, resolution,
action, material coverage, and upstream locks.

After narrative approval, complete page specifications are generated and
reviewed. Page-scoped states support iteration, but no individual page can
enter Flow 05.

The second explicit approval writes `page-spec-lock.json` only after the whole
deck passes:

- page readiness and stable Hash validation;
- order and transition validation;
- must-use coverage;
- allowed Claim binding for factual pages;
- valid data-pack binding for quantitative pages;
- asset permission checks;
- page and speaking-time budgets;
- text capacity, density, and style rules;
- narrative and visual rhythm diagnostics;
- explicit complete-deck user approval.

The page-spec lock references the narrative, material, style, requirements,
research, and per-page hashes.

### Conditional Budget Decisions

When must-use content cannot fit, the flow stops and quantifies:

- a page-count increase;
- named material-priority changes;
- a speaking-content reduction or restructure.

The system cannot silently add pages, shrink text, drop must-use content, or
compress timing. The selected decision updates the relevant upstream decision,
invalidates dependent locks, and then resumes.

### Local Review Service

The interactive editor uses an ephemeral service bound only to `127.0.0.1`.
It uses a short-lived Run token that is never persisted, allowlists versioned
operations, resolves one canonical Run path, rejects traversal and symlink
escape, exposes no general filesystem API, sends no review content externally,
validates before atomic writes, rejects stale sessions, and stops after
approval, timeout, close, or cancellation.

Approval also writes a static offline fishbone snapshot. The snapshot is audit
evidence, not editable authority.

### State And Invalidation

```text
validating_inputs
  -> selecting_framework
  -> generating_narrative_candidates
  -> narrative_review
  -> narrative_locked
  -> generating_page_specs
  -> page_spec_review
  -> awaiting_budget_decision (conditional)
  -> page_spec_validation
  -> page_specs_locked
```

Purpose, audience, or deck-message changes invalidate both locks. Framework,
section order, or climax changes invalidate the narrative lock and dependent
pages. Reorder recalculates transitions and diagnostics. Page-local copy,
Claim, data, asset, or wireframe changes invalidate that page and its
downstream layouts. Page/time-budget changes invalidate both locks while
preserving evidence. Material changes invalidate dependent pages and coverage.
Style changes invalidate wireframes and later layouts while preserving valid
narrative semantics. Permission changes immediately block affected pages.

Unchanged pages retain stable ids, hashes, and reviewed state when their
dependencies remain valid.

## Narrative Artifacts

```text
${RUN_DIR}/narrative/
  narrative-candidates.json
  narrative-plan.json
  page-specs.json
  narrative-review.html
  narrative-review-snapshot.html
  narrative-decisions.json
  page-spec-decisions.json
  narrative-diagnostics.json
  narrative-state.json
  narrative-lock.json
  page-spec-lock.json
```

## Flow 05 Hybrid Layout Preview And Layout Lock

Flow 05 consumes current research, requirements, style, material, narrative,
and page-spec locks. Missing or stale upstream Hashes block generation.

Every preview page contains:

1. a low-cost Provider visual layer for background, illustration, primary
   visual, texture, and non-text atmosphere;
2. a deterministic content layer for exact page copy, data, charts, Logos,
   citations, and approved assets;
3. a versioned composition recipe for regions, crop, masks, stacking,
   alignment, spacing, focal points, and style-role references;
4. a flattened `1280x720` PNG showing what the user reviews.

The visual-layer prompt reserves content regions and forbids generated body
copy, data values, chart labels, citations, and Logos. Requested dimensions,
decoded visual-layer dimensions, and final composite dimensions remain
separate facts.

Thumbnails derive deterministically from the composite. A complex or blurred
page may receive an enhanced page-scoped visual layer while preserving the
approved recipe.

### Layout Calibration

Before the complete deck starts, the workflow generates the cover, one
representative content page, and the most complex page. The user explicitly
approves their style continuity, exact content, layer integration, safe
regions, materials, charts, Logos, density, and composition in
`layout-smoke-approval.json`.

This is a mandatory Hard Stop. It validates the low-cost mixed-rendering
system, not final image quality. The Flow 06 highest-quality calibration
remains separate.

Shared style, typography, renderer, or composition changes invalidate the
complete layout calibration. Page-local changes invalidate only an affected
calibration page when shared state remains valid.

### Review And Annotation

Flow 05 reuses the generic localhost review service and provides gallery,
filmstrip, presentation, version-difference, and visual-annotation views.

Each annotation records a stable Issue id, page and version, normalized region,
issue type, desired result, preserved regions, editable regions, severity,
before Hash, and resolution state.

Unmarked regions are preserved. Whole-page regeneration is explicit and is not
the default repair path.

### Repair Routing And Versioning

Exact copy, data, Logos, assets, charts, geometry, crop, masks, alignment, and
composition are repaired deterministically. Background and primary-visual
content are repaired through the Provider. Cross-layer issues may use both,
but each layer remains separately hashed.

Each page permits at most two complete automatic repair rounds after its
initial preview. Provider transport retries are separate. Every round starts
from concrete Issues, preserves unaffected regions, produces an immutable
version, reruns page and deck validation, and rejects critical metric
regression.

Initial and repaired versions retain differences, resolved and introduced
Issues, changed layers, scores, Provider/tool operations, cost, time, and
hashes. The system recommends one version but cannot approve it.

### Page-Spec Amendments

Spelling, punctuation, line-break, typography normalization, and
meaning-preserving compression may be proposed inside the layout review. They
rerun Flow 04 validation, refresh the whole-deck page-spec lock, and invalidate
dependent previews.

Core conclusion, factual meaning, Claim, data, material, narrative role, page
order, section, speaking time, or page-budget changes return to Flow 04.

### Issue-Zero Whole-Deck Gate

Flow 05 distinguishes reproducible blocking `Issue` from optional
`Suggestion`. Every Issue must be resolved. There is no
`accepted-with-warning` layout state.

Page generation remains incremental. A failed page records error, retryability,
attempts, and last valid version while unrelated pages continue. Resume handles
only missing, failed, stale, or invalidated pages. The layout lock remains
blocked until every page succeeds.

When the Provider is unavailable, the system may create exact content layers,
deterministic charts, approved assets, recipes, and a visibly labeled visual
placeholder. Placeholders cannot satisfy calibration, whole-deck approval, or
the layout lock.

Page review is incremental, but final approval is deck-wide. Every page must
have a selected real visual version, current content and recipe hashes, zero
Issues, valid data and permissions, and passing style, sequence, density,
rhythm, and repetition diagnostics.

### Layered Layout Lock

`layout-lock.json` records upstream and calibration hashes, page sequence,
shared style and typography, renderer/compositor/validator versions, deck
diagnostics, and explicit approval.

For every page it records the stable page id, page-spec Hash, selected version,
visual-layer Hash, content-layer Hash, recipe Hash, asset and dataset hashes,
region and focal-point rules, Provider/model/Profile/dimensions, annotation and
repair-history Hash, flattened preview Hash, and zero-Issue status.

The flattened image proves what the user saw. The layer recipe enables the
later high-quality stage to reconstruct the approved composition.

### State And Invalidation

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

Style or shared composition changes invalidate calibration and all pages.
Page-spec, asset, dataset, permission, layer, recipe, renderer, annotation, and
Issue changes invalidate only their dependent pages and composites unless they
change page order or deck narrative. Page order and narrative changes return
to Flow 04. Unchanged hash-valid pages and layers are reused.

## Layout Artifacts

```text
${RUN_DIR}/imagegen/layout/
  smoke/
    slide-{page_id}.png
    layout-smoke-manifest.json
    layout-smoke-approval.json
  visual-layers/slide-{page_id}/version-{nn}.png
  content-layers/slide-{page_id}/version-{nn}.svg
  recipes/slide-{page_id}/version-{nn}.json
  composites/slide-{page_id}/version-{nn}.png
  thumbnails/slide-{page_id}.png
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

## Flow 06 Highest-Quality Page Images And Final Image Lock

Flow 06 consumes current research, requirements, style, material, narrative,
page-spec, and layered layout locks. It also validates every selected Flow 05
visual layer, content layer, composition recipe, preview, dataset, asset, and
permission referenced by the layout lock.

Missing, stale, failed, placeholder-backed, Issue-bearing, or Hash-mismatched
inputs block final rendering.

### Render-Mode Planning

`build-render-mode-plan.mjs` produces `render-mode-plan.json` before
highest-quality calibration.

Each page selects:

- `visual-layer` for content, data, chart, Logo, quotation, citation, and other
  exact-content pages;
- `full-slide` only for eligible low-text visual pages such as covers,
  dividers, interludes, and closing pages.

The plan records rationale, exact-content risk, deterministic overlay needs,
reference inputs, composition recipe, preserved/editable regions, validation
profile, and dependency Hashes.

`visual-layer` pages retain exact text, data, charts, Logos, citations, and
approved assets through deterministic composition. `full-slide` pages remain
inside the approved exact-content risk policy and may still receive
deterministic overlays.

Changing a calibrated page mode or the shared render-mode policy invalidates
final calibration.

### Controlled Layout Refinement

The layered layout lock remains composition authority. Highest-quality
generation preserves region structure, geometry, safe areas, hierarchy, focal
relationships, and major asset placement.

Final rendering may improve detail, lighting, material, texture, edge quality,
visual fidelity, and controlled crop inside recorded tolerances. It may not
freely replace the composition. Geometry outside tolerance creates a blocking
layout-drift Issue.

### Highest-Quality Calibration

The cover, representative-content page, and most-complex page render first.
When the deck uses both render modes, the calibration set covers both.

Each calibration page must reach `ready` with zero blocking Issues and one
selected immutable version. The workflow then stops for one complete batch
approval. `final-calibration-approval.json` records explicit user approval.

Calibration approval locks Provider, model, Profile, relevant parameters,
reference policy, render-mode-plan Hash, requested and observed dimensions, and
deterministic tool versions. A configuration change invalidates calibration
and requires all three pages to be recalibrated. No silent model switch is
allowed.

### Native And Standard 4K Outputs

Every immutable version preserves the Provider-native output. Decoded
`3840x2160` output is labeled `NATIVE_4K`.

When native dimensions are lower, `upscale-final-image.mjs` creates a separate
deterministic `3840x2160` derivative labeled `UPSCALED_4K`. Tool version,
parameters, native input Hash, output Hash, and dimensions are recorded.

Repair always starts from the native version rather than an upscaled
derivative. Downstream receives a standard `3840x2160` image, while the final
lock retains both files and their truthful provenance.

### Validation, Repair, And Readiness

Flow 06 applies three gate layers:

1. deterministic checks for copy, data, charts, Logos, citations, assets,
   permissions, locks, files, dimensions, Hashes, requests, versions, and 4K
   provenance;
2. visual checks for layout drift, blur, noise, pseudo-text, malformed visual
   content, crop, safe areas, layer integration, and cross-page continuity;
3. user selection and approval for pages, calibration, and the complete deck.

Automatic checks create Issues and Suggestions but cannot approve work.

The initial version is immutable. Blocking Issues trigger one automatic
targeted repair. If Issues remain, the review shows proposed scope, preserved
and editable regions, expected cost/time, and drift risk. A second repair
requires explicit user approval. Two unresolved design-repair rounds stop
automatic processing. Provider transport retries remain separate.

A page reaches `ready` only with zero blocking Issues, one selected version,
valid native and standard-4K outputs, and matching input, request, version, and
output Hashes. `accepted-with-warning` is not supported.

### Amendments, Failure, And Resume

Meaning-preserving spelling, punctuation, line-break, typography, and copy-
compression amendments update the canonical page specification, rerun Flow 04
validation, refresh affected Flow 05 layout validation and locking, and
invalidate only dependent Flow 06 pages.

Fact, data, conclusion, Claim, asset, material, narrative role, order,
structure, timing, or budget changes return to Flow 04 and Flow 05.

Successful pages continue when another page fails. Failure state records stage,
category, retryability, attempts, design-repair round, last valid version,
request Hash, and next safe action. Resume processes only missing, failed,
stale, invalidated, changed, or Hash-mismatched pages.

Provider-unavailable pages may expose deterministic content with an explicit
placeholder, but the placeholder cannot become ready, satisfy calibration, or
enter the final image lock. Replacing the Provider or model requires
recalibration.

### Review, Budget, And Final Approval

`build-final-image-review.mjs` reuses the localhost review transport with a
Flow 06-specific operation allowlist. It provides gallery, filmstrip,
presentation, native zoom, low/high comparison, version difference, bounded
annotation, Issues, Suggestions, dimensions, 4K status, cost, time, and repair
history.

Before calibration and before the remaining batch, the workflow estimates
calls, cost, repair reserve, elapsed time, and concurrency. It uses bounded
concurrency only within the approved budget and pauses on projected overrun,
pricing change, abnormal repair cost, or unreliable estimates. It cannot switch
models merely for speed.

When every page is ready, whole-deck validation checks page order, exact
content, layout preservation, visual continuity, repeated imagery, dimensions,
4K provenance, total cost/time, and zero-Issue state.

Explicit user approval writes `final-image-lock.json`. Downstream processing
may read only selected versions recorded by that lock.

### Flow 06 State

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

Shared Provider, model, Profile, render-mode, style, renderer, compositor,
validator, or upscaler changes invalidate calibration and all dependent pages.
Page-local specifications, layouts, recipes, assets, datasets, permissions,
references, annotations, Issues, or modes invalidate only dependent pages
unless they alter order, narrative, or shared state.

### Flow 06 Artifacts

```text
${RUN_DIR}/imagegen/final/
  render-mode-plan.json
  calibration/
    slide-{page_id}/version-{nn}.native.png
    slide-{page_id}/version-{nn}.3840x2160.png
    final-calibration-manifest.json
    final-calibration-approval.json
  pages/slide-{page_id}/
    version-{nn}.native.png
    version-{nn}.3840x2160.png
    version-{nn}.meta.json
  requests/slide-{page_id}/version-{nn}.request.json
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

## Flow 07 Object-Level Editable PPT Reconstruction

Flow 07 starts only from current, approved, Hash-valid page-spec, layered
layout, and final-image locks plus every selected image, layer, asset, dataset,
permission, font, and provenance record they reference.

The plugin migrates
`https://github.com/ningzimu/image-to-editable-ppt-skill` at pinned commit
`fb869763127fd31ba7288d905671ffc4ea542f60` into
`skills/ppt-slide`. The MIT license and source provenance are preserved. The
Skill identity is narrowed to the PPT Agent Flow 07 role; generic image, PDF,
and scanned-PPT routing is removed.

### Reconstruction Authority

Flow 07 uses this authority order:

1. `page-spec-lock.json` for exact copy, data, chart semantics, assets, notes,
   and page intent;
2. `layout-lock.json` for geometry, layers, crop, masks, and composition;
3. `final-image-lock.json` for the selected visual result and fidelity
   comparison;
4. approved source assets and data packs;
5. OCR or visual inference only as validation or a missing-evidence candidate.

An image/lock conflict is a blocking Issue. OCR cannot silently replace
approved content.

### Adapted Editppt State Machine

A PPT Agent prepare adapter converts the approved locks into the native
`editppt` run structure:

```text
deck_manifest.json
page_jobs.json
run_state.json
notes_manifest.json
pages/<page_id>/page_request.json
```

The workflow then preserves the upstream lifecycle:

```text
prepare
  -> run next
  -> dispatch or local claim
  -> page reconstruction
  -> run record
  -> run finalize
```

`manifest.json` remains the only page build authority. Page PPTX and preview
artifacts are built from the Manifest, recorded only after top-level
`validation.json.passed: true`, and finalized by rebuilding the deck from all
recorded page Manifests. No duplicate handoff Manifest or page-job ledger is
added around the upstream state.

### Object Strategy

Native editable PowerPoint objects are required for approved text, simple
shapes, tables, supported data-backed charts, supported formulas, and speaker
notes. Photographs, complex illustrations, textures, and other unsupported
complex visuals may remain independent bitmap objects when they are
individually positioned, replaceable, removable, and provenance-backed.

A selected final page image cannot be used as a full-slide flattened background
with editable overlays. Low-confidence structured content cannot silently
degrade to a bitmap when an approved structured input exists.

Flow 07 reuses the approved Flow 05 and Flow 06 assets and layers. The upstream
independent image backend and direct reads of `~/.codex/auth.json` or
`~/.editppt/config.yaml` are removed. Missing required visual assets route back
to Flow 05 or Flow 06; missing content or page structure routes back to Flow
04.

### Validation And Review

Deterministic validation covers lock linkage, exact copy and data, object
structure, positioned geometry, font resolution, assets, permissions,
provenance, independent Manifest rebuild, notes, page order, PPTX package
integrity, and flattened-background rejection.

Visual validation compares each reconstructed preview with the selected final
image for geometry, typography hierarchy, wrapping, color, crop, focal
position, charts, Logos, citations, missing content, and deck continuity.

The local light-only review surface shows source versus reconstruction, native
versus bitmap object inventory, font and asset differences, Issues,
Suggestions, page status, and final deck validation. Every blocking Issue must
be resolved. `accepted-with-warning` cannot record a page, finalize the deck, or
write the final lock.

### Flow 07 State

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

Successful pages survive partial failure. Resume uses per-page reconstruction
request Hashes and reruns only missing, failed, stale, invalidated, changed, or
mismatched pages.

Explicit whole-deck approval writes `editable-ppt-lock.json`, including source
provenance, tool versions, upstream Hashes, page order, page request Hashes,
page Manifest/PPTX/preview/validation/result Hashes, native and bitmap object
inventories, font decisions, Issues, Suggestions, final deck and validation
Hashes, zero-Issue state, and approval.

### Flow 07 Artifacts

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

### Yao Governed Migration

`skills/ppt-slide` is the locked Governed target. The Yao engine at
`/Users/wenliang_zeng/.codex/skills/yao-meta-skill` remains read-only.
`SKILL.md` contains only routing, primary workflow, and stop conditions;
details live in references and deterministic behavior lives in scripts or the
bundled CLI.

The package release requires Skill IR, compiler, positive/negative/near-neighbor
trigger evals, at least five output evals, Atlas, conformance, a
`trust report`, `reports/output_quality_scorecard.md`, package/install,
upgrade, drift, waiver, and Review Studio evidence. Governed fixtures preserve
the literal labels `file-backed fixture`, `input_files`, `output contract`,
`rollback boundary`, and `missing evidence`.

## Presentation Image Generation

`ppt-imagegen` owns provider calls so the installed plugin never depends on a
global user skill. It is invoked at two business stages:

1. Style selection when the user has not established a PPT visual direction.
2. Per-page image production after content and layout specifications are
   approved.

The executable exposes three named profiles:

- `style-preview`: low-quality, low-cost 16:9 images for 4-6 materially
  different style directions.
- `layout-preview`: hybrid, reviewable, non-final 16:9 composition for the full
  deck after page specifications are approved.
- `final-render`: the provider's highest supported native 16:9 quality.

Style exploration uses workspace evidence plus focused questions, generates a
local selection surface after valid Flow 02 locks, and stops for user approval.
Approval writes `style-lock.json`, `style-guide.md`, and a hashed approved
style master.

Per-page production first renders and explicitly approves the three-page
low-cost layout calibration. It then produces the full hybrid preview deck,
routes deterministic and Provider repairs, preserves versions, and continues
until every Issue is resolved and the user approves the layered
`layout-lock.json`.
Flow 06 then performs the separately governed highest-quality workflow defined
above. It preserves approved composition, locks calibration configuration,
keeps native and standard-4K outputs distinct, and finishes only after
zero-Issue whole-deck approval writes `final-image-lock.json`.

## Image Workflow State

```text
style_questioning
  -> style_previewing
  -> style_review
  -> style_locked
  -> page_specs_locked
  -> layout_calibration_rendering
  -> layout_calibration_review
  -> layout_calibration_approved
  -> layout_previewing
  -> layout_repairing
  -> layout_review
  -> layout_locked
  -> final_render_mode_planning
  -> final_calibration_rendering
  -> final_calibration_review
  -> final_calibration_approved
  -> final_rendering
  -> final_repairing
  -> final_page_selection
  -> final_image_review
  -> final_image_locked
```

The five mandatory user stops are:

1. Approve the style direction and style lock.
2. Approve the three-page low-quality layout calibration.
3. Approve the complete zero-Issue low-quality layout deck and layout lock.
4. Approve the three-page highest-quality calibration batch.
5. Approve the complete zero-Issue final-image deck and final image lock.

## Yao Governed Skill Generation

`skills/ppt-imagegen` is generated through
`/Users/wenliang_zeng/.codex/skills/yao-meta-skill/SKILL.md` in Governed mode.
The locked target is the plugin skill directory; the Yao engine is read-only
and is never a self-edit target.

The package must keep `SKILL.md` within the Governed initial-load budget and
move detailed workflow, schemas, profiles, and prompt rules into references.
Deterministic provider, lock, hash, validation, selection-page, and metadata
behavior belongs in scripts.

The governed release includes Skill IR, trigger positives/negatives/near
neighbors, output evals, resource-boundary checks, governance checks, a
`trust report`, `reports/output_quality_scorecard.md`, package/install and
upgrade checks, drift evidence, and Review Studio. File-backed eval inputs use
the literal labels `file-backed fixture` and `input_files`. The manifest names
the owner, per-release review cadence, `output contract`, and
`rollback boundary`. Missing real evidence is recorded as `missing evidence`.

## Image Artifacts

```text
${RUN_DIR}/imagegen/
  style/
    style-candidates.json
    previews/
    selection.html
    approved-style-master.png
    style-guide.md
    style-lock.json
  layout/
    smoke/
    visual-layers/
    content-layers/
    recipes/
    composites/
    thumbnails/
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
  final/
    render-mode-plan.json
    calibration/
    pages/
    requests/
    final-image-issues.json
    final-image-suggestions.json
    final-image-versions.json
    final-image-diagnostics.json
    final-image-costs.json
    final-image-workflow-state.json
    final-image-review.html
    final-image-review-snapshot.html
    final-image-lock.json
  image-workflow-state.json
```

## Resource Resolution

Skills refer to paths relative to their installed plugin root. Executable
scripts derive defaults from `import.meta.url` or their own file location,
never `process.cwd()`. The shared registry stores paths relative to `_shared`
and every registered path must resolve.

## Flow 08 Final Delivery Package And Lock

Flow 08 consumes the complete upstream lock chain and treats
`editable-ppt-lock.json` as the final-deck authority. It writes
`delivery-request.json` before packaging.

The default `standard-professional` package contains:

- the exact object-level editable PPTX approved in Flow 07;
- a local interactive HTML preview built from Flow 07 reconstructed previews;
- `speaker-notes.md` mapped to approved PPTX notes and page ids;
- machine-readable and human-readable validation summaries;
- `delivery-manifest.json`;
- `delivery-lock.json` after explicit user acceptance.

PDF and the standard-4K page-image package are optional and produced only when
requested. A complete engineering archive requires a separate explicit request
and reviewed allowlist.

### Canonical Deck And Preview

The delivery runtime copies the exact approved PPTX bytes and verifies the
copied Hash against `editable-ppt-lock.json`. It does not rebuild, edit, or
normalize the PowerPoint package.

The HTML preview represents the reconstructed editable deck, not only the
Flow 06 source images. It uses Flow 07 page previews or deterministic page-
Manifest renderings and provides gallery, scroll, presentation, keyboard,
fullscreen, notes, desktop, mobile, and reduced-motion behavior.

All preview dependencies are package-local. CDN assets, analytics, tracking,
remote fonts, remote scripts, unescaped user content, credentials, and private
absolute source paths are forbidden.

### Notes And Optional Formats

Speaker notes come from the Flow 07 notes mapping and approved page
specifications. The runtime preserves content and mapping without translating,
summarizing, expanding, inventing, or falling back to legacy `outline.json`.

Requested PDF is exported from the exact editable PPTX through a declared local
PowerPoint-compatible converter. Converter version, platform, input/output
Hashes, page count, dimensions, warnings, and representative validation are
recorded. Image-assembled PDF is forbidden.

Requested standard-4K images are copied from the exact page versions selected
by `final-image-lock.json`. `4k-images-manifest.json` preserves page order,
Hashes, dimensions, native source, `NATIVE_4K` or `UPSCALED_4K`, Provider
provenance, and deterministic upscaling provenance. Delivery never rerenders or
re-upscales them.

### Transactional Runtime

The command remains stable:

```bash
node skills/_shared/scripts/deliver-deck.mjs \
  --run-dir "${RUN_DIR}" \
  --profile standard-professional
```

The implementation is replaced in place. It:

1. validates the delivery request, editable lock, and every required source;
2. creates a unique temporary sibling staging directory;
3. copies the approved PPTX;
4. builds the preview, notes, summaries, and requested optional formats;
5. validates the complete staged package;
6. writes `delivery-manifest.json`;
7. atomically replaces `output/`;
8. verifies final paths and Hashes after replacement;
9. retains the previous valid output on failure and records the attempt.

Unmanaged output files block replacement without an explicit overwrite
decision.

Legacy `slide-*.svg`, per-slide SVG review Markdown, holistic SVG review,
`accepted_with_warning`, SVG-embedded PPTX construction, `outline.json` note
inference, and caller-cwd resource resolution are removed rather than wrapped.

### Manifest And Lock

`delivery-manifest.json` is the technical fact record. It includes request and
upstream Hashes, versions, full file inventory, sizes, Hashes, PPTX byte
identity, preview and notes mapping, optional-format lineage, validations,
Issues, Suggestions, staging lifecycle, rollback reference, and technical
readiness.

Automatic validation cannot write approval. The lead Skill presents the file
inventory, requested and omitted formats, sizes, paths, validation result,
Suggestions, and opening instructions. Explicit user acceptance writes
`delivery-lock.json`, binding the request Hash, Manifest Hash, all upstream
Hashes, accepted file inventory, requested-format satisfaction, zero-Issue
state, time, and complete package Hash.

Before the delivery lock exists, the workflow may report technical readiness
but cannot claim the complete PPT workflow is finished.

### Flow 08 State

```text
validating_delivery_inputs
  -> normalizing_delivery_request
  -> staging_standard_package
  -> exporting_optional_formats
  -> validating_staged_package
  -> atomic_output_replacement
  -> delivery_technically_ready
  -> delivery_review
  -> delivery_locked
```

An unavailable unrequested optional format is a Suggestion. A missing
explicitly requested format is a blocking Issue. `accepted-with-warning` is
never a completion state.

Resume reruns only missing, failed, stale, invalidated, or request-changed
steps. A changed editable lock invalidates the complete package; preview,
notes, PDF, 4K, template, runtime, filename, and profile changes invalidate only
their dependent outputs and all delivery metadata. User acceptance cannot
survive a changed Manifest Hash.

### Flow 08 Artifacts

```text
${RUN_DIR}/
  delivery-request.json
  delivery-attempts.jsonl
  output/
    <safe-title>.pptx
    index.html
    previews/
      slide-<page_id>.png
    speaker-notes.md
    validation-summary.json
    validation-summary.md
    optional/
      <safe-title>.pdf
      4k/
        slide-<page_id>.png
        4k-images-manifest.json
    delivery-manifest.json
  delivery-lock.json
```

### Review Capability

Flow 08 has no sequential `ppt-review` stage. `ppt-review` remains optional
inside Flow 05, Flow 06, or Flow 07 and may contribute evidence to the owning
flow. It cannot own durable state, approve, repair, select, deliver, write a
lock, reintroduce SVG gates, or promote a non-reproducible observation into a
blocking Issue.

## Flow 09 CI Release, Installation Verification, And Lock

Flow 09 uses a file-backed local release control plane and the 80-server CI
service as the only remote release executor.

The first formal Codex-only release is `v2.0.0`. Every version first creates a
`vX.Y.Z-rc.N` candidate. An ordinary `main` merge cannot release; the only
entrypoint is a committed `release/release-request.json` binding the exact
source SHA, target version, RC number, mandatory gates, fixed Canary fixture,
Provider budgets, RC and stable refs, artifact profile, approvers, and
last-known-good rollback target.

The CI candidate stage checks out the exact SHA in a clean environment and
runs the final applicable SpecNav contracts, OpenSpec strict validation,
official Codex plugin and Skill checks, Yao Governed release gates, static,
unit, red-team, deterministic E2E, sensory, package/install, upgrade, drift,
clean-migration, and package-relative execution checks. It then builds one
complete verifiable package:

- plugin archive;
- `SHA256SUMS`;
- `release-manifest.json`;
- SBOM;
- source, builder, dependency, runtime, and tool provenance;
- validation and installation reports;
- fixed-Canary evidence;
- Changelog and clean-migration guide;
- limitations and rollback target.

CI credentials live only in the 80-server Secret Store with least privilege
and redacted logs.

### Approval And Publication

Flow 09 has two explicit user gates.

The first gate approves publishing the exact RC package after the user reviews
version, commit, archive Hash, all gate results, missing evidence, real-Canary
budget, risks, rollback point, refs, and external writes. CI then creates the
immutable RC tag, GitHub Prerelease, attachments, isolated RC marketplace ref,
and publication receipt.

Every published RC is installed in a clean 80-server environment and a clean
macOS Codex task. macOS verification installs from the exact RC ref, opens a
new Codex task, proves natural-language `ppt` routing and bundled Skill
discovery, executes package-relative resources outside the checkout, runs the
complete fixed real Provider-backed Deck through Flow 01 to Flow 08, verifies
uninstall and clean reinstall, and writes a receipt bound to the archive Hash.

The second gate approves formal promotion only after both install receipts and
the full Canary pass with zero Issues.

### RC Promotion

RC-to-final changes are allowlisted to version fields, generated version
indexes, and Changelog headings or dates. Skills, scripts, prompts, templates,
assets, tests, schemas, dependencies, and runtime behavior remain
Hash-identical. Any broader change creates a new RC.

After approval, CI reruns all gates, creates the immutable formal tag and
GitHub Release, uploads the full evidence package, installs from the formal
tag, and advances `release/stable` only when that installation passes. A
second stable-ref install proves that stable resolves to the exact formal
package Hash.

`main`, the RC ref, immutable tags, and `release/stable` remain distinct:

- `main` contains unreleased development;
- the RC ref exposes only the approved candidate;
- tags are immutable version evidence;
- `release/stable` exposes only the last verified formal package.

### Fixed Real Canary

Every RC runs the same versioned public and non-sensitive standard Deck with
real Provider calls. It covers style selection, low-quality layout calibration
and lock, highest-quality calibration and full generation, native and standard
4K provenance, editable reconstruction, notes, the standard-professional
delivery package, and every Flow 01 through Flow 08 lock.

Calls, costs, dimensions, retries, repairs, elapsed time, Provider/model/
Profile identity, outputs, Issues, Suggestions, and all locks are recorded.
Budget, timeout, pricing, Provider, model, Profile, or contract drift blocks
promotion. The pipeline never silently changes models, lowers quality, swaps in
mocks, or reuses an older receipt.

### Clean Migration And Rollback

Claude `1.x` to Codex `2.x` uses clean installation. The migration guide
detects conflicting active installations, disables or removes old runtime
entrypoints, installs Codex `2.x`, requires a new task, preserves historical
Runs without rewriting them, and resumes only Runs that satisfy current locks.

For a blocking released defect, an explicit rollback request and emergency
approval allow CI to move `release/stable` back to the last-known-good package
and verify that install. Tags, Releases, Manifests, and receipts remain
immutable. Recovery then proceeds through a new Patch RC and formal Release.

### Flow 09 State

```text
release_request_draft
  -> release_request_validated
  -> ci_candidate_building
  -> rc_ready_for_approval
  -> rc_publication_approved
  -> rc_published
  -> ci_install_verified
  -> macos_install_verification
  -> full_canary_verified
  -> formal_release_ready_for_approval
  -> formal_release_approved
  -> formal_release_published
  -> formal_tag_install_verified
  -> stable_channel_promoted
  -> stable_install_verified
  -> release_review
  -> release_locked
```

### Flow 09 Artifacts

```text
openspec/changes/ppt-agent-codex-plugin-migration/release/
  release-request.json
  release-attempts.jsonl
  release-candidate-manifest.json
  rc-publication-approval.json
  rc-publication-receipt.json
  ci-install-receipt.json
  macos-install-receipt.json
  canary/
    fixture-manifest.json
    canary-run-manifest.json
    validation-summary.json
    locks-manifest.json
  formal-release-approval.json
  formal-release-receipt.json
  stable-channel-receipt.json
  rollback-request.json
  rollback-approval.json
  rollback-receipt.json
  release-lock.json
```

`release-lock.json` binds the request, source commit, version, RC, tags,
GitHub Release, every attachment Hash, SBOM, Manifest, reports, 80-server and
macOS receipts, fixed real Canary, stable resolution, rollback target,
zero-Issue state, and final explicit approval. Before that lock, release
completion cannot be claimed.

## Flow 10 Post-Release Operations And Archive

Full contract: `requirements/flow-10-post-release-operations-and-archive.md`.
This is release-level state and does not extend the per-deck delivery gate.

```text
release_locked -> observing -> stability_verified -> maintained
  -> archive_prepared -> closure_authorized -> archived

observing -> action_required -> incident_plan_approved
  -> approved_ci_action -> affected_flow_reverification -> observing
Patch recovery -> Flow 09 request/RC/formal gates -> new release observation
```

One global versioned policy binds to the exact release, package, fixture,
Provider contract, and receipts. Three complete real Flow 01-through-08 Canary
batches are required at least 24 hours apart; failure or incompleteness resets
the consecutive count. Missing evidence is unknown, never success. Existing
Provider call/cost/retry/timeout limits remain effective; budget exhaustion
pauses observation without lowering quality or creating unbounded retries.
Evidence supports the standard Deck, not a measured population success rate.

Local feedback packages and GitHub Issue templates share a normalized register
with source, version, commit, Run, Flow, environment, reproduction, severity,
owner, evidence, and disposition. Packages are locally reviewed and submitted
by users; no automatic PPT, image, full-log, or credential upload is introduced.
Online reports may start with unknown diagnostic fields; missing information
is triaged rather than fabricated. Deduplication preserves source references.

Blocking/severe incidents freeze new promotion. A versioned incident action
plan binds exact actions, target hashes, preconditions, rechecks, and restoration
conditions. A human approves the plan; the existing 80-server CI performs only
listed remote release actions. Changed plans require new approval. An incident
plan can authorize Patch preparation, but publication still requires the
Flow 09 exact-candidate and final-evidence approvals. Pause means holding
channel changes and recording availability status, not deleting a Release or
revoking copies already installed on user machines.

Maintenance requires the stability gate and no unresolved serious incident.
Normal issues may transfer with owner, evidence, and successor references.
Archive preparation inventories all locks, approvals, receipts, issue
dispositions, and stable resolution. The owning SpecNav closure process then
produces actual closure evidence. `archive-lock.json` binds that result; it is
not a substitute for the SpecNav archive action. Archived facts remain immutable.

Planned release utilities own observation validation, feedback normalization,
incident validation, and archive evidence. The lead owns approval presentation
and writes; existing CI and macOS environments own execution and installation
receipts. No new top-level role Skill or telemetry service is introduced.

## Documentation Migration

`README.md`, `AGENTS.md`, `CHANGELOG.md`, and `llmdoc/` become Codex-oriented.
`CLAUDE.md`, `.claude-plugin/`, `commands/`, and `agents/` are removed. Showcase
assets may still mention the historical host that produced them, but no active
installation or runtime contract may target Claude Code.

## File Scope

- `.codex-plugin/plugin.json`
- `.agents/plugins/marketplace.json`
- `skills/ppt/**`
- `skills/ppt-research/**`
- `skills/ppt-content/**`
- `skills/ppt-slide/**`
- `skills/ppt-review/**`
- `skills/ppt-imagegen/**`
- `skills/_shared/index.json`
- `skills/_shared/scripts/**`
- `skills/_shared/assets/preview-template.html`
- `skills/agent-reach/**`
- `skills/gemini-cli/**`
- `.ci/80-server/**`
- `release/schemas/**`
- `release/canary/standard-deck/**`
- `openspec/changes/ppt-agent-codex-plugin-migration/release/**`
- `README.md`
- `AGENTS.md`
- `CHANGELOG.md`
- `llmdoc/**`
- obsolete `.claude-plugin/**`, `commands/**`, `agents/**`, `CLAUDE.md`

## Risks And Mitigations

- Contract drift: keep one lead skill and executable validators.
- Search-first requirement drift: require a minimum Brief before research and
  require both final locks before downstream work.
- Unbounded research: use coverage completion with explicit query, source,
  time, retry, and concurrency budgets.
- Weak or stale evidence: assign stable claim ids, record dates and freshness,
  and use risk-based verification.
- Hidden disagreement: retain contradicting sources and require a user
  decision for critical conflicts.
- Research privacy or copyright leakage: do not silently use authenticated
  sources and retain only necessary metadata, hashes, and short evidence
  extracts.
- Repeated or structure-first material search: prohibit general research in
  Flow 03 and organize content modules without chapter or page assignments.
- Asset loss or uncontrolled copying: inventory first, snapshot only selected
  assets, and preserve source/snapshot hashes.
- Irreproducible charts: require versioned datasets with units, definitions,
  formulas, transformations, and lineage.
- Copyright, privacy, or provider leakage: enforce use-specific asset
  permissions and reference-only defaults for unknown rights.
- Premature style coupling: parallelize semantic curation with style
  exploration and join only for visual-fit finalization.
- Single-outline lock weakness: use conditional narrative candidates,
  fishbone-wide diagnostics, a narrative lock, and a separate whole-deck
  page-spec lock.
- Narrative editing bypass: accept only allowlisted localhost operations,
  validate server-side, reject stale hashes, and never treat browser state or
  HTML existence as authority.
- Page identity drift after reorder: use stable page ids and derive display
  numbers from the current sequence.
- Text and layout mismatch: lock near-final visible copy against semantic
  region capacity before generating low-quality layouts.
- Hidden narrative overload: quantify page, priority, and speaking alternatives
  and require a decision instead of silent expansion, deletion, or font
  reduction.
- Generated pseudo-text or wrong data in layout previews: keep exact copy,
  charts, values, Logos, and citations in a deterministic content layer.
- Flat preview cannot reproduce approved layout: retain visual/content layers,
  recipes, selected versions, and the flattened proof image in one lock.
- Global layout failure after full-deck generation: require a three-page user
  calibration before the remaining pages start.
- Unbounded aesthetic regeneration: permit at most two problem-directed
  automatic repair rounds and retain immutable versions.
- Automatic repair damages good regions: require preserved/editable regions
  and reject critical metric regression.
- Hidden layout debt: require every reproducible Issue to reach zero and keep
  optional Suggestions separate.
- One failed page wastes completed work: persist page state, continue unrelated
  pages, and resume only failed or invalidated work.
- Provider outage mistaken for approval: allow explicit placeholders for
  content review but forbid calibration and layout locking.
- Generic image behavior leaking into deck production: expose named PPT
  stages, profiles, locks, hard stops, and prompt constraints instead of a raw
  provider wrapper.
- Layout drift between low- and high-quality generation: require the approved
  layout preview as a final-render reference and reject unapproved composition
  changes.
- High-cost batch rework: require whole-deck layout approval and a three-page
  highest-quality calibration gate before full rendering.
- Duplicate generation after interruption: hash every page request and resume
  only invalidated, failed, or changed pages.
- Provider or model drift after calibration: lock configuration and require the
  full three-page final calibration again after any change.
- False 4K claims: preserve native output, detect decoded dimensions, and label
  deterministic `3840x2160` derivatives as `UPSCALED_4K`.
- Final repair compounds upscaling artifacts: always repair from native source
  versions and derive standard 4K outputs afterward.
- High-quality batch cost drift: estimate calls, repair reserve, time, and
  concurrency and stop when approved assumptions no longer hold.
- Partial final-image failure: retain successful page versions and resume only
  failed, stale, invalidated, changed, or Hash-mismatched pages.
- Hidden final-image debt: require every blocking Issue to reach zero and keep
  optional Suggestions separate.
- Credential leakage: accept credentials only from process environment,
  explicit runtime flags, or token files and exclude them from stdout,
  manifests, and metadata.
- Resource path breakage after install: validate from `/tmp` and installed cache.
- Lost hard stops: encode approval fields and explicit stop conditions.
- Partial delivery: stage and atomically replace output.
- False review confidence: retain Gemini-first review and technical-only fallback.
- Accidental release from development state: require one committed exact-SHA
  `release-request.json`; ordinary `main` merges cannot release.
- Incomplete candidate evidence: aggregate every mandatory gate and include
  archive, checksums, Manifest, SBOM, provenance, install, Canary, migration,
  limitation, and rollback evidence.
- CI credential leakage: keep release credentials only in the 80-server Secret
  Store with least privilege and redacted logs.
- RC approval overreach: separate RC publication approval from formal
  promotion approval and bind both to exact immutable evidence.
- Provider-backed release regression: run one fixed public complete real Deck
  for every RC with hard budget, model, Profile, dimension, time, and quality
  gates.
- Server-only false confidence: require a second clean macOS Codex install,
  new-task discovery, routing, full Canary, uninstall, and reinstall receipt.
- Hidden RC-to-final change: permit only version metadata and Changelog
  promotion differences and compare every runtime and test Hash.
- Unverified upgrades: separate `main`, RC, immutable tags, and
  `release/stable`, and reconcile stable to the exact formal archive Hash.
- Legacy installation conflict: require clean Claude `1.x` removal and Codex
  `2.x` install rather than a compatibility layer.
- Destructive rollback: preserve bad tags and Releases, move only stable after
  emergency approval, and recover through a new Patch RC.
- False release completion: require formal Release, complete attachments, both
  installation receipts, full real Canary, stable verification, zero Issues,
  second approval, and `release-lock.json`.

## Validation

- SpecNav requirements and development contracts.
- Flow 02 fixtures for two-pass clarification, conditional plan approval,
  source-tier policy, claim provenance, risk verification, coverage/budget
  exhaustion, conflict/gap handling, dual-lock approval, resume, and
  invalidation.
- Flow 03 fixtures for inventory, selected snapshots, deterministic
  derivatives, information-claim modules, priority, data-pack reproducibility,
  asset permissions, parallel style join, research amendments, conditional
  decisions, material freeze, resume, and targeted invalidation.
- Flow 04 fixtures for conditional narrative candidates, fishbone rendering,
  controlled operations, localhost isolation, stable page ids, semantic layout
  grammar, near-final copy, deck diagnostics, budget decisions, dual locks,
  stale-session rejection, resume, and targeted invalidation.
- Flow 05 fixtures for hybrid layers, exact content, layout calibration,
  annotation geometry, repair routing, two-round limits, immutable versions,
  page-spec amendments, zero-Issue gates, partial failure, Provider fallback,
  layered locks, resume, and targeted invalidation.
- Flow 06 fixtures for mixed render-mode planning, controlled layout
  refinement, three-page highest-quality calibration, Provider configuration
  locking, native/standard-4K provenance, deterministic and visual gates,
  two-round repair, content amendments, Provider outage, partial failure,
  budget-aware concurrency, final review, zero-Issue locking, resume, and
  targeted invalidation.
- Flow 07 fixtures for pinned-source Yao migration, prepare adaptation,
  structured authority, Manifest rebuild, native objects, independent bitmaps,
  record/finalize, false-flattening rejection, validation, review, resume,
  invalidation, and editable-PPT locking.
- Flow 08 fixtures for exact PPTX copy, reconstructed-preview HTML, notes,
  request-only PDF/4K lineage, sibling staging, atomic replacement, previous
  output preservation, validation, privacy, technical readiness, explicit
  acceptance, resume, invalidation, and delivery locking.
- Flow 09 fixtures for release request and version policy, exact-SHA CI,
  complete gate aggregation and evidence package, both approvals, immutable RC
  and formal publication, full real Canary, dual installation receipts,
  metadata-only promotion, channel separation, clean migration, rollback,
  resume, invalidation, stable resolution, and release locking.
- Flow 10 fixtures for exact-release observation, three spaced batches,
  counter reset, missing/duplicate receipts, dual feedback redaction and
  deduplication, incident revision and CI authority, retained Flow 09 approvals,
  budget pause, maintenance transfers, stale archive inputs, and actual closure.
- Official Codex plugin validator and skill quick validators.
- JSON/YAML/XML/static scans.
- Unit and red-team fixtures for path and delivery gates.
- Dry-run, profile, prompt-safety, metadata, and invalid-combination checks for
  `ppt-imagegen`.
- Yao Governed Skill IR, trigger/output eval, resource-boundary, governance,
  trust, package/install, drift, and Review Studio evidence.
- Representative existing run delivery.
- Exact-ref server and macOS marketplace install, new-task Skill discovery,
  formal-tag installation, stable-ref installation, full fixed release Canary,
  clean migration, uninstall/reinstall, and rollback recovery.
