# Flow 03 Decision: Material Curation And Structured Content Pack

## Status

- Decision state: confirmed
- Confirmed by: user
- Confirmed at: 2026-08-28
- Parent change: `ppt-agent-codex-plugin-migration`
- Scope: third plugin workflow only

This record confirms the material-curation and structured content-pack flow.
It does not approve outline planning, page allocation, downstream slide
processing, complete prototype handoff, development, or implementation.

## Purpose And Boundary

Flow 03 converts approved Flow 02 research, user-provided files, workspace
assets, and the selected visual direction into a deterministic,
outline-consumable material package.

It does not repeat general research, decide the final chapter sequence, assign
content to slide numbers, or generate final visual assets.

The final narrative, section structure, and per-page allocation remain owned by
the next outline workflow.

## Inputs

The flow requires current, hash-valid upstream state:

- `research-lock.json`
- `requirements-lock.json`
- `research/claims.jsonl`
- `research/sources.jsonl`
- `research-gaps.json`
- `context-inventory.json`
- the approved `style-lock.json` or the hash of explicit style constraints

Semantic curation and asset inventory may begin after the research and
requirements locks are valid. When style is not explicit, they run in parallel
with Flow 01 style exploration and join after the style lock is approved.

## Ownership

`ppt-content` owns Flow 03 through a `material-pack` mode.

It owns:

- semantic curation;
- information-claim modules;
- material priority;
- coverage analysis;
- visual-opportunity candidates;
- final material-package assembly.

Deterministic scripts own:

- file inventory and hashing;
- selected-asset snapshots;
- document, slide, and table extraction;
- OCR candidates;
- thumbnails and contact sheets;
- non-semantic format normalization;
- data-pack validation;
- material-freeze validation.

`ppt-research` is called only through the approved gap-amendment path. It does
not own the material package.

No new top-level `ppt-material` Skill is added.

## Asset Inventory And Selected Snapshots

The workflow does not copy every discovered file into the Run.

Initial inventory records:

- original path;
- content hash;
- file type and size;
- page, sheet, or slide count when relevant;
- image dimensions, color space, and transparency when relevant;
- source and owner;
- license or usage basis;
- sensitivity;
- availability and parse status.

Only assets selected by an approved content module are copied into the Run.
Each snapshot records the source hash, snapshot hash, copy time, and owning
module.

Large, sensitive, private, or license-unknown files are not copied
automatically. Symbolic links are not durable authority.

## Deterministic Derivatives

Flow 03 may create reproducible, non-creative derivatives:

- extract text and structure from PDF, DOCX, PPTX, and supported documents;
- extract and normalize tables to CSV or JSON;
- generate image thumbnails and contact sheets;
- inspect image dimensions, color space, and transparency;
- perform non-semantic format conversion;
- run OCR as a candidate extraction.

Every derivative records the tool and version, parameters, input hash, output
hash, and relationship to the original asset.

OCR output includes confidence and never replaces the source text without
verification.

Flow 03 may not generate creative images, retouch artwork, invent data,
rewrite factual meaning, or decide final slide layouts.

## Information-Claim Modules

`content-modules.json` is organized as information-claim modules rather than
file types, chapters, or slide pages.

Each module records:

- stable `module_id`;
- one candidate core message;
- supporting and conflicting `claim_ids`;
- linked `dataset_ids`;
- cases, quotes, and asset ids;
- audience relevance and intended use;
- information density and estimated speaking time;
- visual complexity and candidate visual forms;
- prerequisites, conflicts, limitations, and alternatives;
- priority;
- upstream hashes and invalidation conditions.

Modules do not contain final section order, page index, or locked layout.

## Material Priority

The complete inventory remains available. The workflow does not silently
delete lower-priority materials.

Every material or module is classified:

- `must-use`: explicitly required or necessary for a core conclusion;
- `recommended`: high-value and appropriate for the main narrative;
- `reserve`: valid but optional because of page or time limits;
- `forbidden`: stale, unsupported, unlicensed, sensitive, out of scope,
  duplicated, or inconsistent with approved locks.

Ranking considers Brief relevance, evidence strength, freshness, audience fit,
visual value, uniqueness, license availability, page-space cost, and speaking
time.

Every downgrade and forbidden decision retains its reason.

## Reproducible Data Pack

Charts, metric cards, quantitative timelines, and comparison tables may consume
only versioned data under `materials/data-pack/`.

Each dataset records:

- stable `dataset_id`;
- original values;
- units, currency, and statistical definition;
- time range and fact cutoff;
- missing-value policy;
- supporting `claim_ids` and source ids;
- transformations and formulas;
- tool and version;
- input and output hashes.

Sorting, aggregation, percentages, growth rates, currency conversion, unit
conversion, and filtering are explicit transformations.

OCR values, model estimates, or manual guesses cannot enter a final dataset
until verified against the source.

The flow rejects silent axis truncation, mixed definitions, omitted units, and
unrecorded derived values.

## Asset Usage Policy

Every asset separately records permission for:

- `local_analysis`;
- `provider_reference`;
- `final_embed`;
- `external_publish`.

Default policy:

- User-designated Logos, product screenshots, and brand assets may be used in
  the current deck, but external-provider upload is evaluated separately.
- Unknown-license web images are `reference_only`; they are neither embedded in
  final output nor uploaded to an external image provider.
- Openly licensed or user-confirmed authorized assets may be embedded subject
  to recorded restrictions.
- Internal, private, or sensitive assets are not uploaded to an external
  provider by default.

User permission does not cause the plugin to make an unsupported ownership or
copyright claim.

## Parallel Style Join

After valid Flow 02 locks:

1. semantic modules and asset inventory may run in parallel with style
   exploration;
2. semantic modules remain independent of style candidates;
3. after `style-lock.json` is valid, visual-fit scores, selected assets,
   derivatives, and snapshots are finalized;
4. the material freeze references the current style lock or explicit style
   constraint hash.

A style change invalidates visual-fit decisions, selected visual assets, and
style-dependent derivatives. It does not invalidate still-correct Claims,
datasets, or semantic modules.

## Gap Amendment

Flow 03 never performs unconstrained general search.

When a material gap is found:

- A small gap inside the approved research plan, source policy, and remaining
  budget may call `ppt-research` for a targeted amendment.
- The amendment writes `research-amendment.json`, appends source and Claim
  evidence, and recalculates affected research and requirements locks.
- A new topic, critical conflict, fact-cutoff change, source-policy change, or
  insufficient budget reopens Flow 02 for approval.

No amendment enters the material package until the affected upstream locks are
valid again.

## Coverage And Conditional Approval

Flow 03 has a conditional rather than mandatory user stop.

Normal path:

- all `must-use` requirements have usable modules;
- all factual modules reference allowed Claims;
- all quantitative visuals reference valid datasets;
- selected assets have valid snapshots and usage permissions;
- no forbidden asset is included;
- style-dependent selections match the current style hash;
- load is compatible with the approved page and speaking-time budget.

The validator writes `material-freeze.json` with
`approval_required=false`. This is machine validation, not a false claim of
user approval.

The workflow stops for a user decision when:

- a `must-use` item is missing;
- an asset has unclear license or sensitivity;
- content is materially overloaded;
- important candidates are mutually exclusive;
- an upstream amendment requires approval;
- the user requested explicit material review.

The decision is written to `material-decisions.json`; the package is rebuilt
and frozen with `approval_required=true` and the explicit decision hash.

## Material Review

The workflow always generates `material-review.html` for human inspection,
even when approval is not required.

It shows:

- Brief and upstream lock status;
- content modules and priority;
- Claim and dataset coverage;
- asset inventory, snapshots, and usage permissions;
- style-fit results;
- overload, conflicts, and gaps;
- conditional decisions when present.

## Resume And Invalidation

Resume validates input hashes, derivative lineage, selected snapshots, package
hash, and freeze status.

- A Claim change rebuilds only modules and datasets that reference the Claim.
- A page/time-budget change recalculates priority and coverage without
  reparsing unrelated assets.
- A style change recalculates visual fit, selected assets, and
  style-dependent derivatives.
- An original file change invalidates only its snapshot, derivatives, and
  dependent modules.
- An asset-permission change immediately blocks disallowed provider upload,
  final embedding, or external publication.
- A material-package hash mismatch blocks outline planning.

`materials.md` existence is not a completion gate.

## Owned Artifacts

- `materials/asset-inventory.json`
- `materials/asset-usage-policy.json`
- `materials/snapshots/`
- `materials/derivatives/`
- `materials/data-pack/`
- `materials/content-modules.json`
- `materials/quote-case-pack.json`
- `materials/visual-opportunities.json`
- `materials/material-coverage.json`
- `materials/material-decisions.json`
- `materials/material-review.html`
- `materials/material-pack.json`
- `materials/material-freeze.json`

## Deferred To Later Flows

- Final narrative and chapter structure
- Page count allocation and page ordering
- Per-page content and layout specification
- The user's downstream `ppt-slide` processing method
- Review and repair beyond the approved image workflow
- Delivery, PPTX/HTML output, installation, and release behavior
