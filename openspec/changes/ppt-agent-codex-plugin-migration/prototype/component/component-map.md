# Component Map

## Proposed Shared Components

- `ppt` lead skill: owns request capture, bounded workspace discovery, intent
  routing, minimal blocking questions, run initialization, hard stops, resume,
  phase order, manifest aggregation, review-session orchestration, user
  approval writes, Flow 04 amendment routing, delivery-request confirmation,
  presentation of technically ready outputs, explicit delivery acceptance,
  `delivery-lock.json`, and delivery invocation.
- `ppt-research` skill: owns research-plan decomposition, isolated complete
  research tracks, source and Claim normalization, risk-based verification,
  conflict analysis, coverage, and synthesis. It cannot approve the plan,
  research corpus, or final Brief.
- `ppt-content` skill: owns Flow 03 semantic material curation through
  `material-pack` mode and Flow 04 narrative semantics through
  `narrative-plan` and `page-spec` modes. It does not assign chapters or pages
  during material curation and cannot approve narrative or page-spec locks.
- `ppt-slide` skill: owns Flow 07 PPT Agent prepare adaptation, the pinned
  upstream `editppt` runtime, page worker prompts, authoritative page Manifests,
  native object reconstruction, page validation, record/finalize inputs,
  partial-progress resume, and editable-PPT-lock inputs. It cannot regenerate
  presentation imagery or expose a generic image/PDF conversion route.
- `ppt-review` skill: owns Gemini-first review, technical fallback, and holistic review.
- `ppt-imagegen` skill: owns PPT-specific NewAPI-compatible generation and
  style exploration, Flow 05 low-cost visual layers, deterministic
  exact-content layers, composition recipes, three-page layout calibration,
  full-deck layout previews, annotation inputs, layered repair routing,
  immutable versions, partial-failure recovery, Provider placeholders,
  layered layout-lock inputs, Flow 06 render-mode planning, highest-quality
  rendering, deterministic final composition, native and standard-4K outputs,
  final calibration inputs, page repair, immutable final versions, request
  hashes, Issues, Suggestions, cost/timing state, partial-failure resume,
  final-image-lock inputs, named image profiles, metadata, and output
  validation. It cannot approve calibration, page versions, second repair, or
  either deck lock.
- `skills/_shared/scripts/deliver-deck.mjs`: owns Flow 08 normalized request
  consumption, exact locked-PPTX copy, reconstructed-preview HTML, approved
  notes export, optional PDF and 4K packaging, staging, complete validation,
  atomic replacement, rollback preservation, attempt records, technical
  readiness, and delivery-Manifest inputs. It cannot mutate the PPTX, infer
  approval, or write `delivery-lock.json`.
- Flow 09 release control plane: release utilities own request/version
  validation, archive/checksum/SBOM/provenance, gate aggregation, evidence,
  receipt and promotion validation, stable reconciliation, rollback, and
  release-lock inputs. The 80-server CI service exclusively owns remote tag,
  GitHub Release, attachment, RC/stable-ref, and rollback side effects. The
  local lead workflow owns both explicit approval writes, while the macOS
  verifier owns only installed-plugin discovery, routing, full Canary,
  uninstall/reinstall, and receipt evidence.
- `.codex-plugin/plugin.json`: owns Codex discovery and interface metadata.
- Flow 10 post-release operations: shared release utilities own exact-release
  observation, global stability policy, batch receipts, feedback redaction and
  normalization, issue register, incident-plan validation, maintenance
  transfer, and archive-evidence validation. The local lead presents evidence
  and records human approvals; 80-server CI remains the only remote actor, and
  the owning SpecNav lifecycle performs actual closure.
- `.agents/plugins/marketplace.json`: owns repository marketplace installation metadata.

## Reused Components

- `skills/_shared/index.json` for prompt, style, asset, and script discovery.
- `skills/_shared/references/` for outline, layout, SVG, and style contracts.
- `skills/_shared/assets/preview-template.html` for preview delivery.
- `skills/_shared/scripts/deliver-deck.mjs` for final artifact production.
- `skills/agent-reach` for adaptive research.
- `skills/gemini-cli` for optional cross-model aesthetic optimization.
- The provider-neutral response decoding, reference hashing, and image
  dimension detection patterns from the existing local image workflow are
  adapted into plugin-owned code; the installed plugin does not depend on the
  global skill.
- `yao-meta-skill` is the governed factory and validation system for
  `skills/ppt-imagegen` and `skills/ppt-slide`; it is not a runtime dependency
  of the installed PPT workflow.
- The pinned `image-to-editable-ppt-skill` commit supplies the proven
  page-Manifest, dispatch/record/finalize, page validation, and resume design;
  the plugin preserves source and MIT-license provenance while adapting the
  runtime to locked PPT Agent inputs.

## Hooks

- No plugin hooks, MCP servers, or app connectors are required by this migration.

## Utilities / Services

- Package-root resolver shared by executable scripts.
- Registry path validator resolving every entry relative to `_shared`.
- SVG, outline, review, and delivery gate validators.
- Research source canonicalizer, query/content deduplicator, Claim ledger,
  risk-verification and conflict classifier, coverage/budget validator,
  research-review builder, dual-lock validator, and targeted invalidation
  engine.
- Material inventory and Hash scanner, selected-snapshot manager, deterministic
  extractor, OCR candidate recorder, thumbnail/contact-sheet builder,
  reproducible dataset builder, usage-policy validator, material-review
  builder, material-freeze validator, and targeted invalidation engine.
- Narrative framework and conditional-candidate builder, stable page-id
  allocator, near-final copy and speaker-guidance packager, semantic layout
  grammar validator, wireframe and fishbone renderer, deck-diagnostic engine,
  controlled-operation validator, narrative/page-spec dual-lock validator, and
  targeted invalidation engine.
- Generic localhost controlled-review server at
  `skills/_shared/scripts/serve-review.mjs`, with Run isolation, separate
  Flow 04, Flow 05, Flow 06, and Flow 07 operation schemas, server-side
  validation, and atomic writes.
- Presentation image profile resolver, prompt-constraint builder, response
  decoder, aspect-ratio validator, exact-content renderer, hybrid compositor,
  thumbnail derivation, layout-smoke validator, annotation and Issue writer,
  deterministic-versus-Provider repair router, immutable version manager,
  page-spec amendment bridge, Issue-zero gate, partial-failure/resume manager,
  layered layout-lock validator, final render-mode planner, approved-layout
  comparator, highest-quality calibration and Provider-configuration lock,
  native dimension and `NATIVE_4K` classifier, deterministic
  `UPSCALED_4K` derivative builder, final-image diagnostic and repair engine,
  immutable final-version manager, budget/concurrency estimator, Flow 04/05
  amendment bridge, partial-final-failure/resume manager, final review builder,
  final-image-lock validator, request-hash invalidation engine, and redacted
  metadata writer.
- PPT Agent lock-to-`editppt` prepare adapter, source-provenance validator,
  reconstruction request-Hash builder, structured-input authority resolver,
  native-object and independent-bitmap Manifest builder, font resolver,
  page record/finalize guard, false-flattening validator, editable-PPT
  diagnostic engine, review builder, targeted resume/invalidation manager, and
  editable-PPT-lock validator.
- Delivery request/profile normalizer, exact PPTX copy and byte-identity
  validator, reconstructed-preview HTML builder, approved speaker-notes
  exporter, PPTX-derived PDF exporter, final-image-lock-selected 4K copier,
  optional-format lineage validators, package inventory and privacy scanner,
  validation-summary and Manifest builder, technical-readiness gate, explicit
  delivery-lock validator, and targeted invalidation engine.
- Run-isolated output staging, managed-output collision, atomic replacement,
  previous-output preservation, rollback, stale-staging cleanup, and immutable
  attempt utility.
- Release-request and SemVer validator, exact-SHA candidate guard, complete
  release package and evidence builder, mandatory-gate aggregator, RC/formal
  approval and receipt validator, fixed real Canary runner and lock collector,
  server/macOS install receipt validator, promotion-diff allowlist, GitHub
  Release and attachment reconciler, stable-channel resolver, clean-migration
  validator, emergency rollback manager, and release-lock validator.
- Gemini CLI reviewer, research-provider adapters, and the user-configured
  NewAPI/OpenAI-compatible image endpoint remain isolated integrations.

## Public Interfaces

- Skills communicate through declared run directory artifacts and explicit arguments.
- Scripts expose documented CLI flags and non-zero exit codes on validation failure.
- Manifests are durable phase gates; transient collaboration messages are advisory.
- Phase 1 persists `request.json`, `context-inventory.json`, `route.json`, and
  `workflow-state.json`.
- Flow 02 persists the Brief draft, conditionally approved research plan,
  isolated tracks, source/Claim/conflict/gap/coverage artifacts, review page,
  and independently approved research and requirements locks.
- Flow 03 persists asset inventory and permissions, selected snapshots,
  deterministic derivatives, reproducible datasets, information-claim modules,
  coverage, conditional decisions, a review page, package, and material freeze.
- Flow 04 persists narrative candidates, the selected plan, stable page
  specifications, controlled decisions, diagnostics, a fishbone review and
  static snapshot, narrative state, and independently approved narrative and
  page-spec locks.
- Flow 05 persists three-page smoke previews and explicit approval, visual
  layers, exact-content layers, composition recipes, flattened previews,
  thumbnails, annotations, typed Issues and Suggestions, immutable versions,
  page-spec amendments, diagnostics, page state, Provider fallback state, and
  an explicitly approved zero-Issue layered layout lock.
- Flow 06 persists the render-mode plan, three-page final calibration and
  approval, locked Provider configuration, immutable native and standard-4K
  versions, requests, Issues, Suggestions, diagnostics, costs, page state,
  review snapshot, and an explicitly approved zero-Issue final image lock.
- Flow 07 persists source provenance, native `editppt` run state, per-page
  requests, Manifests, page PPTX files, previews, object inventories,
  validations, Issues, Suggestions, final editable deck, review snapshot, and
  an explicitly approved zero-Issue editable-PPT lock.
- Flow 08 persists a normalized delivery request, immutable attempts, the
  standard-professional package, exact copied PPTX, reconstructed-preview HTML,
  approved speaker notes, validation summaries, optional PPTX-derived PDF,
  optional locked standard-4K images and lineage, delivery Manifest, technical
  readiness, and an explicitly approved zero-Issue delivery lock.
- Flow 09 persists the release request and attempts, candidate Manifest, two
  explicit approvals, RC/formal publication receipts, 80-server and macOS
  install receipts, fixed real Canary evidence and Flow 01-through-08 locks,
  stable-channel receipt, rollback request/approval/receipt, and explicit
  zero-Issue release lock.
- Flow 04, Flow 05, Flow 06, and Flow 07 use one ephemeral `127.0.0.1` review service
  with a Run-scoped token and separate versioned allowlisted operations. The
  browser is not durable state.
- `ppt-imagegen` exposes stable `style-preview`, `layout-preview`,
  `final-render`, and page-repair contracts and writes generated images,
  locks, approvals, hashes, manifests, and sidecar metadata only under the
  selected run directory.

## Forbidden Dependencies

- No Claude `Task`, `SendMessage`, `.claude-plugin`, command namespace, or agent frontmatter.
- No resource path derived from caller cwd.
- No role skill writes another role's owned artifact.
- No `requirements.md` file-existence check may replace dual-lock approval.
- No authenticated, private, cookie-backed, paid, or sensitive source access
  without conditional plan approval.
- No unsupported, conflicted, insufficient, or stale Claim may be rewritten as
  an unqualified fact.
- No Flow 03 general research, chapter ordering, page assignment, final layout,
  creative image generation, semantic fact rewrite, or invented data.
- No `materials.md` file-existence check may replace a valid material freeze.
- No Flow 04 start from stale or missing research, requirements, style, or
  material locks.
- No `outline.json.approved`, narrative JSON existence, HTML existence, DOM,
  localStorage, screenshot, or collaboration message may replace explicit
  narrative and page-spec lock approval.
- No narrative candidate proliferation without a material framework, audience,
  evidence, or emphasis tradeoff.
- No factual page without allowed Claims, quantitative page without data-pack
  lineage, or selected asset without downstream permission.
- No pixel-level freeform layout, silent page expansion, hidden font reduction,
  must-use deletion, timing compression, or page-local approval entering Flow
  05 before the whole-deck page-spec lock.
- No review service external bind, general filesystem API, traversal, symlink
  escape, persisted review token, external content transmission, stale
  operation, or browser-only persistence.
- No Flow 05 start from stale research, requirements, style, material,
  narrative, or page-spec locks.
- No Provider-generated body copy, data, chart labels, citations, or Logos may
  replace deterministic exact content.
- No remaining-page generation before explicit three-page low-quality layout
  calibration approval.
- No unbounded, unversioned, non-Issue-directed, or critical-metric-regressing
  automatic repair; Provider transport retries remain separately bounded.
- No repair may change preserved or unrelated regions or layers without an
  explicit declaration.
- No Flow 05 amendment may change facts, data, material assignment, narrative
  role, order, timing, or page budget without returning to Flow 04.
- No blocking layout Issue may be bypassed through `accepted-with-warning`.
- No Provider placeholder may satisfy calibration, page readiness, whole-deck
  approval, or layout locking.
- No flattened-preview-only approval may replace reproducible layer, recipe,
  version, diagnostic, and approval evidence.
- No unknown-license or sensitive asset may be uploaded, embedded, or
  published outside its recorded use-specific permission.
- No chart or quantitative visual may bypass the reproducible data pack.
- No direct hand-built final PPTX or HTML outside the delivery script.
- No dependency on `/Users/.../.codex/skills/newapi-imagegen` or another global
  user skill.
- No API key, token, authorization header, or credential source value in
  prompts, stdout, metadata, or run manifests.
- No final batch rendering before style lock, layered layout lock, and the
  separate three-page highest-quality calibration approval.
- No Flow 06 start from stale, failed, placeholder-backed, Issue-bearing, or
  Hash-mismatched upstream or Flow 05 inputs.
- No implicit render-mode selection or mode change after calibration without
  invalidation.
- No exact-content page rendered as unconstrained `full-slide`.
- No free final composition redesign or layout drift outside recorded
  tolerances.
- No silent Provider, model, Profile, parameter, reference-policy, dimension-
  policy, or shared-tool change after final calibration.
- No dependency on requested dimensions as proof of native output quality and
  no `NATIVE_4K` claim unless decoded output is exactly `3840x2160`.
- No repair or repeated enhancement from an `UPSCALED_4K` derivative.
- No unapproved second final-image repair, unbounded repair, or conflation of
  Provider transport retry with design-repair rounds.
- No blocking final-image Issue bypass through `accepted-with-warning`.
- No Provider placeholder accepted as final calibration, page readiness, or
  final-image-lock evidence.
- No continuation after material budget or pricing assumptions become invalid.
- No whole-deck final image approval with missing native or standard images,
  failed, stale, unselected, placeholder-backed, or Issue-bearing pages.
- No downstream consumption of a version not selected in
  `final-image-lock.json`.
- No general image, PDF, scanned-PPT, or screenshot conversion routing through
  `ppt-slide`.
- No Flow 07 start from stale or Issue-bearing upstream locks or missing
  selected page, layer, asset, dataset, permission, font, or provenance files.
- No OCR or pixel inference may override approved structured copy or data.
- No duplicate page-job, page Manifest, or handoff/result state around the
  bundled `editppt` runtime.
- No page PPTX may depend on custom page-local code that cannot rebuild from
  `manifest.json`.
- No full-slide final image may be used as a flattened background with editable
  overlays.
- No structured text, shape, table, chart, formula, or notes content may be
  flattened when approved structured input exists.
- No direct Flow 07 image generation, independent image backend, Codex OAuth
  file read, or `~/.editppt/config.yaml` read.
- No missing essential asset may be replaced by an unapproved generated
  approximation.
- No blocking editable-PPT Issue may be bypassed through
  `accepted-with-warning`.
- No page record, deck finalization, or editable-PPT lock with incomplete,
  stale, failed, unselected, or Issue-bearing pages.
- No hand-authored `ppt-imagegen` or `ppt-slide` production package that
  bypasses Yao Governed evidence.
- No Flow 08 start from a stale, unapproved, Issue-bearing, missing,
  path-escaping, or Hash-mismatched editable lock, PPTX, reconstructed preview,
  notes mapping, or requested optional-format input.
- No delivery-time PPTX rebuild, mutation, flattening, SVG embedding, image
  replacement, metadata rewrite, or byte mismatch.
- No HTML preview that hides reconstruction differences by using Flow 06
  images as its sole display or loads remote code, fonts, tracking, analytics,
  or hosted dependencies.
- No notes inferred from images or legacy `outline.json`, and no image-built
  PDF, rerendered 4K output, or provenance-dropping optional package.
- No unrequested optional format or complete engineering archive in the
  standard package.
- No unmanaged output deletion, pre-validation replacement, partial final
  output, credential leakage, private absolute path, undeclared file, or
  acceptance surviving a changed delivery Manifest.
- No automatic, HTML, browser, screenshot, message, file-existence,
  technical-readiness, `accepted-with-warning`, or sequential `ppt-review`
  substitute for explicit Flow 08 user acceptance.
- No ordinary `main` merge, local release command, dirty worktree, mutable
  unfixed ref, reused request, version, or tag may create an RC.
- No local Codex or macOS verifier may create remote tags, GitHub Releases,
  attachments, RC/stable refs, or rollback writes.
- No CI credential, token, key, authorization value, cookie, or secret source
  may enter repository files, prompts, logs, reports, receipts, artifacts, or
  Release attachments.
- No incomplete, skipped, stale, missing, warning-accepted, failed, or
  Hash-mismatched release gate or package may become approvable.
- No RC publication before its first exact-package approval and no formal
  promotion before the separate dual-install/full-Canary approval.
- No mock-only, partial, private-data, stale-receipt, model-switched,
  quality-reduced, budget-bypassed, or non-versioned release Canary.
- No formal promotion without exact-archive 80-server and macOS new-task
  installation receipts.
- No non-allowlisted Skill, script, prompt, template, asset, test, schema,
  dependency, or behavior change during RC-to-final promotion.
- No unreleased `main` or RC-only commit may enter `release/stable`.
- No in-place Claude compatibility layer, long-term dual runtime, automatic
  user-config rewrite, or historical Run rewrite.
- No deletion, overwrite, concealment, or reuse of a bad tag, Release,
  Manifest, checksum, receipt, or version during rollback.
- No release completion based only on CI green state, GitHub Release existence,
  one install environment, the first approval, or stable movement without a
  valid `release-lock.json`.
