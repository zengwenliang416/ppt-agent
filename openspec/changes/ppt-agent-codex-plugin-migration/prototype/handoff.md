# Prototype Handoff: ppt-agent-codex-plugin-migration

## Overall Status

Ready for the development gate. Flow 01 through Flow 10 have approved design
decisions. The development gate must still reconcile legacy SVG acceptance and
runtime delta-spec clauses with Flow 07/08 before production implementation.

## Approved Branch Variant

- Branch: `component-seam`
- Variant: `flow-01-10-intake-research-material-narrative-layout-final-images-editable-ppt-delivery-ci-release-operations-archive-and-governed-skills`

## Screens Or Flows

- Phase 1 request capture, bounded workspace discovery, intent routing, minimal
  blocking questions, run collision handling, and route-specific initialization.
- Two-pass requirement clarification, conditional research-plan approval,
  complete research, Claim-level provenance, risk-based verification,
  coverage/budget gates, conflict/discrepancy handling, and dual research/requirements
  locks.
- Material inventory, selected snapshots, deterministic derivatives,
  reproducible datasets, information-claim modules, use-specific permissions,
  parallel style joining, conditional decisions, and material freezing.
- Conditional narrative frameworks, interactive fishbone review, controlled
  page and section edits, semantic wireframes, near-final page copy, stable
  page ids, speaker guidance, deck diagnostics, budget decisions, and separate
  narrative/page-spec approvals.
- Template exploration through the bundled `ppt-imagegen` skill followed by an
  explicit user-selection stop.
- Hybrid `1280x720` layout previews combining low-cost Provider visual layers,
  deterministic exact-content layers, versioned composition recipes, and
  flattened review images.
- Cover, representative-content, and most-complex page generation followed by
  a mandatory user-approved low-quality layout smoke stop before the remaining
  deck starts.
- Gallery, filmstrip, presentation, version-difference, and visual-annotation
  review through the shared localhost controlled-review service.
- Automatic deterministic-versus-Provider repair routing with preserved and
  editable regions, immutable initial and repair versions, and at most two
  complete automatic repair rounds per page.
- Meaning-preserving copy amendments routed through Flow 04 revalidation;
  substantive fact, data, material, narrative, order, timing, or budget
  changes return to Flow 04.
- Partial page failure, bounded technical retry, explicit non-approvable
  Provider placeholders, and targeted artifact-derived resume.
- Explicit whole-deck approval only after every page has a selected real
  visual version, every blocking Issue is cleared, and the reproducible
  layered `layout-lock.json` is valid.
- Per-page highest-quality render-mode planning with `visual-layer` defaults
  for exact-content pages and controlled `full-slide` eligibility for low-text
  visual pages.
- Controlled final refinement that preserves approved region geometry, safe
  areas, hierarchy, focal relationships, and asset placement while allowing
  bounded detail, lighting, material, texture, edge, and crop improvements.
- Cover, representative-content, and most-complex highest-quality rendering,
  zero-Issue page readiness, and one explicit batch calibration approval before
  the remaining pages start.
- Provider, model, Profile, relevant parameters, reference policy, observed
  dimensions, render-mode plan, and deterministic tool locking after final
  calibration.
- Provider-native output preservation with truthful `NATIVE_4K` status and a
  separately derived `UPSCALED_4K` standard image when required.
- Independent deterministic and visual gates plus an automatic first
  Issue-directed repair and a user-approved second repair.
- Immutable final versions with low/high comparison, native zoom, region
  annotation, Issues, Suggestions, diagnostics, cost, time, retries, and
  version selection in the shared controlled-review service.
- Flow 04 and Flow 05 revalidation for meaning-preserving amendments and
  return routing for substantive fact, data, asset, material, narrative, order,
  structure, timing, or budget changes.
- Partial final-page failure, Provider placeholders, budget-aware bounded
  concurrency, targeted resume, zero-Issue whole-deck validation, and explicit
  `final-image-lock.json` approval.
- Pinned-source, MIT-preserving `ppt-slide` migration through Yao Governed
  gates, with the PPT Agent adapter feeding native `editppt` prepare, dispatch,
  record, reset, and finalize state.
- Structured copy, data, geometry, approved visual reference, OCR support, and
  object provenance resolved through an explicit authority order before each
  authoritative page Manifest rebuilds native text, shapes, tables, charts,
  formulas, notes, and independent bitmap objects.
- Page-local editable reconstruction, preview, deterministic and visual
  validation, zero-Issue review, partial-progress preservation, targeted
  request-Hash resume, false-flattening rejection, and explicit
  `editable-ppt-lock.json` approval.
- A normalized `standard-professional` delivery request that defaults to the
  exact editable PPTX, local HTML preview, approved speaker notes, validation
  summaries, and delivery Manifest while PDF and standard-4K outputs remain
  opt-in.
- Byte-for-byte copying of the Flow 07 locked PPTX, local HTML constructed from
  reconstructed previews, exact approved note mapping, PPTX-derived optional
  PDF, and final-image-lock-selected optional 4K packaging with full lineage.
- Unique sibling staging, complete transactional package validation, managed
  collision checks, atomic output replacement, previous-output preservation,
  immutable attempt records, scoped invalidation, and targeted resume.
- Technical readiness shown without completion claims, followed by explicit
  user acceptance and zero-Issue `delivery-lock.json`; Flow 08 has no separate
  sequential `ppt-review` stage.
- One committed `release-request.json` binding `v2.0.0` or later SemVer, RC,
  exact source SHA, complete gates, fixed real Canary, Provider budget, refs,
  artifact profile, approvers, and rollback target as the only release trigger.
- Exact-SHA 80-server CI candidate build with complete SpecNav, OpenSpec,
  Codex, Yao, static, unit, red-team, E2E, sensory, package/install, upgrade,
  drift, clean-migration, and package-relative execution gates.
- Complete verifiable RC package with archive, checksums, Manifest, SBOM,
  provenance, validation, install, Canary, migration, limitation, and rollback
  evidence followed by a first explicit publication approval.
- Immutable RC tag, GitHub Prerelease, attachments, isolated RC ref, server
  installation receipt, and one complete fixed public real Provider-backed
  Flow 01-through-08 Deck.
- Exact-RC macOS marketplace installation, new Codex task discovery,
  natural-language routing, bundled Skills, outside-checkout execution, full
  Canary, uninstall/reinstall, and receipt evidence.
- A separate second formal-promotion approval followed by metadata-only
  RC-to-final validation, full gate rerun, immutable tag and GitHub Release,
  exact-tag install, `release/stable` promotion, and stable exact-package
  verification.
- Clean Claude `1.x` to Codex `2.x` migration, immutable release history,
  emergency approved stable rollback to last-known-good, forward Patch
  recovery, zero-Issue review, and explicit `release-lock.json`.

## Components To Create

- `skills/ppt/SKILL.md`
- `skills/ppt-research/SKILL.md`
- `skills/ppt-research/references/research-contracts.md`
- `skills/ppt-research/scripts/validate-research.mjs`
- `skills/ppt-research/scripts/build-research-review.mjs`
- `skills/ppt-content/SKILL.md`
- `skills/ppt-content/references/material-contracts.md`
- `skills/ppt-content/scripts/inventory-materials.mjs`
- `skills/ppt-content/scripts/build-material-pack.mjs`
- `skills/ppt-content/scripts/validate-material-pack.mjs`
- `skills/ppt-content/references/narrative-contracts.md`
- `skills/ppt-content/scripts/build-narrative-package.mjs`
- `skills/ppt-content/scripts/build-narrative-review.mjs`
- `skills/ppt-content/scripts/validate-narrative-package.mjs`
- `skills/ppt-slide/SKILL.md`
- `skills/ppt-review/SKILL.md`
- `skills/ppt-imagegen/SKILL.md`
- `skills/ppt-imagegen/manifest.json`
- `skills/ppt-imagegen/agents/`
- `skills/ppt-imagegen/scripts/ppt-imagegen.mjs`
- `skills/ppt-imagegen/scripts/build-selection-page.mjs`
- `skills/ppt-imagegen/scripts/compose-layout-preview.mjs`
- `skills/ppt-imagegen/scripts/build-layout-review.mjs`
- `skills/ppt-imagegen/scripts/repair-layout-preview.mjs`
- `skills/ppt-imagegen/scripts/validate-layout-preview.mjs`
- `skills/ppt-imagegen/scripts/build-render-mode-plan.mjs`
- `skills/ppt-imagegen/scripts/render-final-images.mjs`
- `skills/ppt-imagegen/scripts/build-final-image-review.mjs`
- `skills/ppt-imagegen/scripts/repair-final-image.mjs`
- `skills/ppt-imagegen/scripts/upscale-final-image.mjs`
- `skills/ppt-imagegen/scripts/validate-final-images.mjs`
- `skills/ppt-imagegen/scripts/validate-image-workflow.mjs`
- `skills/ppt-imagegen/references/workflow.md`
- `skills/ppt-imagegen/references/profiles.md`
- `skills/ppt-imagegen/references/prompt-contract.md`
- `skills/ppt-imagegen/references/artifact-contracts.md`
- `skills/ppt-imagegen/evals/`
- `skills/ppt-imagegen/reports/`
- `skills/_shared/scripts/serve-review.mjs`
- `skills/_shared/scripts/normalize-delivery-request.mjs`
- `skills/_shared/scripts/copy-locked-pptx.mjs`
- `skills/_shared/scripts/build-delivery-preview.mjs`
- `skills/_shared/scripts/build-speaker-notes.mjs`
- `skills/_shared/scripts/export-delivery-pdf.mjs`
- `skills/_shared/scripts/package-delivery-4k.mjs`
- `skills/_shared/scripts/validate-delivery-package.mjs`
- `skills/_shared/scripts/validate-delivery-lock.mjs`
- `skills/_shared/scripts/validate-release-request.mjs`
- `skills/_shared/scripts/build-release-package.mjs`
- `skills/_shared/scripts/build-release-evidence.mjs`
- `skills/_shared/scripts/validate-release-promotion.mjs`
- `skills/_shared/scripts/validate-install-receipt.mjs`
- `skills/_shared/scripts/validate-stable-channel.mjs`
- `skills/_shared/scripts/validate-release-rollback.mjs`
- `skills/_shared/scripts/validate-release-lock.mjs`
- `.ci/80-server/ppt-agent-release.yaml`
- `release/schemas/`
- `release/canary/standard-deck/`
- Codex plugin and repository marketplace metadata.

## Components To Reuse

- `skills/_shared/index.json`
- `skills/_shared/references/`
- `skills/_shared/assets/preview-template.html`
- `skills/_shared/scripts/deliver-deck.mjs`
- `skills/agent-reach`
- `skills/gemini-cli`

## Extraction Targets

- Package-root and registry resolution.
- Deterministic artifact validation.
- Research source and Claim normalization, query/source deduplication,
  risk-based verification, conflict/discrepancy classification, coverage and budget
  validation, research review generation, dual-lock validation, and targeted
  invalidation.
- Material inventory, hashing, selected snapshots, deterministic extraction,
  OCR candidate lineage, reproducible datasets, information-module packaging,
  use-specific permission enforcement, style-fit joining, conditional
  decisions, review generation, material freezing, and targeted invalidation.
- Narrative framework selection, conditional candidate generation, stable page
  identity, near-final copy, speaker guidance, semantic layout grammar,
  fishbone rendering, whole-deck diagnostics, controlled operations,
  dual-lock validation, resume, and targeted invalidation.
- Generic localhost Run isolation, operation allowlists, canonical path checks,
  server-side validation, atomic writes, and stale-operation rejection shared
  by Flow 04, Flow 05, and Flow 06.
- Presentation image profile resolution, PPT-safe prompt augmentation, image
  response decoding, aspect-ratio validation, exact-content rendering, hybrid
  composition, deterministic thumbnail derivation, three-page layout-smoke
  validation, annotation and Issue state, deterministic-versus-Provider repair
  routing, immutable versioning, Flow 04 amendment revalidation, Issue-zero
  gates, partial-failure recovery, Provider fallback, reproducible layered
  layout locking, per-page request hashing, invalidation, reference provenance,
  and redacted metadata.
- Final render-mode planning, exact-content risk policy, approved-layout
  comparison, three-page highest-quality calibration, Provider configuration
  locking, native dimension detection, truthful `NATIVE_4K` classification,
  deterministic `UPSCALED_4K` derivation, final deterministic/visual
  diagnostics, two-round repair, immutable versions, Flow 04/05 amendment
  routing, partial-failure recovery, budget/concurrency estimation, final
  review generation, final-image locking, resume, and targeted invalidation.
- PPT Agent lock-to-`editppt` prepare adaptation, pinned-source and license
  provenance, structured-input authority, authoritative page Manifest
  construction, native-object and independent-bitmap reconstruction, font and
  overflow validation, page record/finalize guards, false-flattening checks,
  editable review, zero-Issue locking, resume, and targeted invalidation.
- Delivery request and package-profile normalization, exact PPTX copy and
  byte-identity validation, reconstructed-preview local HTML, approved
  speaker-notes export, PPTX-derived PDF lineage, locked standard-4K copy
  lineage, package inventory, privacy scanning, validation summaries,
  technical readiness, and explicit delivery-lock validation.
- Run-isolated sibling staging, managed-output collision handling, complete
  transactional validation, atomic replacement, previous-output preservation,
  rollback references, stale-staging cleanup, immutable attempts, scoped
  invalidation, and targeted delivery resume.
- Release request and version consistency, exact-SHA candidate validation,
  archive/checksum/SBOM/provenance and evidence building, mandatory-gate
  aggregation, two approvals and receipt validation, fixed real Canary,
  server/macOS install validation, metadata-only promotion, GitHub
  Release/attachment reconciliation, stable resolution, clean migration,
  emergency rollback, resume, invalidation, and release locking.

## API Contracts

- No hosted plugin API.
- Optional outbound `/v1/images/generations` and `/v1/images/edits` calls to a
  user-configured NewAPI/OpenAI-compatible endpoint.
- Stable local CLI arguments and non-zero exit codes on validation failure.
- Credentials are accepted only at runtime and are never persisted.
- Versioned Brief, research-plan, source, Claim, conflict, discrepancy, coverage,
  research-lock, and requirements-lock file contracts.
- Versioned asset-inventory, asset-usage-policy, derivative, dataset,
  content-module, material-coverage, material-decision, material-package, and
  material-freeze contracts.
- Versioned narrative-candidate, narrative-plan, page-spec, decision,
  diagnostic, state, narrative-lock, and page-spec-lock contracts.
- Versioned layout visual-layer, content-layer, composition-recipe, smoke
  manifest and approval, annotation, Issue, Suggestion, preview-version,
  amendment, diagnostic, workflow-state, Provider-fallback, and layered
  layout-lock contracts.
- Versioned final render-mode-plan, calibration-manifest, calibration-approval,
  native-image, standard-4K, request, Issue, Suggestion, final-version,
  diagnostic, cost, workflow-state, review, and final-image-lock contracts.
- Versioned editable-input, source-provenance, deck-manifest, page-job,
  page-request, page-manifest, page-result, validation, Issue, Suggestion,
  review, and editable-ppt-lock contracts.
- Versioned delivery-request, delivery-attempt, validation-summary, optional
  PDF lineage, 4K-images-manifest, delivery-manifest, and delivery-lock
  contracts.
- Stable `deliver-deck.mjs` CLI with package profile and optional-format flags,
  exact locked-PPTX semantics, package-relative resources, and non-zero
  validation failures instead of the legacy SVG contract.
- Versioned release-request, release-attempt, candidate-manifest, RC approval
  and receipt, server/macOS install receipt, Canary manifest and locks, formal
  approval and receipt, stable receipt, rollback request/approval/receipt, and
  release-lock contracts.
- 80-server CI is the only remote tag, GitHub Release, attachment, RC/stable
  ref, and rollback interface; local Codex and macOS verification remain
  receipt-producing clients without release authority.
- Ephemeral localhost narrative, layout, final-image, and editable-PPT review operations bind
  only to `127.0.0.1`, use a non-persisted Run token, have separate allowlisted
  schemas, and cannot expose a hosted or general filesystem API.

## Data Flows

- `FLOW-DECK-GENERATION`
- `FLOW-DECK-RESUME`
- `FLOW-REQUIREMENTS-RESEARCH`
- `FLOW-MATERIAL-CURATION`
- `FLOW-NARRATIVE-FISHBONE-PLANNING`
- `FLOW-TEMPLATE-EXPLORATION`
- `FLOW-LAYOUT-CALIBRATION`
- `FLOW-LAYOUT-PREVIEW`
- `FLOW-LAYOUT-ANNOTATION-AND-REPAIR`
- `FLOW-FINAL-CALIBRATION`
- `FLOW-FINAL-PAGE-RENDER`
- `FLOW-FINAL-IMAGE-REPAIR`
- `FLOW-FINAL-IMAGE-APPROVAL-AND-LOCK`
- `FLOW-EDITABLE-PPT-PREPARE`
- `FLOW-EDITABLE-PPT-RECONSTRUCT`
- `FLOW-EDITABLE-PPT-RECORD-AND-FINALIZE`
- `FLOW-EDITABLE-PPT-APPROVAL-AND-LOCK`
- `FLOW-DELIVERY-REQUEST`
- `FLOW-DELIVERY-STAGE-AND-VALIDATE`
- `FLOW-DELIVERY-OPTIONAL-EXPORT`
- `FLOW-DELIVERY-APPROVAL-AND-LOCK`
- `FLOW-RELEASE-REQUEST`
- `FLOW-CI-RC-BUILD-AND-APPROVAL`
- `FLOW-RC-PUBLISH-AND-INSTALL`
- `FLOW-RELEASE-CANARY`
- `FLOW-FORMAL-RELEASE-PROMOTION`
- `FLOW-STABLE-CHANNEL-VERIFY`
- `FLOW-RELEASE-ROLLBACK-AND-RECOVERY`
- `FLOW-RELEASE-APPROVAL-AND-LOCK`
- `FLOW-PLUGIN-INSTALL`

## State Behavior

- Loading: report the active intake, research, material, narrative, layout,
  final-image, editable-PPT, delivery, candidate, install, Canary, formal
  promotion, stable, rollback, or release-lock operation.
- Empty: missing Brief boundary, research-plan decision, critical evidence,
  research lock, requirements lock, selected-asset permission, reproducible
  dataset, material freeze, style lock, narrative lock, page specification
  lock, layout-smoke approval, selected page version, layered layout lock,
  render-mode plan, final-calibration approval, native image, standard 4K
  derivative, final selected version, final image lock, editable-PPT lock,
  canonical PPTX, reconstructed preview, approved notes mapping, delivery
  request, requested optional-format input, output path, or blocking intent
  data, release request, exact source, candidate package, first approval,
  server or macOS receipt, fixed Canary, second approval, formal Release,
  stable resolution, or rollback target produces a named blocker.
- Error: research provider, coverage, budget, conflict, material rights,
  derivative, dataset, narrative continuity, unsupported page, wireframe
  capacity, review-session, overload, exact-content mismatch, composition,
  annotation, repair-regression, open-Issue, Provider-placeholder,
  final layout drift, silent Provider change, false native-4K claim, cost
  overrun, editable reconstruction, false flattening, PPTX byte mismatch,
  notes mapping, converter, optional-format lineage, staging, atomic
  replacement, unmanaged output, credential, private-path, image profile,
  dimension, release version, candidate gate, package evidence, CI credential,
  approval, install, Canary budget/model/Profile, promotion diff, GitHub
  Release, stable resolution, rollback, and artifact errors fail without
  success claims.
- Disabled: template exploration remains unavailable until an image endpoint
  is configured; Flow 05 may expose deterministic content and a labeled visual
  placeholder, but the placeholder cannot pass calibration or layout approval.
  Flow 06 may do the same, but the placeholder cannot become ready, satisfy
  final calibration, or enter the final image lock.
- Permission: writes remain inside the selected run directory.
- Approval: conditional research-plan approval, mandatory research and
  requirements approval, conditional material approval, mandatory narrative
  and whole-deck page-spec approval, mandatory three-page low-quality layout
  calibration, page-version selection, zero-Issue whole-deck approval, layered
  layout lock, mandatory three-page highest-quality calibration, final page-
  version selection, optional second-repair approval, zero-Issue final
  whole-deck approval, final image lock, zero-Issue editable-PPT approval,
  editable-PPT lock, technical delivery readiness, explicit delivery
  acceptance, and delivery lock are explicit durable gates and are never
  inferred from generated files, automatic validation, messages, or browser
  state; RC publication and formal release promotion are separate explicit
  gates and release completion additionally requires the final release lock.

## Theme And Locale Policy

- Theme support: generated slides remain `style-defined`; preview remains
  `light-only`.
- Theme modes shown in prototype: `light`.
- Theme toggle: intentionally omitted.
- Internationalization: disabled.
- Locales shown in prototype: Simplified Chinese operator content.
- Locale switcher: intentionally omitted.

## Out Of Scope Items

- General-purpose social media, article cover, publishing, and bilingual
  localization workflows.
- General slide-background, hero-image, transparent-asset, or unrelated
  reference-edit workflows.
- General image, PDF, scanned-PPT, or screenshot conversion outside the locked
  Flow 07 boundary.
- Public hosted marketplace publication, hosted deployment, archive, closure,
  deprecation, or long-term maintenance after `release-lock.json`.
- Bundled credentials, hosted image services, databases, and remote storage.
- Unrequested fixed slide-style expansion.
- Pixel-level freeform layout and rendered slide composition inside Flow 04.
- Flow 10 post-release observation, feedback, incident approval, maintenance,
  and SpecNav archive closure are confirmed; actual external release operations
  and archive execution remain out of prototype scope.

## Required Tests

- Official plugin and skill validation.
- Package-relative invocation from outside the repository.
- Image profile and dry-run tests.
- Style differentiation, style-lock, layout-preview, layout-lock, calibration,
  final-layout fidelity, hash resume, and page-repair tests.
- Prompt safety, credential-redaction, reference provenance,
  requested-versus-actual dimensions, and unsupported-profile negative tests.
- Yao Skill IR, trigger/output eval, resource boundary, governance, trust,
  package/install, drift, and Review Studio gates.
- Phase 1 route and run-collision fixtures.
- Flow 02 clarification, conditional plan approval, source-tier, Claim
  provenance, risk verification, coverage/budget, conflict/discrepancy, dual-lock,
  resume, and targeted invalidation fixtures.
- Flow 03 asset inventory, selected snapshot, deterministic derivative,
  information-module, reproducible dataset, use-specific permission, parallel
  style join, targeted research amendment, conditional material decision,
  material-freeze, resume, and invalidation fixtures.
- Flow 04 narrative candidate, fishbone, controlled operation, stable page id,
  near-final copy, semantic wireframe, text-capacity, deck-diagnostic, budget
  decision, localhost isolation, dual-lock, stale-session, resume, and
  invalidation fixtures.
- Flow 05 hybrid visual/content layer and composition-recipe fixtures.
- Flow 05 three-page low-quality calibration approval and remaining-page
  blocking fixtures.
- Flow 05 gallery, filmstrip, presentation, version-difference, annotation,
  preserved/editable-region, and typed Issue fixtures.
- Flow 05 deterministic-versus-Provider repair routing, two-round limit,
  Provider retry separation, immutable version, and regression rejection
  fixtures.
- Flow 05 meaning-preserving page-spec amendment and substantive Flow 04 return
  fixtures.
- Flow 05 Issue-versus-Suggestion, zero-Issue, accepted-with-warning rejection,
  partial-failure, Provider-placeholder, targeted-resume, and layered-lock
  fixtures.
- Flow 06 upstream-gate and per-page mixed render-mode fixtures.
- Flow 06 controlled layout refinement and drift-tolerance fixtures.
- Flow 06 three-page highest-quality calibration, selected-version readiness,
  Provider/model/Profile lock, and recalibration fixtures.
- Flow 06 native output, decoded-dimension, `NATIVE_4K`, deterministic
  `UPSCALED_4K`, repair-from-native, and provenance fixtures.
- Flow 06 deterministic and visual final-image gate fixtures.
- Flow 06 automatic first repair, user-approved second repair, immutable
  version, Issue/Suggestion, and transport-retry separation fixtures.
- Flow 06 Flow 04/05 amendment routing, partial failure, Provider placeholder,
  targeted resume, and invalidation fixtures.
- Flow 06 gallery, filmstrip, presentation, native zoom, low/high comparison,
  version-difference, annotation, cost, timing, page selection, final review,
  and final-lock fixtures.
- Flow 06 budget estimate, price-change, repair-reserve, bounded-concurrency,
  pause-on-overrun, and model-switch rejection fixtures.
- Flow 07 upstream-lock, PPT Agent prepare adapter, structured-input authority,
  OCR override rejection, and duplicate-state rejection fixtures.
- Flow 07 page dispatch, active lease, Manifest rebuild, page record, reset,
  finalization, and partial-progress fixtures.
- Flow 07 native text, shape, table, chart, formula, notes, and independent
  bitmap object editability fixtures.
- Flow 07 full-slide flattening, missing provenance, direct auth/config read,
  independent image backend, and missing-asset approximation rejection
  fixtures.
- Flow 07 deterministic and visual validation, Issue/Suggestion,
  accepted-with-warning rejection, targeted resume, upstream routing, review,
  and editable-ppt-lock fixtures.
- Flow 07 Yao Governed migration, pinned source, MIT license, package/install,
  upgrade, drift, trust, output scorecard, and Review Studio fixtures.
- Flow 08 editable-lock input, standard-professional profile, requested-format,
  output-name, and managed-collision normalization fixtures.
- Flow 08 canonical PPTX exact-copy, Hash identity, safe filename, openability,
  ZIP/package integrity, slide-count, notes, media-relationship, and mutation
  rejection fixtures.
- Flow 08 reconstructed-preview HTML gallery, scroll, presentation, keyboard,
  fullscreen, notes, page-order, mobile, reduced-motion, escaped-content,
  local-only dependency, and no-approval-authority fixtures.
- Flow 08 speaker-notes exact mapping, no-notes state, PPTX consistency,
  legacy-outline rejection, no-rewrite, and privacy fixtures.
- Flow 08 optional PDF exact-PPTX lineage, converter metadata, openability,
  page-count, dimension, visual check, and image-built-PDF rejection fixtures.
- Flow 08 optional 4K exact-copy, selected-version Hash, dimensions,
  `NATIVE_4K` or `UPSCALED_4K`, native-source, Provider, deterministic
  upscaling, and no-rerender lineage fixtures.
- Flow 08 sibling staging, complete validation, atomic replacement,
  previous-output preservation, rollback, immutable attempt, stale-staging,
  partial-failure, scoped invalidation, and targeted-resume fixtures.
- Flow 08 Issue/Suggestion, requested-unavailable-format, technical-readiness,
  accepted-with-warning rejection, explicit acceptance, changed-Manifest
  invalidation, complete delivery-lock, and false-completion fixtures.
- Flow 08 traversal, symlink escape, unmanaged overwrite, credentials, private
  paths, undeclared files, remote dependencies, unrequested archive, legacy
  SVG input/review/PPTX, outline-note, caller-cwd, and file-existence regression
  rejection.
- Representative standard-professional delivery regression checks.
- Flow 09 release-request, SemVer, all-release RC, exact-SHA, clean-tree,
  version consistency, unique request/tag/version, and ordinary-main rejection
  fixtures.
- Flow 09 80-server authority, Secret Store, redaction, unauthorized actor,
  complete gate aggregation, skipped/warning/stale/missing result, and complete
  evidence-package fixtures.
- Flow 09 first approval, immutable RC publication, fixed full real Canary,
  hard budget/model/Profile/quality, server exact-ref install, and macOS
  new-task install/routing/reinstall fixtures.
- Flow 09 second approval, metadata-only promotion, complete gate rerun,
  immutable formal tag/Release, attachment reconciliation, exact-tag install,
  stable promotion, and exact-package resolution fixtures.
- Flow 09 clean Claude-to-Codex migration, channel isolation, emergency
  rollback, immutable bad-release evidence, forward Patch recovery, resume,
  invalidation, complete release-lock, and false-completion fixtures.

## Open Risks

- Provider-specific image APIs may differ in accepted dimensions or fields.
- Generated artwork can still contain accidental pseudo-text and requires
  visual inspection before use.
- Highest-quality generation can drift from the approved layout unless the
  preview reference and layout lock are enforced.
- Provider maximum native resolution may be lower than requested delivery
  resolution; upscaled derivatives must remain distinguishable from native
  output.
- Same-topic run matching must not silently resume or overwrite the wrong run.
- Full research can become unbounded without explicit coverage and budget
  limits.
- Source disappearance, staleness, disagreement, private access, and
  unsupported Claims can corrupt downstream content unless the evidence and
  lock contracts are enforced.
- Asset disappearance, unknown rights, sensitive-provider upload,
  irreproducible datasets, hidden transformations, or stale material freezes
  can corrupt narrative and page work unless Flow 03 contracts are enforced.
- HTML or browser-state false approval, stale interactive operations, narrative
  discontinuity, silent overload, page identity drift, unsupported facts,
  invalid datasets, or unauthorized assets can corrupt downstream layout work
  unless Flow 04 contracts are enforced.
- Provider pseudo-text, flattened-preview-only approval, layout-calibration
  bypass, uncontrolled repair, hidden Issue debt, stale page-spec amendments,
  placeholder approval, or incomplete page state can corrupt the layered
  layout lock unless Flow 05 contracts are enforced.
- Final render-mode drift, unconstrained full-slide generation, composition
  redesign, silent Provider/model changes, false native-4K claims, repair from
  upscaled derivatives, hidden final Issues, unapproved second repair, cost
  overrun, Provider placeholder approval, missing native/standard outputs, or
  incomplete final state can corrupt the final image lock unless Flow 06
  contracts are enforced.
- Generic routing leakage, OCR overriding approved content, duplicate run state,
  non-rebuildable page code, flattened full-slide backgrounds, structured
  object flattening, missing bitmap provenance, direct credential-file reads,
  hidden editable Issues, stale page records, or incomplete final validation
  can corrupt the editable PPT lock unless Flow 07 contracts are enforced.
- Stale locks, PPTX mutation, reconstruction-hidden previews, rewritten notes,
  image-built PDFs, false 4K provenance, partial output replacement,
  unmanaged-file deletion, remote dependencies, secret or private-path
  leakage, technical-readiness false completion, stale acceptance, or
  incomplete delivery locking can corrupt the final package unless Flow 08
  contracts are enforced.
- Accidental main-triggered publication, unfixed source, incomplete evidence,
  credential leakage, unapproved RC, mock-only or stale Canary, silent
  Provider/model/quality changes, missing server or macOS receipt,
  non-allowlisted promotion, unstable channel leakage, in-place legacy
  migration, mutable release history, unapproved rollback, wrong stable
  package, or false completion can corrupt the plugin release unless Flow 09
  contracts are enforced.
- Later workflow ownership and cross-flow contracts after Flow 09 remain
  open and block development promotion.
