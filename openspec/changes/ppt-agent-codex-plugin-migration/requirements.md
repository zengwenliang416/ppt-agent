# Requirements: ppt-agent-codex-plugin-migration

## Summary

Migrate PPT Agent from a Claude Code-specific Markdown plugin into an
installable Codex plugin. Upgrade Phase 1 from argument-only initialization to
request intake, workspace discovery, intent routing, and safe run
initialization. Replace the current search-first requirement phase with
two-pass clarification, complete research, claim-level provenance, conditional
research-plan approval, and explicit research and requirements locks. Replace
free-form material collection with deterministic asset inventory, reproducible
data, information-claim modules, conditional material approval, and a frozen
structured content package. Replace the outline file and sticky-note approval
with an interactive narrative fishbone, controlled page-spec editing,
semantic wireframes, deck diagnostics, and independently approved narrative
and page-spec locks. Replace the single-image layout preview with a hybrid
visual/content-layer workflow, three-page layout calibration, visual
annotation, bounded repair, version comparison, zero-Issue whole-deck approval,
and a reproducible layered layout lock. Add a highest-quality page-image stage
with per-page mixed rendering, controlled layout refinement, three-page final
calibration, Provider locking, truthful native/4K provenance, bounded repair,
budget-aware resume, and a zero-Issue final image lock. Add a governed
object-level editable-PPT stage that adapts the pinned
`image-to-editable-ppt-skill` runtime into plugin-owned `ppt-slide`, consumes
structured locks before visual inference, rebuilds every page from an
authoritative Manifest, and writes `editable-ppt-lock.json`. Replace the
legacy SVG-centric delivery step with an atomic standard-professional package
that copies the approved editable PPTX, builds a local preview and notes,
exports requested optional formats, writes `delivery-manifest.json`, and stops
for explicit `delivery-lock.json`. Add an 80-server CI-governed RC and formal
release workflow with two approval gates, complete verifiable packages,
dual-environment installation receipts, a fixed real Provider-backed Canary,
immutable GitHub Releases, a controlled `release/stable` channel, emergency
rollback, and final `release-lock.json`. Bundle a
presentation-specific NewAPI-compatible image generation skill for visual-direction
exploration and slide imagery while preserving the artifact state machine,
review behavior, and validated delivery outputs. Flow 10 adds post-release
observation, dual feedback entry points, incident-plan approval, maintenance,
and evidence-backed SpecNav archive. Flow 01 through Flow 08 are the deck Run
workflow; Flow 09 and Flow 10 are the plugin release lifecycle.

## Requirements Progress

- Overall status: in progress
- Confirmed flow: `requirements/flow-01-request-entry-and-imagegen.md`
- Confirmed flow: `requirements/flow-02-requirements-research-and-evidence-lock.md`
- Confirmed flow: `requirements/flow-03-material-curation-and-content-pack.md`
- Confirmed flow: `requirements/flow-04-narrative-fishbone-and-page-spec-lock.md`
- Confirmed flow: `requirements/flow-05-hybrid-layout-preview-and-layout-lock.md`
- Confirmed flow: `requirements/flow-06-highest-quality-page-images-and-final-image-lock.md`
- Confirmed flow: `requirements/flow-07-editable-ppt-reconstruction-and-lock.md`
- Confirmed flow: `requirements/flow-08-final-delivery-package-and-lock.md`
- Confirmed flow: `requirements/flow-09-ci-release-install-verification-and-lock.md`
- Confirmed flow: `requirements/flow-10-post-release-operations-and-archive.md`
- Flow 01 through Flow 10 are recorded in this same SpecNav change; no further
  workflow interview is required for this agreed scope.
- Requirements, prototype handoff, development tasks, and implementation are
  not complete until cumulative cross-flow consistency and the owning SpecNav
  contracts return `ok: true`; confirmed design is not implementation evidence.

## Users & Actors

- A Codex user asking to research, outline, design, review, resume, or deliver a PPT.
- The lead `ppt` skill coordinating hard stops and phase transitions.
- The bundled `ppt-imagegen` skill generating presentation visuals through a
  configured NewAPI/OpenAI-compatible image endpoint.
- Bounded research, content, slide, and review skills producing file artifacts.
- Optional external research providers and Gemini CLI review.
- The 80-server CI release service performing the only authorized remote
  release writes.
- A clean macOS Codex verification task proving installed plugin discovery,
  routing, package-relative execution, and the fixed real release Canary.
- GitHub repository tags and Releases plus the repository marketplace RC and
  stable refs.

## In Scope

- `.codex-plugin/plugin.json` with complete Codex interface metadata.
- Repository marketplace entry under `.agents/plugins/marketplace.json`.
- Primary `ppt` skill containing the complete confirmed multi-flow
  orchestration contract.
- Phase 1 request capture, bounded workspace discovery, intent classification,
  minimal blocking questions, route selection, run collision handling, and
  machine-readable intake state.
- Flow 02 two-pass clarification: minimum pre-research questions, complete
  topic research, evidence-driven post-research questions, and one-question-at-
  a-time interaction.
- `brief-draft.json` and `research-plan.json` with research questions, source
  policy, freshness boundaries, claim criticality, completion rules, and
  query/source/time/retry/concurrency budgets.
- Conditional research-plan approval for broad, conflicting, long-running,
  paid, authenticated, private, sensitive, or strict-source work.
- Complete research across background, data, trends, cases, competing
  interpretations, audience expectations, risks, and visual explanation
  opportunities.
- Claim-level evidence with stable `claim_id`, source ids, publication and
  retrieval dates, criticality, freshness, confidence, conflict state,
  limitations, and downstream usage.
- Risk-based verification, coverage-based completion, bounded research
  budgets, critical-gap blocking, and explicit acceptance of non-critical
  gaps.
- One local research review surface with independent `research-lock.json` and
  `requirements-lock.json` approvals.
- Artifact-derived research resume, source/query deduplication, and targeted
  invalidation when purpose, audience, facts, freshness, source policy,
  duration, or tone changes.
- Flow 03 material curation without repeating Flow 02 general research or
  deciding final chapter, slide, or layout structure.
- `ppt-content` `material-pack` mode for information-claim modules, priority,
  coverage, visual opportunities, and final package assembly.
- Asset inventory with source path, Hash, type, dimensions, ownership, license,
  sensitivity, availability, parse status, and use-specific permissions.
- Selected-asset snapshots rather than automatic copying of every discovered
  file.
- Deterministic text/table extraction, OCR candidates, thumbnails, contact
  sheets, format normalization, and lineage metadata without creative
  generation or semantic rewriting.
- Information-claim modules with stable module ids, Claims, datasets, cases,
  assets, audience value, density, speaking time, visual candidates,
  limitations, priority, and invalidation rules.
- Complete material retention with `must-use`, `recommended`, `reserve`, and
  `forbidden` classification and audit reasons.
- A reproducible `data-pack` for every chart, metric, quantitative timeline, or
  comparison table.
- Asset permissions separated into local analysis, provider reference, final
  embedding, and external publication.
- Semantic curation and asset inventory running in parallel with style
  exploration, followed by style-lock-dependent visual-fit selection and
  snapshots.
- Tiered research amendments that reuse Flow 02 for approved targeted gaps and
  reopen Flow 02 for scope, policy, critical conflict, cutoff, or budget
  changes.
- Conditional material approval, an always-generated review surface, and
  `material-freeze.json` as the only downstream completion gate.
- Artifact-derived material resume and targeted invalidation for Claim,
  page/time budget, style, source-file, permission, and package-hash changes.
- Flow 04 narrative planning only after valid research, requirements, style,
  and material locks.
- `ppt-content` `narrative-plan` and `page-spec` modes for framework selection,
  conditional narrative variants, section order, page allocation, near-final
  copy, evidence assignment, speaker guidance, and semantic wireframes.
- One interactive light-only fishbone review surface whose main spine shows
  deck progression, upper branches show page content and evidence, and lower
  branches show semantic layout, density, visual weight, and transitions.
- Controlled editing for page and section reorder, add/remove/merge/split,
  copy changes, approved material reassignment, speaker guidance, layout
  grammar selection, and semantic-region proportions.
- A versioned semantic layout grammar with machine-readable region trees and
  generated wireframe thumbnails. Pixel coordinates, exact typography sizes,
  decorative treatment, and rendered composition remain outside Flow 04.
- Near-final on-slide copy covering titles, core sentences, labels, values,
  chart text, captions, and calls to action, while structured speaker notes
  retain talking points, transitions, timing, and caveats.
- Conditional narrative variants: one recommended structure by default and
  two or three alternatives only when real narrative, audience, evidence, or
  emphasis tradeoffs exist.
- One local review service bound only to `127.0.0.1`, using a short-lived
  Run-scoped token, versioned allowlisted operations, server-side validation,
  path isolation, atomic writes, and no external content transmission.
- Two mandatory approvals in the same fishbone surface:
  `narrative-lock.json` for the deck-level structure and
  `page-spec-lock.json` for the complete page specification set.
- Page-scoped review decisions with whole-deck page-spec locking only after
  narrative continuity, evidence, dataset, asset permission, must-use
  coverage, page/time budget, density, style, and rhythm validation pass.
- Conditional budget decisions that present quantified page expansion,
  material-priority change, and speaking-content reduction alternatives
  instead of silently adding pages, shrinking text, or dropping content.
- Stable `page_id` values independent of display order, appendable decision
  history, artifact-derived resume, stale-session rejection, and dependency-
  scoped invalidation.
- A static offline fishbone snapshot after approval without treating the
  snapshot, browser DOM, browser storage, or HTML file existence as authority.
- Four role skills replacing Claude agent definitions.
- One bundled `ppt-imagegen` skill with package-relative scripts and prompt
  contracts specialized for two business stages only:
  1. low-cost PPT style exploration when the user has not selected a style;
  2. per-page image production after every page's content and layout are
     approved.
- `ppt-imagegen` MUST be created through the local `yao-meta-skill` at
  `/Users/wenliang_zeng/.codex/skills/yao-meta-skill/SKILL.md` using Governed
  mode. The target is `skills/ppt-imagegen`; the Yao engine remains read-only.
- Governed package evidence MUST include Skill IR, trigger positives,
  negatives and near-neighbor cases, output evals, lifecycle ownership,
  `review_cadence: per-release`, a `trust report`,
  `reports/output_quality_scorecard.md`, package/install checks, drift checks,
  and Review Studio. Unavailable provider, telemetry, approval, benchmark, or
  model-execution evidence is labeled `missing evidence`.
- File-backed evaluation inputs MUST preserve the labels `file-backed fixture`
  and `input_files`. The skill MUST declare its `output contract` and
  `rollback boundary`.
- Three named image profiles:
  - `style-preview`: low-cost, low-quality 16:9 images for comparing 4-6
    materially different visual directions;
  - `layout-preview`: reviewable but non-final 16:9 images for validating every
    page's content placement, composition, density, and deck rhythm;
  - `final-render`: the provider's highest supported native 16:9 quality for
    approved pages.
- Style exploration MUST use focused questions plus current workspace evidence,
  generate 4-6 directions that differ in composition and visual language
  rather than color alone, produce a local selection surface, and stop for
  explicit user approval.
- When style is not explicit, style exploration MUST start after the Flow 02
  research and requirements locks are approved.
- Style approval MUST produce `style-lock.json`, `style-guide.md`, and an
  approved style master with hashes, palette, composition, imagery, density,
  allowed elements, forbidden elements, and any approved mixed-direction
  traits.
- Flow 05 only starts from current research, requirements, style, material,
  narrative, and whole-deck page-spec locks.
- `layout-preview` MUST use hybrid composition:
  1. a low-cost Provider visual layer for background and primary visual;
  2. a deterministic content layer for exact text, data, charts, Logos,
     citations, and approved assets;
  3. a versioned composition recipe for geometry, layers, crop, masks,
     alignment, spacing, and style-role references.
- The complete review deck MUST use `1280x720` composites. Provider-requested,
  decoded visual-layer, content-layer, and final composite dimensions MUST be
  recorded separately.
- Gallery and filmstrip thumbnails MUST be deterministically derived without
  new Provider calls. Complex or blurred pages MAY receive page-scoped enhanced
  visual previews while preserving the composition recipe.
- Before full-deck layout generation, Flow 05 MUST generate cover,
  representative-content, and most-complex previews and stop for explicit user
  approval in `layout-smoke-approval.json`.
- The three-page layout calibration MUST be distinguished from the later
  highest-quality calibration. It validates the low-cost composition and
  mixed-rendering mechanism rather than final model fidelity.
- The review surface MUST reuse the localhost-only controlled-review
  infrastructure and provide gallery, filmstrip, presentation,
  version-difference, and visual-annotation views.
- Page revisions MUST use bounded region annotations, structured issue types,
  desired results, preserved regions, and editable regions.
- Repair MUST automatically route exact text, data, Logo, asset, geometry, and
  composition changes to deterministic rendering and visual-background or
  primary-visual changes to Provider editing.
- Each page MUST allow at most two complete automatic design-repair rounds.
  Provider transport retries are tracked separately. Each round MUST preserve
  unaffected regions, reject critical metric regressions, rerun page and deck
  validation, and keep immutable versions.
- The initial preview and both repair versions MUST remain reviewable with
  changed regions, resolved/new Issues, scores, Provider/tool operations,
  cost, and elapsed time. The system MAY recommend but MUST NOT approve a
  version.
- Flow 05 MAY propose spelling, punctuation, line-break, typographic, and
  meaning-preserving copy-compression amendments. Each amendment MUST rerun
  Flow 04 validation and refresh the whole-deck page-spec lock.
- Core conclusion, factual meaning, Claim, data, material, narrative role,
  page order, section, speaking-time, or page-budget changes MUST return to
  Flow 04.
- Flow 05 MUST distinguish blocking `Issue` from non-blocking `Suggestion`.
  Every Issue MUST be resolved; `accepted-with-warning` is not a valid layout
  completion state.
- Successful pages MUST remain usable when another page fails. Bounded
  technical retries and artifact-derived resume MUST process only missing,
  failed, stale, or invalidated pages.
- When the Provider is unavailable, the workflow MAY generate an explicitly
  labeled deterministic content preview with a visual placeholder. A
  placeholder MUST NOT satisfy calibration or enter the layout lock.
- Page decisions are incremental, but final approval is deck-wide.
- Layout approval MUST produce a reproducible layered `layout-lock.json`
  containing upstream locks, calibration approval, page sequence, renderer and
  compositor versions, deck diagnostics, per-page selected versions, visual
  and content layers, composition recipes, assets, datasets, region geometry,
  Provider/model/Profile/dimensions, repair history, flattened preview hashes,
  zero-Issue state, and explicit approval.
- Flow 06 MUST consume current research, requirements, style, material,
  narrative, page-spec, and layered layout locks plus every selected Flow 05
  layer, recipe, preview, asset, dataset, and permission referenced by the
  layout lock.
- Before highest-quality calibration, Flow 06 MUST write a per-page
  `render-mode-plan.json`. Content, data, chart, Logo, quotation, citation, and
  exact-label pages default to `visual-layer`; low-text cover, divider,
  interlude, and closing pages MAY use `full-slide`.
- `visual-layer` pages MUST preserve exact content through deterministic
  composition. `full-slide` pages MUST remain inside the approved exact-content
  risk policy and MAY receive deterministic overlays.
- Flow 06 MUST preserve the approved region structure, geometry, safe areas,
  hierarchy, focal relationship, and major composition. It MAY refine detail,
  lighting, materials, texture, edge quality, and controlled crop inside
  recorded tolerances. Exceeding tolerance creates a blocking layout-drift
  Issue.
- Before remaining-page generation, Flow 06 MUST render the cover,
  representative-content page, and most-complex page at highest quality. Each
  page MUST reach `ready`, then the complete batch MUST stop for explicit user
  approval in `final-calibration-approval.json`.
- Calibration approval MUST lock Provider, model, Profile, relevant parameters,
  actual dimensions, render-mode-plan Hash, reference policy, and deterministic
  tool versions. A configuration change MUST invalidate calibration; the
  workflow MUST NOT silently switch models.
- The Provider's native output MUST be retained unchanged. Only decoded
  `3840x2160` output MAY be labeled `NATIVE_4K`; lower native resolutions MUST
  receive a separate deterministic `3840x2160` derivative labeled
  `UPSCALED_4K`.
- Future repair MUST use the native version rather than repeatedly modifying
  an upscaled derivative. The standard downstream input is always
  `3840x2160`, while `final-image-lock.json` retains both the native source and
  the standard image.
- Flow 06 MUST apply deterministic, visual, and user gates. Automatic checks
  MAY create Issues and Suggestions but MUST NOT approve calibration, pages,
  versions, or the deck.
- The first Issue-directed repair round MUST run automatically. If Issues
  remain, the workflow MUST show scope, cost, and drift risk and require user
  approval before a second repair. After two rounds, unresolved Issues MUST
  stop automatic processing.
- Initial and repaired versions MUST remain immutable and retain native and
  standard images, diffs, Issues, Suggestions, diagnostics, operations, cost,
  time, retries, and Hashes. Provider transport retries MUST remain separate
  from design-repair rounds.
- Flow 06 MAY propose spelling, punctuation, line-break, typography, and
  meaning-preserving compression amendments. It MUST refresh Flow 04 page
  specifications and Flow 05 layout validation and regenerate only affected
  pages. Fact, data, conclusion, Claim, asset, material, narrative, order,
  structure, timing, or budget changes MUST return to Flow 04 and Flow 05.
- Successful pages MUST remain valid when another page fails. Resume MUST
  process only missing, failed, stale, invalidated, changed, or Hash-mismatched
  pages. Any incomplete page still blocks Flow 06 completion.
- Provider-unavailable placeholders MAY support deterministic content review
  but MUST NOT become `ready`, satisfy calibration, or enter
  `final-image-lock.json`. Changing Provider or model requires recalibration.
- The Flow 06 review surface MUST reuse the localhost-only review transport
  with a separate operation schema and provide gallery, filmstrip,
  presentation, native zoom, low/high comparison, version difference, and
  bounded annotation views.
- Flow 06 MUST estimate calls, cost, repair reserve, elapsed time, and
  concurrency before calibration and batch generation. It MUST pause on
  projected overrun, pricing change, abnormal repair cost, or unreliable
  estimates and MUST NOT change models merely for speed.
- Every blocking final-image Issue MUST be resolved; `accepted-with-warning`
  MUST NOT satisfy page readiness, calibration, whole-deck approval, or final
  image locking.
- Whole-deck image approval MUST write `final-image-lock.json` with upstream
  Hashes, render-mode plan, calibration, locked Provider configuration, page
  order, request Hashes, selected versions, native and standard 4K provenance,
  repair history, diagnostics, cost, time, zero-Issue state, and explicit user
  approval.
- Flow 07 MUST migrate and adapt
  `https://github.com/ningzimu/image-to-editable-ppt-skill` at pinned commit
  `fb869763127fd31ba7288d905671ffc4ea542f60` into
  `skills/ppt-slide`, preserve its MIT license and source provenance, and remove
  its public general-conversion routing.
- `ppt-slide` MUST be generated and optimized through the local
  `yao-meta-skill` in Governed mode. The locked target is
  `/Volumes/zwl/open_sources/ppt-agent/skills/ppt-slide`; the Yao engine is
  read-only.
- Flow 07 MUST start only from current, approved, Hash-valid research,
  requirements, style, material, narrative, page-spec, layout, and final-image
  locks plus every referenced image, layer, recipe, asset, dataset, permission,
  font, and provenance record.
- The reconstruction authority order MUST be structured page content and data,
  then layered layout geometry, then selected highest-quality images as visual
  references. OCR MAY validate or supplement missing evidence but MUST NOT
  override approved copy, values, labels, citations, or data.
- A PPT Agent-specific prepare adapter MUST feed the bundled `editppt` state
  machine and generate its native deck, page-job, notes, run-state, and
  page-request artifacts. It MUST NOT introduce a duplicate page-job ledger,
  page Manifest, or handoff/result Manifest layer.
- Flow 07 MUST preserve the upstream
  `prepare -> run next -> dispatch/local -> record -> finalize` lifecycle,
  page-worker ownership, active dispatch leases, page-local recovery, partial
  progress, and Manifest-based final assembly.
- Every page MUST use `manifest.json` as its independently rebuildable source
  of truth and MUST produce a page PPTX, preview, asset contact sheet,
  top-level-passing validation, and page-result record before it can be
  recorded.
- Approved text, simple shapes, tables, supported structured charts,
  supported formulas, and speaker notes MUST be native editable PowerPoint
  objects when the structured inputs exist.
- Photographs, complex illustrations, textures, and unsupported complex
  visuals MAY remain independent bitmap objects only when they are separately
  selectable, movable, scalable, replaceable, removable, positioned, and
  provenance-backed.
- A full-slide final image used as a flattened background with editable text or
  shapes overlaid on top MUST be rejected as false editability.
- Flow 07 MUST reuse approved Flow 05 and Flow 06 layers and assets. It MUST
  remove the upstream independent image backend, MUST NOT read
  `~/.codex/auth.json` or `~/.editppt/config.yaml`, and MUST route missing
  essential assets to the owning upstream flow instead of silently generating
  approximations.
- Page recording and finalization MUST enforce exact copy and data, native
  object structure, font resolution, positioned geometry, asset permissions
  and provenance, Manifest rebuild independence, visual fidelity, PPTX package
  integrity, page order, notes, and absence of flattened full-slide fallback.
- Flow 07 MUST distinguish blocking `Issue` from optional `Suggestion`. Every
  Issue MUST be resolved; `accepted-with-warning` MUST NOT satisfy page record,
  deck finalization, review approval, or editable-PPT locking.
- Successful pages MUST remain valid when another page fails. Resume MUST
  process only missing, failed, stale, invalidated, changed, or
  reconstruction-request-Hash-mismatched pages.
- Flow 07 MUST apply dependency-scoped invalidation and route content or page
  structure changes to Flow 04, layout or layer changes to Flow 05, final
  visual changes to Flow 06, and page-local reconstruction changes only to the
  affected Flow 07 pages unless a shared runtime contract changes.
- Explicit whole-deck approval MUST write `editable-ppt-lock.json` containing
  source provenance, tool versions, upstream Hashes, page order, reconstruction
  request Hashes, page Manifest/PPTX/preview/validation/result Hashes, native
  and bitmap object inventories, font decisions, Issues, Suggestions, final
  deck and validation Hashes, zero-Issue state, and user approval.
- Flow 08 MUST start only from current, approved, Hash-valid upstream locks,
  including `editable-ppt-lock.json`, the exact approved editable PPTX, the
  required reconstructed previews and notes, and every explicitly requested
  optional-format source.
- The default `standard-professional` delivery profile MUST include the exact
  editable PPTX, local HTML preview, `speaker-notes.md`, machine-readable and
  human-readable validation summaries, `delivery-manifest.json`, and explicit
  `delivery-lock.json`. PDF and standard-4K page images are optional and only
  included when requested.
- Flow 08 MUST copy the exact approved Flow 07 PPTX bytes and verify the copied
  Hash. It MUST NOT rebuild or mutate the PPTX from SVG, images, HTML, JSON,
  page Manifests, or any other representation.
- The HTML preview MUST represent Flow 07 reconstructed pages, remain local and
  self-contained, support gallery, scroll, presentation, keyboard, fullscreen,
  notes, desktop, mobile, and reduced-motion behavior, and contain no CDN,
  analytics, tracking, remote fonts, or remote scripts.
- `speaker-notes.md` MUST preserve the approved Flow 07 notes mapping and page
  order. It MUST NOT infer notes from images, fall back to legacy
  `outline.json`, rewrite approved notes, invent generic talking points, or
  expose private source paths.
- Requested PDF MUST be exported from the exact editable PPTX with converter,
  version, platform, input/output Hash, page-count, dimension, and validation
  evidence. Image-assembled PDF is forbidden.
- Requested standard-4K packages MUST copy the exact page versions selected by
  `final-image-lock.json`, preserve `NATIVE_4K` or `UPSCALED_4K` truth, and
  write `4k-images-manifest.json`. Flow 08 MUST NOT rerender, enhance,
  recompress, or re-upscale them.
- The standard package MUST exclude research source copies, private material
  snapshots, credentials, Provider prompts or responses, internal logs,
  temporary files, caches, review tokens, and unrelated Run artifacts.
- A complete engineering archive MUST require a separate explicit request and
  a reviewed allowlist, privacy boundary, file count, size, exclusions, and
  Hash manifest.
- `deliver-deck.mjs` MUST be replaced in place with an editable-lock-driven
  implementation. It MUST stage the complete package in a temporary sibling,
  validate it, write the Manifest, atomically replace `output/`, and retain the
  previous valid output on failure.
- Legacy delivery dependencies on `slide-*.svg`, per-slide SVG review files,
  holistic SVG review files, `accepted_with_warning`, SVG-embedded PPTX
  construction, `outline.json` note inference, and caller-cwd resources MUST
  be removed rather than compatibility-wrapped.
- Every requested mandatory and optional format MUST pass deterministic
  validation before technical readiness. An unavailable unrequested PDF or 4K
  package is a Suggestion; an unavailable explicitly requested format is a
  blocking Issue.
- `delivery-manifest.json` MUST record technical facts: request, upstream
  Hashes, versions, file inventory, sizes, Hashes, PPTX identity, preview and
  notes mapping, optional-format lineage, validations, Issues, Suggestions,
  staging lifecycle, rollback reference, and technical readiness.
- Automatic validation MUST NOT write approval. After the user reviews the
  technically ready package, explicit acceptance MUST write
  `delivery-lock.json` binding the request Hash, Manifest Hash, upstream Hashes,
  accepted file inventory, requested-format satisfaction, zero-Issue state,
  acceptance time, and package Hash.
- Before `delivery-lock.json`, the workflow MAY say the package is generated
  and technically validated but MUST NOT claim the complete PPT workflow is
  finished.
- Flow 08 has no separate serial `ppt-review` stage. `ppt-review` MAY remain an
  optional verification capability inside Flow 05, Flow 06, or Flow 07 but
  cannot own phase state, approval, repair, selection, delivery, or locks and
  cannot reintroduce legacy SVG review gates.
- Flow 08 MUST preserve successful requested outputs across partial failure,
  rerun only missing, failed, stale, invalidated, or request-changed steps, and
  invalidate the Lock whenever the Manifest Hash changes.
- Flow 08 MUST reject traversal, symlink escape, writes outside allowlisted Run
  paths, unmanaged overwrite, credentials, private absolute paths, undeclared
  output, remote preview dependencies, and secret-bearing delivery metadata.
- Flow 09 MUST start only from a versioned `release-request.json` binding a
  unique request id, target SemVer, RC number, exact source commit, required
  gates, fixed Canary fixture, Provider class, call/cost/time budgets, RC and
  stable refs, last-known-good version, artifact profile, approvers, and
  Changelog reference.
- The first formal Codex-only version MUST be `v2.0.0`. Every Major, Minor, and
  Patch release MUST first publish at least one `vX.Y.Z-rc.N`, and no version
  or tag may be reused.
- An ordinary `main` merge MUST NOT trigger a release. Only a committed,
  Hash-valid `release-request.json` may enter the 80-server CI candidate
  pipeline.
- The 80-server CI service MUST be the only actor that creates RC or formal
  tags, GitHub Prereleases or Releases, attachments, RC/stable ref changes, or
  emergency stable-channel rollback receipts.
- CI release credentials MUST remain in the server Secret Store with
  least-privilege repository scope and redacted logs. Secrets, private keys,
  tokens, authorization values, cookies, or credential sources MUST NOT enter
  repository files, prompts, artifacts, reports, or Release attachments.
- Every candidate MUST run the complete applicable SpecNav lifecycle
  contracts, OpenSpec strict validation, official Codex plugin and Skill
  validation, both Yao Governed release gates, static, unit, red-team,
  deterministic E2E, sensory, package/install, upgrade, drift, clean-migration,
  and package-relative path checks from a clean exact-SHA checkout.
- Every RC and formal Release MUST include a plugin archive, `SHA256SUMS`,
  `release-manifest.json`, SBOM, source and builder provenance, validation
  reports, installation reports, fixed Canary evidence, Changelog, migration
  guide, known limitations, and rollback target.
- RC publication MUST stop for the first explicit user approval after showing
  the version, commit, archive Hash, all gate results, missing evidence,
  Provider budget, Canary fixture, risks, rollback target, proposed refs, and
  external writes. Approval writes `rc-publication-approval.json`.
- After that approval, CI MAY create the immutable RC tag and GitHub
  Prerelease, upload its evidence, advance the isolated RC marketplace ref,
  and write `rc-publication-receipt.json`.
- Every RC MUST execute one complete real Provider-backed fixed standard Deck
  through Flow 01 to Flow 08. Offline fixtures are mandatory but MUST NOT
  replace this full Canary.
- The fixed Canary MUST use public, non-sensitive, versioned inputs and cover
  style selection, low-quality layout calibration and locking, highest-quality
  calibration and full generation, native/standard-4K provenance,
  object-level editable PPT reconstruction, standard-professional delivery,
  speaker notes, representative text, data, complex-layout and image-heavy
  pages, and every upstream lock.
- Canary budget, timeout, pricing, Provider, model, Profile, dimensions, or
  contract drift MUST block promotion. The workflow MUST NOT silently switch
  models, reduce quality, replace real calls with mocks, or reuse an older
  receipt.
- RC promotion MUST require both a clean 80-server installation receipt and a
  clean macOS Codex receipt. macOS verification MUST install the exact RC
  marketplace ref, open a new Codex task, prove natural-language routing and
  bundled Skill discovery, execute outside the source checkout, run the full
  real Canary, verify uninstall and clean reinstall, and bind all results to
  the candidate archive Hash.
- Formal promotion MUST stop for a second explicit user approval after both
  environment receipts and the full Canary pass with zero Issues.
- RC-to-final promotion MAY change only allowlisted version fields, generated
  version indexes, and Changelog release headings or dates. Skill logic,
  scripts, prompts, templates, assets, tests, schemas, dependencies, and
  behavior MUST remain Hash-identical; any other change requires a new RC.
- After the second approval, CI MUST rerun all gates, create the immutable
  formal tag and GitHub Release, upload the complete package, verify installation
  from the formal tag, advance `release/stable` only after that passes, and
  verify that installation from stable resolves to the exact formal package.
- `main`, the RC ref, and `release/stable` MUST remain separate. Unreleased
  `main` commits and RC-only commits MUST NOT enter the stable channel.
- Migration from the Claude `1.x` plugin MUST use clean install rather than an
  in-place compatibility layer. Documentation MUST detect conflicts, disable
  or uninstall active old entrypoints, install Codex `2.x`, require a new
  Codex task, preserve historical Runs without rewriting them, and resume only
  Runs that satisfy current locks.
- A blocking released defect MUST use an explicit `rollback-request.json`,
  emergency user approval, CI verification, `release/stable` movement to the
  last-known-good release, post-rollback install verification, and an immutable
  `rollback-receipt.json`, followed by a new Patch RC. Tags and Releases MUST
  NOT be deleted, overwritten, hidden, or reused.
- Flow 09 MUST preserve immutable completed evidence, resume only safe
  incomplete or invalidated steps, and invalidate approvals or receipts on
  request, source, version, package, schema, tool, dependency, fixture,
  Provider, budget, receipt, promotion-diff, formal Release, or stable-ref
  mismatch.
- Formal release completion MUST write `release-lock.json` only after the
  formal tag and Release, every attachment Hash, 80-server and macOS install
  receipts, complete real Canary, exact stable-channel resolution, zero Issues,
  and the second explicit user approval are current.
- Before `release-lock.json`, the workflow MUST NOT claim that plugin release
  is complete.
- Model-neutral collaboration instructions and filesystem handoffs.
- Package-relative resolution for prompts, styles, assets, and scripts.
- Codex installation, update, discovery, and new-task verification documentation.
- Removal of obsolete `.claude-plugin/`, `commands/`, `agents/`, and `CLAUDE.md` runtime contracts after migration.
- Preservation of historical run directories and current delivery formats.

## Out of Scope

- MCP server or remote service implementation.
- General-purpose social, article-cover, bilingual-localization, or publishing
  image workflows unrelated to presentations.
- General image, PDF, scanned-PPT, or screenshot-to-PPT conversion outside the
  locked PPT Agent Flow 07.
- New presentation authoring, narrative changes, free layout redesign, or
  highest-quality image regeneration inside `ppt-slide`.
- General slide backgrounds, hero-image libraries, transparent-asset
  generation, or unrelated reference editing outside the two approved
  workflows.
- Bundling credentials, provider accounts, or a hosted image service.
- Adding fixed slide styles unrelated to a user request or approved visual
  exploration.
- Database, authentication, API, deployment, or cloud storage.
- Public hosted marketplace publication, hosted service deployment, artifact
  archive/closure, or long-term maintenance operations after Flow 09.
- Hosted narrative-review services, externally reachable review ports, or
  browser-only persistence.
- Pixel-level freeform layout editing, final typography sizing, decorative
  design, low-quality slide rendering, or final image rendering inside Flow
  04.
- Rewriting historical generated deck artifacts.
- Continuing dual Claude/Codex compatibility.

## UI Design Impact

- Foundation spec: `openspec/specs/ui-design/design.md`
- Generated SVG and HTML preview behavior remains unchanged except for
  path-safe packaging and truthful validation.
- Flow 02 adds a local light-only research review surface for Brief, coverage,
  claims, sources, conflicts, gaps, and dual approval.
- Flow 03 adds a local light-only material review surface for modules,
  priorities, datasets, assets, permissions, style fit, overload, conflicts,
  gaps, and conditional decisions.
- Flow 04 adds a responsive light-only fishbone editor with zoom, section
  collapse, risk filters, conditional-candidate comparison, semantic
  wireframes, page detail drawers, controlled operations, and two explicit
  approval actions.
- Flow 05 adds a responsive layout review shell with gallery, filmstrip,
  presentation, version-difference, and visual-annotation views, page status,
  issue state, scores, layer hashes, costs, and whole-deck diagnostics.
- Flow 06 extends the controlled review shell with native-resolution zoom,
  low/high comparison, final-version differences, region annotations, native
  versus `UPSCALED_4K` status, page cost/time, and final-image approval.
- Flow 07 adds a responsive light-only editable-PPT review surface comparing
  each selected final image with the reconstructed preview and exposing native
  versus bitmap object inventory, copy/data/font/asset differences, Issues,
  Suggestions, and explicit whole-deck approval.
- Flow 08 adds a responsive local delivery preview for the delivered editable
  deck, notes, validation summary, file inventory, and optional formats. It
  remains light-only, local-only, and non-authoritative.
- Flow 09 adds no product-facing application UI. It produces local light-only
  release evidence and approval summaries for RC publication, macOS install
  verification, formal promotion, stable-channel status, rollback, and final
  release locking.

## Theme & Locale Capability Impact

- Theme support: `style-defined` for generated slides and `light-only` for the preview shell.
- Theme toggle policy: explicitly omit.
- Internationalization: disabled.
- Supported locales: `zh-CN` default content with user-provided source languages allowed.
- Default locale: `zh-CN`.
- Prototype coverage: research review state, material review state, narrative
  fishbone state, semantic wireframes, hybrid layout review, visual
  annotations, version comparison, selected slide style, Simplified Chinese
  copy, desktop and mobile preview.

## Architecture & Database Impact

- Foundation spec: `openspec/specs/system-architecture/design.md`
- Claude command/agent entrypoints become Codex skills.
- Shared resources remain inside the plugin and are resolved from plugin root.
- No database or hosted API is added. The plugin may call a user-configured
  NewAPI/OpenAI-compatible image endpoint through the bundled image-generation
  script.
- Flow 09 adds a file-backed release control plane whose durable state remains
  under the active SpecNav change while the 80-server CI service owns
  authorized GitHub and marketplace-ref side effects.

## Frontend-Backend Data Flow Impact

- Foundation spec: `openspec/specs/frontend-backend-data-flow/design.md`
- The workflow remains a local intent-to-files pipeline with explicit hard
  stops and artifact-derived resume. Phase 1 additionally records the original
  request, discovered workspace context, selected route, deferred questions,
  and stop condition.
- Flow 02 transforms intake into `brief-draft.json`, a conditionally approved
  research plan, isolated research tracks, claim/source/conflict/gap ledgers,
  a coverage report, and dual approval locks.
- Flow 03 transforms approved Claims and workspace assets into an asset
  inventory, deterministic derivatives, reproducible datasets,
  information-claim modules, a coverage report, conditional decisions, and a
  hash-valid material freeze.
- Flow 04 transforms the current locks and material freeze into conditional
  narrative candidates, an approved narrative plan, stable page
  specifications, structured decisions, diagnostics, semantic wireframes, and
  independently approved narrative and page-spec locks.
- Controlled fishbone operations pass through an ephemeral localhost review
  API, server-side validation, and atomic Run-local writes. Browser state and
  collaboration messages remain advisory.
- Flow 05 transforms locked page specifications into visual layers, exact
  content layers, reproducible composition recipes, three-page layout
  calibration, annotated Issues, bounded repair versions, whole-deck
  diagnostics, and a zero-Issue layered layout lock.
- Flow 06 transforms the layered layout lock into a render-mode plan, a
  three-page highest-quality calibration, locked Provider configuration,
  immutable native and standard-4K versions, Issues and repairs, per-page
  status/cost, whole-deck diagnostics, and an explicitly approved
  `final-image-lock.json`.
- Flow 07 transforms the page-spec, layered layout, and final-image locks into
  a PPT Agent-prepared `editppt` run, independently rebuildable page Manifests,
  recorded page PPTX artifacts, one finalized object-level editable deck,
  deterministic and visual validation, and an explicitly approved
  `editable-ppt-lock.json`.
- Flow 08 transforms the editable lock and normalized delivery request into a
  staged standard-professional package, requested optional derivatives,
  deterministic validation, an atomic output replacement, a technical
  `delivery-manifest.json`, and an explicitly accepted `delivery-lock.json`.
- Flow 09 transforms a fixed source commit and release request into an
  immutable RC package, two-environment install and full-Canary evidence, two
  explicit approvals, an immutable formal Release, a verified stable-channel
  promotion, and `release-lock.json`.
- Source priority is workspace and user material, then primary/official
  evidence, then high-quality secondary evidence, with community and social
  sources used only when the research question requires them.
- Template exploration starts after valid research and requirements locks,
  calls the configured image endpoint, writes generated images and sidecar
  metadata into the run directory, produces a local selection surface, and
  stops until the user selects a direction.
- Semantic material curation and asset inventory may run in parallel with
  template exploration. They join after style approval to finalize visual fit,
  selected snapshots, and `material-freeze.json`.
- Page production first generates and explicitly approves a three-page
  low-quality layout calibration, then produces and repairs the complete
  low-quality deck until every Issue is cleared and the layered layout lock is
  approved. Only then does it generate and approve a separate three-page
  highest-quality calibration batch before incremental final rendering,
  bounded repair, page selection, and final whole-deck image locking.
- Installation is validated through Codex marketplace and plugin commands.
- RC and formal installation are validated from exact refs in clean 80-server
  and macOS Codex environments, and stable promotion is independently resolved
  back to the exact formal package Hash.

## Component Architecture Impact

- Foundation spec: `openspec/specs/component-architecture/design.md`
- Add one lead orchestration skill, four bounded role skills, and one
  presentation image-generation skill. `ppt-slide` is the Flow 07
  object-level editable-PPT reconstruction role.
- `ppt-research` owns research-plan decomposition, provider-adaptive public
  retrieval, evidence extraction, claim normalization, risk-based
  verification, conflict analysis, coverage, and synthesis. It does not own
  user decisions or approval fields.
- The lead `ppt` skill owns both clarification passes, conditional plan
  approval, the final research review, dual-lock approval, and invalidation
  routing.
- `ppt-content` owns Flow 03 through `material-pack` mode. Deterministic scripts
  own inventory, hashing, selected snapshots, extraction, OCR, thumbnails,
  data normalization, review generation, and material-freeze validation.
- `ppt-content` owns Flow 04 narrative semantics through `narrative-plan` and
  `page-spec` modes. Deterministic scripts own schema and layout-grammar
  validation, fishbone generation, diagnostics, localhost review transport,
  lock validation, resume, and invalidation.
- The lead `ppt` skill owns narrative review-session orchestration, explicit
  approval actions, upstream amendment routing, and both Flow 04 lock writes.
  `ppt-content` cannot approve its own narrative or page specifications.
- `ppt-imagegen` owns Flow 05 visual generation, exact-content composition,
  three-page layout calibration, annotations, automatic repair routing,
  versions, page state, resume, and layered layout-lock inputs.
- `ppt-imagegen` owns Flow 06 render-mode planning, highest-quality Provider
  generation, deterministic final composition, native/standard-4K production,
  calibration inputs, request hashes, Issues, versions, repair, cost, page
  state, resume, invalidation, and final-image-lock inputs.
- The lead `ppt` skill owns layout calibration and whole-deck approval writes.
  Meaning-preserving page-spec amendments call the Flow 04 validator;
  substantive changes return to Flow 04.
- The lead `ppt` skill also owns Flow 06 page selection, highest-quality
  calibration approval, amendment routing, and final whole-deck image approval.
- `ppt-slide` owns Flow 07 prepare adaptation, page reconstruction prompts,
  bundled `editppt` runtime, page Manifest construction, native-object
  reconstruction, page validation, record/finalize orchestration inputs,
  targeted resume, and editable-PPT-lock inputs.
- The lead `ppt` skill owns Flow 07 dispatch orchestration, user-facing
  progress, upstream amendment routing, editable-deck review, explicit approval,
  and `editable-ppt-lock.json` approval write. A page worker owns only its
  assigned page directory.
- The shared delivery runtime owns Flow 08 staging, exact PPTX copy, HTML,
  notes, summaries, requested PDF/4K packaging, validation, Manifest writing,
  atomic replacement, rollback preservation, and targeted resume.
- The lead `ppt` skill owns delivery-request confirmation, presentation of
  technically ready outputs, user acceptance, and `delivery-lock.json`.
- Release scripts own request validation, version consistency, archive and
  checksum generation, SBOM and provenance, gate aggregation, candidate and
  Release Manifests, receipt validation, stable-channel resolution, rollback,
  and `release-lock.json` validation.
- The 80-server CI service owns all remote tag, GitHub Release, attachment,
  RC/stable-ref, and rollback side effects. The local lead workflow owns
  presentation of evidence and both explicit user approval writes.
- The macOS verification task owns only installed-plugin discovery, routing,
  package-relative execution, full Canary, uninstall/reinstall, and receipt
  evidence; it cannot create or promote a Release.
- `ppt-review` is not a sequential Flow 08 owner. It remains an optional
  verifier within an owning upstream flow and cannot write durable state or
  approvals.
- Flow 04, Flow 05, and Flow 06 share one generic localhost review transport
  while preserving separate narrative, layout, and final-image operation
  schemas.
- `ppt-research` is invoked only for governed research amendments and does not
  own the material package.
- Reuse `_shared`, `agent-reach`, `gemini-cli`, and the delivery runtime instead of duplicating them.
- Adapt the proven NewAPI-compatible request mechanics into a plugin-owned
  script without depending on the user's global `newapi-imagegen` skill.
- Keep style selection, layout-preview generation, final rendering, image
  locks, image hashes, image repair, and image metadata inside `ppt-imagegen`;
  `ppt-slide` consumes approved outputs and cannot regenerate them.
- Adapt the pinned `image-to-editable-ppt-skill` runtime into `ppt-slide`
  without retaining its general routing or independent image backend. Reuse its
  native page Manifest and record/finalize state rather than wrapping it in
  duplicate workflow state.
- Extract package path resolution and validation into executable scripts where prose-only reuse would drift.

## Flow 10 Post-Release Operations And Archive

Source: `requirements/flow-10-post-release-operations-and-archive.md`.

- Start from a valid formal release lock and current exact-package stable
  resolution, with the release receipts retained as historical evidence.
- Apply one versioned global stability policy and require three consecutive
  complete real Flow 01-through-08 Canary batches at least 24 hours apart.
  Failed or incomplete batches and blocking/severe incidents reset the count;
  missing evidence never passes. Preserve call-level retries and costs.
- Use controlled Canary receipts plus voluntary redacted feedback; neither
  no feedback nor standard-Deck success proves a population success rate.
- Support local feedback packages by default and a GitHub Issue template;
  normalize both into one issue register with source links and deduplication.
- Freeze new promotion on blocking/severe incidents. Pause or rollback stable
  only through an approved versioned incident plan executed by 80-server CI.
  Patch RC and formal publication continue to satisfy Flow 09 approval gates.
- Enter maintenance only after stability, complete evidence, verified stable,
  and zero unresolved blocking/severe incidents. Transfer normal issues and
  suggestions with owners and successor change references.
- Prepare archive evidence, then execute the owning SpecNav closure process;
  write a valid archive lock only with actual closure evidence. File existence
  cannot claim archive, publication, user acceptance, or product completion.
- Reuse release utilities and the existing CI/install environments. Shared
  operations utilities own observation, feedback normalization, incident and
  archive validation; the local lead presents evidence and records human
  approvals. No additional top-level Skill or hosted service is needed.

## Unresolved Gaps

- Cross-flow consolidation remains: reconcile early SVG delivery assertions
  A4/A5 and the runtime delta spec with approved Flow 07/08 editable-PPT
  delivery, then align the cumulative state machine and development task graph.
- Component ownership is specified per flow; validate the complete owner and
  promotion maps against that consolidated state machine before development.
