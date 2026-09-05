# Flow 04 Decision: Narrative Fishbone And Page Specification Lock

## Status

- Decision state: confirmed
- Confirmed by: user
- Confirmed at: 2026-08-28
- Parent change: `ppt-agent-codex-plugin-migration`
- Scope: fourth plugin workflow only

This record confirms the narrative-structure and page-specification workflow.
It does not approve low-quality slide rendering, pixel-level layout, final
image generation, downstream `ppt-slide` processing, review, delivery,
development, or implementation.

## Purpose And Boundary

Flow 04 converts the current Brief, evidence locks, style lock, and frozen
material package into:

- an approved deck-level narrative structure;
- stable per-page identities and ordering;
- near-final on-slide copy;
- evidence, dataset, case, quote, and asset assignments;
- structured speaker guidance;
- semantic layout wireframes;
- a whole-deck page-specification lock.

Flow 04 decides what each page says and the semantic arrangement of its
information. It does not decide final pixel coordinates, exact typography
sizes, decorative treatment, or rendered composition. Flow 05 remains
responsible for generating and approving the complete low-quality layout deck.

## Required Inputs

Flow 04 requires current, approved, hash-valid inputs:

- `research-lock.json`;
- `requirements-lock.json`;
- `style-lock.json` or the approved explicit-style constraint hash;
- `materials/material-freeze.json`;
- `materials/material-pack.json`;
- `materials/content-modules.json`;
- `materials/data-pack/`;
- `materials/asset-usage-policy.json`.

Missing, stale, or mismatched upstream locks block narrative planning.
`outline.json`, `outline-preview.md`, or any generated HTML file cannot replace
these inputs.

## Ownership

`ppt-content` owns Flow 04 through two bounded modes:

- `narrative-plan`: framework selection, narrative candidates, section order,
  core conclusions, climax, resolution, and page-budget allocation;
- `page-spec`: stable page ids, near-final page copy, evidence and material
  assignment, speaker guidance, semantic wireframes, density, and transitions.

Deterministic scripts own:

- narrative and page-spec schema validation;
- semantic layout grammar validation;
- fishbone HTML generation;
- deck-level diagnostics;
- local review-service startup and path isolation;
- decision-log validation;
- hash calculation, lock validation, resume, and invalidation.

The lead `ppt` Skill owns review-session orchestration, explicit approval
actions, upstream amendment routing, and the writes of `narrative-lock.json`
and `page-spec-lock.json`.

`ppt-content` cannot approve its own output.

No new top-level narrative or outline Skill is added.

## Narrative Framework And Conditional Variants

The workflow selects an appropriate narrative framework from the approved
purpose, audience, evidence shape, and speaking context. Candidate frameworks
may include:

- Pyramid Principle;
- SCQA;
- PAS;
- teaching progression;
- chronological or process progression;
- launch or transformation arc.

The default path produces one recommended narrative with an explicit
rationale.

Two or three candidates are generated only when there are materially different
valid structures, unresolved emphasis choices, audience tradeoffs, or evidence
conflicts. Each candidate records:

- framework and rationale;
- section and page-budget allocation;
- core messages and climax position;
- material coverage;
- speaking-time estimate;
- strengths, risks, and omitted or reserved materials.

Unselected candidates remain audit artifacts and cannot enter page
specification generation.

## Fishbone Review Model

The workflow always generates one interactive, light-only HTML review surface.

The fishbone uses:

- the main spine for the complete page sequence and narrative progression;
- section markers for setup, tension, proof, climax, resolution, and action;
- upper branches for what a page says;
- lower branches for how the page should communicate it.

Each page node exposes:

- stable `page_id` and current display order;
- section and narrative role;
- one page-level core conclusion;
- near-final title, subtitle, labels, data callouts, captions, and body copy;
- supporting and conflicting `claim_ids`;
- `dataset_ids`, module ids, case ids, quote ids, and asset ids;
- audience purpose and intended response;
- speaker talking points, transition line, and timing estimate;
- semantic layout wireframe;
- information density, visual weight, and complexity;
- validation, permission, overload, conflict, and missing-evidence status.

The review surface supports zoom, section collapse, risk filters, comparison of
conditional narrative candidates, and a page-detail drawer.

It also reports whole-deck diagnostics:

- missing or repeated conclusions;
- broken transitions;
- unsupported factual pages;
- quantitative pages without reproducible datasets;
- unauthorized assets;
- consecutive high-density or high-weight pages;
- page-count and speaking-time overflow;
- missing must-use coverage;
- weak setup, climax, resolution, or call to action.

## Controlled Interactive Editing

The fishbone is a controlled editor, not a freeform document.

Allowed operations include:

- reorder pages or sections;
- add, remove, merge, or split a page;
- change a page conclusion, emphasis, or narrative role;
- move an approved material module between pages;
- assign or remove allowed Claims, datasets, cases, quotes, and assets;
- edit near-final on-slide copy;
- change speaker talking points and transition lines;
- switch semantic layout grammar;
- reorder semantic regions and adjust their relative proportions;
- choose an explicit budget-overload resolution.

Every operation:

1. writes a typed decision with actor, timestamp, target id, before Hash, after
   proposal, and reason;
2. is revalidated against upstream locks, evidence, data, asset permissions,
   page/time budget, style, density, and deck continuity;
3. updates the canonical JSON only after validation succeeds;
4. recalculates dependent hashes and invalidation state.

The browser DOM, browser storage, screenshots, and collaboration messages are
never durable truth.

The editor cannot:

- invent or silently change facts;
- create a quantitative value outside the data pack;
- attach a forbidden or disallowed asset;
- bypass page or time budgets;
- perform pixel-level freeform layout;
- mark an approval without an explicit user action;
- write outside the selected Run.

## Semantic Layout Wireframes

Every page includes a machine-readable semantic region tree and a generated
wireframe thumbnail.

Regions may include:

- title and subtitle;
- core conclusion;
- primary visual;
- chart or metric;
- evidence or comparison;
- process or timeline;
- quote or case;
- supporting copy;
- caption, source, or annotation;
- call to action.

The user may switch layout grammar, change region order, adjust relative
proportions, and select primary versus secondary regions.

The wireframe shows content hierarchy, approximate text lines, density,
material slots, and visual focus. Exact coordinates, font sizes, typography
metrics, decorative elements, and rendered imagery remain downstream work.

The style lock constrains allowed typography roles, density, composition
language, and forbidden elements. A style change invalidates all dependent
wireframe decisions but not still-correct Claims or semantic modules.

## Page Content Granularity

Flow 04 locks near-final on-slide copy:

- title and optional subtitle;
- page-level core sentence;
- visible labels and section headers;
- key data values and units;
- chart or diagram labels;
- captions and short evidence copy;
- calls to action;
- selected visual and asset references.

Long-form explanation remains in structured speaker guidance:

- two or more talking points;
- transition line to the next page;
- estimated timing;
- optional presenter caveats.

The workflow does not require a word-for-word speech script.

Text-capacity validation uses the current style roles and semantic regions. It
cannot pass overload by silently reducing typography below the approved style
or readability rules.

## Two-Stage Approval

Both approvals occur in the same fishbone review surface.

### Narrative Lock

The first approval writes `narrative-lock.json` and locks:

- selected narrative candidate;
- framework and rationale;
- section order;
- page identities and provisional order;
- section and page-budget allocation;
- deck-level core message;
- setup, climax, resolution, and call-to-action positions;
- required material coverage;
- upstream hashes.

Page-specification generation cannot complete without a valid narrative lock.

### Page Specification Lock

After narrative approval, the fishbone expands to the complete page
specifications.

Users make page-scoped decisions, but approval is deck-wide. A page may be
marked reviewed, needs-change, accepted-with-note, or ready. These states help
iteration but do not authorize downstream rendering.

`page-spec-lock.json` is written only when:

- every required page is ready;
- deck order and transitions are valid;
- must-use coverage passes;
- every factual page has allowed Claims;
- every quantitative page has a valid dataset;
- every selected asset has allowed downstream use;
- content fits the approved page and speaking-time budget;
- semantic wireframes pass density and style validation;
- whole-deck rhythm and narrative diagnostics pass;
- the user explicitly approves the complete deck.

The page-spec lock references the narrative lock Hash, current page hashes,
material-freeze Hash, style-lock Hash, requirements-lock Hash, and research-lock
Hash.

`narrative-plan.json`, `page-specs.json`, or review HTML existence cannot
satisfy either approval.

## Budget Overload Decisions

When must-use content cannot fit within the approved page or speaking-time
budget, Flow 04 stops and presents quantified alternatives:

- increase page count;
- move named modules from must-use or recommended to reserve;
- reduce or restructure speaking content.

The review shows the pages, modules, and time affected by each alternative.

The workflow cannot silently:

- add pages;
- shrink text;
- drop must-use content;
- compress timing below the approved speaking assumptions.

A selected alternative updates the appropriate material or requirements
decision and invalidates dependent locks before Flow 04 resumes.

## Local Review Service

Controlled editing uses an ephemeral local review service.

The service:

- binds only to `127.0.0.1`;
- uses a short-lived, Run-scoped token that is not persisted in artifacts;
- accepts only versioned, allowlisted review operations;
- resolves one canonical Run directory and rejects traversal or symlink escape;
- never exposes a general filesystem API;
- never sends review content to an external network;
- performs server-side validation before atomic writes;
- rejects stale before-Hash operations and conflicting sessions;
- stops after approval, timeout, explicit close, or orchestrator cancellation.

After approval, the workflow writes a static offline HTML snapshot for audit.
The static snapshot is not editable authority.

## Resume And Targeted Invalidation

Every page has a stable `page_id` independent of its display order. Reordering
changes page numbers without changing page identities.

Resume validates every upstream lock, candidate, plan, page spec, decision,
and lock Hash before reusing work.

Targeted invalidation rules include:

- purpose, audience, or deck-level core-message change invalidates both locks
  and all downstream page work;
- narrative framework, section order, or climax change invalidates the
  narrative lock and affected page specifications;
- page reorder recalculates transitions and deck diagnostics;
- one page's copy, Claims, datasets, assets, or wireframe change invalidates
  that page and dependent downstream layout artifacts;
- requirements page/time-budget change preserves evidence but invalidates both
  Flow 04 locks;
- material-freeze change invalidates dependent pages and coverage;
- style-lock change invalidates semantic wireframes and every downstream layout
  while preserving valid narrative semantics;
- permission changes immediately block affected page specifications;
- stale review decisions or browser sessions cannot recreate approval.

Unchanged pages retain stable ids, hashes, and reviewed state when their
dependencies remain valid.

## State Model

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

The mandatory user stops are:

1. approve the selected narrative structure and `narrative-lock.json`;
2. approve the complete page specification set and `page-spec-lock.json`.

Conditional stops include narrative-candidate selection and budget overload
resolution.

## Artifacts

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

Flow 05 may start only from a valid `page-spec-lock.json`. The active Codex
workflow does not use `outline.json.approved`, `outline-preview.md`, or HTML
file existence as a Flow 04 gate.
