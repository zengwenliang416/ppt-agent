# Change: Migrate PPT Agent To A Codex Plugin

## Why

The repository is currently packaged around Claude Code-specific plugin
entrypoints (`.claude-plugin/`, `commands/`, and `agents/`). The target runtime
is Codex, whose plugin contract uses `.codex-plugin/plugin.json` and
skill-centered orchestration.

Maintaining two orchestration layers would duplicate the workflow contract and
allow the Claude and Codex implementations to drift. The migration therefore
adopts Codex as the only supported runtime shape.

The existing Init phase also assumes that every request immediately starts a
complete deck and selects a fixed style before understanding the current
workspace. The Codex plugin needs an evidence-backed request intake that can
route style exploration, existing-deck work, resume, and full deck production
without forcing unnecessary questions.

The current requirement phase searches a broad topic before it knows the
presentation purpose or audience, asks a fixed batch of questions, writes an
unstructured summary, and treats the existence of `requirements.md` as enough
to resume into material collection. It does not provide claim-level evidence,
research coverage, conflict handling, explicit approval locks, or targeted
invalidation when the brief changes.

The current material phase then repeats web research by guessed section,
merges free-form Markdown, and treats `materials.md` existence as enough to
start outline generation. It has no structured content modules, reproducible
datasets, asset Hashes, usage permissions, selected snapshots, overload gate,
or targeted invalidation.

The current outline phase generates one `outline.json`, shows a digital
sticky-note list, and treats an `approved` Boolean as the complete narrative
gate. It does not compare genuinely different structures when needed, show the
complete deck as one narrative system, validate near-final text against
semantic layout capacity, preserve page identities, support controlled edits,
separate narrative approval from page-spec approval, or diagnose evidence,
permission, density, timing, and transition failures.

The current layout-preview concept also treats each page as one generated
image. That cannot guarantee exact copy, data, charts, Logos, or asset
placement; it cannot reconstruct the approved layout from separate layers,
route deterministic and generative repairs differently, retain comparable
versions, or prove that the user approved a zero-Issue whole-deck composition.

The current highest-quality image step is also underspecified. It does not
define which pages render as visual layers versus full slides, how final detail
may improve without redesigning the approved layout, how Provider configuration
is calibrated and locked, how native output differs from deterministic 4K
derivatives, or how cost, partial failure, repair, and final image approval are
governed.

The current downstream slide role also assumes a project-specific SVG path and
does not define object-level editable PowerPoint reconstruction. The approved
workflow now requires the proven `image-to-editable-ppt-skill` runtime to be
adapted into the plugin, while using the already approved page specifications,
layers, assets, and final images instead of re-inferring the deck from pixels.
Without a governed migration, the plugin could ship flattened images, duplicate
workflow state, retain a second image backend with private credential reads, or
depend on a separately installed mutable Skill.

The current delivery runtime is also coupled to the obsolete SVG workflow. It
requires `slide-*.svg` and legacy review Markdown, permits
`accepted_with_warning`, constructs a new PPTX by embedding each full-slide SVG,
and derives notes from `outline.json`. After Flow 07, that behavior would
replace the approved object-level editable PPTX with a different deck and could
hide reconstruction differences in the preview. Delivery must instead package
the exact editable deck, its reconstructed previews and approved notes, and
requested derivatives as one atomic, Hash-verified transaction.

The plugin must also own its presentation image-generation workflow. Depending
on a separately installed global `newapi-imagegen` skill would make the package
non-portable and would not provide the style lock, layout lock, calibration,
quality tiers, and per-slide resume behavior required for PPT production.

The existing repository also lacks a governed Codex release pipeline. It has
no immutable Git release history, no exact-SHA candidate request, no RC
policy, no complete supply-chain evidence, no dual-environment installation
receipt, no real end-to-end release Canary, no stable-channel promotion gate,
and no auditable rollback or release lock. Treating a successful local build
or an ordinary `main` merge as a release would expose unverified plugin state.

## What Changes

- Add a Codex plugin manifest under `.codex-plugin/plugin.json`.
- Move the orchestration contract into a primary `ppt` skill and upgrade Phase
  1 to request capture, workspace discovery, intent routing, minimal blocking
  questions, and safe run initialization.
- Convert the four reusable agent roles into Codex skills for research,
  content, slide generation, and review.
- Replace Phase 2 with two-pass clarification and complete research. Add
  conditional research-plan approval, isolated research tracks, claim-level
  provenance, risk-based verification, coverage and budget gates, conflict and
  gap handling, one research review surface, and independent research and
  requirements locks.
- Start visual style exploration only after the approved research and
  requirements locks are valid.
- Replace repeated material search with `ppt-content` material curation,
  deterministic asset processing, information-claim modules, reproducible
  datasets, use-specific asset permissions, parallel style joining,
  conditional material approval, and a hash-valid material freeze.
- Replace sticky-note outline approval with an interactive fishbone review
  surface, conditional narrative variants, controlled page and section edits,
  near-final on-slide copy, semantic layout wireframes, deck-level diagnostics,
  and independent `narrative-lock.json` and `page-spec-lock.json` approvals.
- Add an ephemeral localhost-only narrative review service with allowlisted
  operations, server-side validation, Run path isolation, atomic writes,
  stale-session rejection, and a static post-approval snapshot.
- Replace flat generated layout previews with low-cost Provider visual layers,
  deterministic real-content layers, reproducible composition recipes, a
  three-page user calibration, region annotations, automatic layered repair,
  at most two immutable repair rounds, version comparison, page-spec amendment
  routing, Issue-zero whole-deck approval, Provider placeholders that block
  locking, and a complete layered `layout-lock.json`.
- Share the localhost review transport between narrative and layout workflows
  while keeping operation schemas, validation, and state separate.
- Add Flow 06 highest-quality page rendering with a per-page mixed render-mode
  plan, controlled layout refinement, a three-page final calibration Hard Stop,
  Provider/model/Profile locking, native and standard-4K provenance, bounded
  targeted repair, budget-aware concurrency, partial-failure resume, zero-Issue
  whole-deck approval, and `final-image-lock.json`.
- Reuse the localhost review transport for final-image review while keeping a
  separate Flow 06 operation schema and durable state.
- Add Flow 07 object-level editable PowerPoint reconstruction by adapting
  `ningzimu/image-to-editable-ppt-skill` at pinned commit
  `fb869763127fd31ba7288d905671ffc4ea542f60` into plugin-owned
  `skills/ppt-slide`.
- Preserve the upstream `editppt` page Manifest, page-worker,
  dispatch/record/finalize, validation, resume, and final assembly strengths
  while removing its generic conversion route and independent image backend.
- Make structured page content and data the reconstruction authority, layered
  layout geometry the composition authority, and selected final images visual
  references. Use OCR only for validation or explicitly missing evidence.
- Require native editable text, simple shapes, supported tables, charts,
  formulas, and notes; allow complex visuals only as independent,
  provenance-backed bitmap objects; reject full-slide raster backgrounds with
  editable overlays.
- Add page/deck deterministic and visual gates, zero blocking Issues,
  dependency-scoped resume and invalidation, a local editable-PPT review, and
  explicit `editable-ppt-lock.json`.
- Generate and optimize `ppt-slide` through `yao-meta-skill` in Governed mode,
  with the plugin Skill directory as the locked target and the Yao engine
  read-only.
- Add Flow 08 final delivery packaging driven by `editable-ppt-lock.json` and
  a normalized `delivery-request.json`.
- Replace the implementation behind `deliver-deck.mjs` so it copies the exact
  approved editable PPTX, builds a local preview from reconstructed pages,
  exports approved notes, optionally derives PDF and standard-4K packages,
  stages output atomically, and preserves the previous valid package on
  failure.
- Remove legacy SVG input, SVG review, `accepted_with_warning`, SVG-embedded
  PPTX, and `outline.json` note-inference delivery behavior.
- Add technical `delivery-manifest.json` and explicit user
  `delivery-lock.json` with complete file inventories, Hashes, lineage,
  requested-format satisfaction, zero-Issue state, and rollback evidence.
- Keep `ppt-review` out of the sequential Flow 08 state. It may remain an
  optional verifier inside earlier owning flows but cannot approve, repair,
  select, deliver, or write locks.
- Add a bundled `ppt-imagegen` skill for two approved presentation workflows:
  low-cost style selection and per-page image production after content and
  layout approval.
- Add three image profiles: low-quality `style-preview`, reviewable
  `layout-preview`, and highest-quality `final-render`.
- Add `style-lock.json`, `layout-lock.json`, a three-page highest-quality
  calibration gate, per-slide request hashes, incremental resume, and
  page-scoped repair.
- Generate `ppt-imagegen` through `yao-meta-skill` in Governed mode with Skill
  IR, trigger/output evals, trust evidence, lifecycle metadata, package/install
  checks, and Review Studio.
- Replace Claude-specific `Task` and `SendMessage` instructions with
  model-neutral file contracts and Codex collaboration guidance.
- Resolve scripts, references, styles, and assets relative to the installed
  plugin package instead of the caller's current working directory.
- Add repository marketplace metadata for local/team installation.
- Remove obsolete Claude runtime entrypoints after their behavior is fully
  represented by Codex skills.
- Preserve the existing run directory, resume checkpoints, review semantics,
  and executable delivery path.
- Add Flow 09 with `v2.0.0` as the first Codex-only release and require an RC
  for every Major, Minor, and Patch version.
- Add a versioned `release-request.json` as the only RC trigger, binding the
  exact commit, version, gates, fixed Canary, Provider budget, refs, artifact
  profile, and rollback target.
- Make the 80-server CI service the only remote release actor and keep all
  GitHub credentials in its least-privilege Secret Store.
- Add two explicit approval gates: one before publishing the RC and one after
  clean 80-server plus macOS Codex installation and full real Canary evidence.
- Produce complete verifiable RC and formal Release packages with plugin
  archive, checksums, Manifest, SBOM, provenance, validation, install, Canary,
  migration, limitation, and rollback evidence.
- Require every RC to run one fixed public real Provider-backed Deck through
  Flow 01 to Flow 08; mocks remain supporting evidence only.
- Promote RC to final only through an allowlisted version-metadata and
  Changelog diff while keeping Skills, scripts, resources, tests, schemas, and
  runtime behavior Hash-identical.
- Keep immutable tags as version authority and use separate RC and
  `release/stable` refs so unverified `main` or RC state cannot reach normal
  upgrades.
- Use clean migration from Claude `1.x` to Codex `2.x`, preserving historical
  Runs but not active dual-runtime compatibility.
- Add emergency stable-channel rollback to the last-known-good immutable
  Release followed by a forward Patch RC, never tag deletion or version reuse.
- Add final `release-lock.json` binding GitHub Release, attachments, both
  installation receipts, the fixed real Canary, stable resolution, zero-Issue
  state, and explicit approval.
- Add Flow 10 with global versioned stability criteria, three consecutive
  real Canary batches at least 24 hours apart, local and GitHub feedback,
  human-approved incident plans, maintenance transfers, and archive evidence.
- Keep Flow 09 and Flow 10 in the release lifecycle, separate from each user
  deck Run; retain RC/formal approvals during incident-driven Patch recovery.

## Scope

This change covers plugin packaging, Phase 1 intake and routing, Flow 02
requirements research and evidence locking, Flow 03 material curation and
structured content packaging, Flow 04 narrative fishbone planning and page
specification locking, Flow 05 hybrid layout preview and layout locking, Flow
06 highest-quality page images and final image locking, Flow 07 object-level
editable PowerPoint reconstruction and locking, Flow 08 atomic final delivery
packaging and acceptance locking, the governed presentation image-generation
workflow, the governed `ppt-slide` migration, runtime path resolution,
validation, Flow 09 RC/formal GitHub release and repository marketplace
promotion through the 80-server CI service, dual-environment installation and
real-Canary verification, rollback, release locking, Flow 10 observation,
incident handling, maintenance and SpecNav closure contracts, installation
documentation, and migration of existing maintainer documentation.

It does not add a general-purpose image/PDF/scanned-PPT conversion route, add an
MCP server, bundle provider credentials, publish to a public hosted plugin
marketplace, deploy a hosted service, or modify historical generated deck runs.
This requirements-recording step does not execute publication, paid Canary,
installation, or actual archive/closure.

## Compatibility

Backward compatibility with Claude Code plugin entrypoints is intentionally not
preserved. Migration uses a clean Codex `2.x` installation rather than an
in-place compatibility layer. Existing generated artifacts remain readable and
resumable only when they satisfy the current run contracts.
