# Acceptance Criteria: ppt-agent-codex-plugin-migration

## User-Visible Criteria

- After marketplace installation and opening a new Codex task, PPT requests route to the `ppt` skill.
- Phase 1 captures the original request, inspects relevant local presentation
  materials, distinguishes new deck, template exploration, review, revision,
  resume, and delivery intents, and asks only questions that block the selected
  next step.
- Flow 02 asks a minimum set of pre-research questions, performs complete
  research, and asks a second evidence-driven clarification pass without
  repeating known answers.
- Broad, conflicting, long-running, paid, authenticated, private, sensitive,
  or strict-source research stops for conditional research-plan approval;
  normal bounded public research may start automatically.
- The user can review the final Brief, coverage, critical Claims, source
  distribution, conflicts, and gaps in one local review surface.
- Flow 02 completes only after the user independently approves both
  `research-lock.json` and `requirements-lock.json`.
- Flow 03 presents a structured material review covering modules, priority,
  Claims, datasets, assets, permissions, style fit, overload, conflicts, and
  gaps.
- Normal material packages freeze automatically after deterministic
  validation; missing must-use content, rights/sensitivity risk, severe
  overload, or mutually exclusive candidates stop for a user decision.
- Flow 04 presents the complete deck as an interactive fishbone whose spine
  shows narrative and page order, upper branches show content and evidence,
  and lower branches show semantic layout, density, visual weight, and
  transitions.
- The fishbone supports controlled page and section edits, conditional
  narrative alternatives, risk filtering, semantic wireframes, page-detail
  inspection, and deck-level diagnostics without becoming a freeform
  pixel-layout editor.
- The user explicitly approves `narrative-lock.json` before complete page
  specifications are finalized, then explicitly approves the whole deck before
  `page-spec-lock.json` is written.
- Flow 04 locks near-final visible page copy and structured speaker guidance.
  Exact typography sizes, pixel positions, decoration, and rendered
  composition remain in later layout work.
- When must-use content exceeds the approved page or speaking-time budget, the
  fishbone stops with quantified expansion, priority, and speaking-content
  alternatives instead of silently adding pages, shrinking text, or dropping
  content.
- A request for multiple visual templates routes to the bundled
  `ppt-imagegen` skill and stops after presenting the generated options for user
  selection.
- Style exploration presents 4-6 materially different low-quality 16:9
  directions with names, fit, risks, and recommendation; simple recolors do not
  satisfy the criterion.
- When style is not explicit, style exploration starts only after valid Flow 02
  research and requirements locks.
- Style approval writes a valid `style-lock.json`, `style-guide.md`, and hashed
  approved style master before page image production can proceed.
- Flow 05 first presents low-cost hybrid previews for the cover,
  representative-content page, and most-complex page and stops for explicit
  layout-calibration approval before generating the remaining pages.
- Every layout preview combines a generated visual layer with exact real text,
  data, charts, Logos, citations, and approved assets from a deterministic
  content layer.
- The user can review the full deck in gallery, filmstrip, presentation,
  version-difference, and visual-annotation modes.
- The user can mark bounded regions, issue types, desired results, preserved
  regions, and editable regions; automatic repair changes only the required
  deterministic or generated layers.
- Each page retains the initial version and at most two automatic repair
  versions. The system recommends a version, but the user selects it.
- Minor meaning-preserving copy changes may be proposed and revalidated inside
  Flow 05. Substantive content, data, material, narrative, order, or budget
  changes return to Flow 04.
- Successful pages remain reviewable when another page fails, and resume only
  repeats failed, stale, missing, or invalidated work.
- Provider-unavailable placeholders permit content and geometry review but are
  visibly incomplete and cannot be approved.
- The complete low-cost deck locks only after every reproducible Issue is
  cleared and the user explicitly approves the whole deck.
- Before full highest-quality rendering, the user reviews and approves a
  three-page calibration batch covering the cover, a representative page, and
  the most complex page.
- Final rendering preserves the approved low-quality layout and does not
  silently invent a new composition.
- The user can review and adjust a per-page mixed render-mode plan before final
  calibration. Exact-content pages use deterministic `visual-layer`
  composition, while eligible low-text visual pages may use `full-slide`.
- Every highest-quality calibration page reaches zero-Issue `ready` status and
  has one selected version before one explicit batch approval unlocks the
  remaining pages.
- After calibration approval, the Provider, model, Profile, relevant
  parameters, observed dimensions, and render-mode-plan Hash remain locked.
  Changing them requires a new three-page calibration.
- Each page exposes the Provider-native image and a standard `3840x2160`
  image. Only actual decoded `3840x2160` native output is labeled
  `NATIVE_4K`; deterministic derivatives are labeled `UPSCALED_4K`.
- The user can compare low- and highest-quality output, zoom the native image,
  compare immutable versions, annotate regions, inspect Issues, Suggestions,
  costs, timing, and repair history, and select one version per page.
- The first Issue-directed repair runs automatically. A second repair requires
  explicit user approval after showing scope, cost, and drift risk. Unresolved
  Issues after two rounds block the page.
- Successful final pages remain available when another page fails. Provider
  outage placeholders remain visibly incomplete and cannot be calibrated,
  selected as ready, or locked.
- Before highest-quality batches start, the user sees estimated calls, cost,
  repair reserve, elapsed time, and concurrency. Material budget or pricing
  changes stop for approval.
- The final image stage completes only after every page is ready, every blocking
  Issue is resolved, one version is selected per page, and the user explicitly
  approves `final-image-lock.json`.
- Flow 07 starts only from current Hash-valid page-spec, layout, and final-image
  locks and presents an exact blocker when a selected page, layer, asset,
  dataset, font decision, permission, or provenance record is missing or stale.
- The user can compare every selected final image with its reconstructed
  PowerPoint preview and inspect native text, shape, table, chart, formula,
  notes, independent bitmap objects, font substitutions, asset provenance,
  Issues, and Suggestions.
- Approved text, simple geometry, supported tables, data-backed charts,
  formulas, and speaker notes are editable PowerPoint objects. Complex visuals
  remain independent replaceable image objects rather than one flattened page.
- A deck using a full-slide final image as a background with editable text or
  shapes overlaid is rejected rather than presented as object-level editable.
- Successful reconstructed pages remain recorded when another page fails, and
  resume reruns only missing, failed, stale, invalidated, changed, or
  reconstruction-request-Hash-mismatched pages.
- Flow 07 completes only after every page and the final deck pass deterministic
  and visual validation, every blocking Issue is resolved, and the user
  explicitly approves `editable-ppt-lock.json`.
- Flow 08 presents a standard professional package containing the exact
  approved editable PPTX, a local HTML preview of the reconstructed deck,
  approved speaker notes, validation summaries, a technical delivery manifest,
  and a final acceptance lock.
- The delivered PPTX is byte-for-byte identical to the PPTX approved by
  `editable-ppt-lock.json`; delivery never replaces it with an SVG-embedded,
  image-backed, or newly generated deck.
- The HTML preview displays Flow 07 reconstructed pages and remains usable in
  gallery, scroll, presentation, keyboard, fullscreen, notes, desktop, mobile,
  and reduced-motion modes without network dependencies.
- The exported Markdown notes preserve the final PPTX note mapping and approved
  content without image inference, legacy outline fallback, rewriting, invented
  talking points, credentials, or private source paths.
- PDF and standard-4K page images are delivered only when requested. Requested
  PDF is derived from the editable PPTX; requested 4K files are exact copies of
  the versions selected by `final-image-lock.json`.
- A missing unrequested optional format is reported as a Suggestion. A missing
  explicitly requested format blocks final delivery acceptance without
  invalidating the already approved editable PPTX.
- A failed delivery attempt leaves the previous valid package intact. Resume
  rebuilds only missing, failed, stale, invalidated, or request-changed outputs.
- After technical validation, the user can inspect the file inventory, sizes,
  paths, requested and omitted formats, validation result, and Suggestions.
  Explicit acceptance writes `delivery-lock.json`.
- Before the delivery lock exists, the workflow reports technical readiness
  but does not claim the entire PPT workflow is complete.
- Flow 09 begins only from a committed `release-request.json` that shows the
  target SemVer, RC number, exact commit, required gates, fixed Canary,
  Provider budget, release refs, artifact profile, rollback target, and
  approval requirements.
- The user reviews one complete RC evidence summary before any remote release
  write. Explicit approval is required before 80-server CI creates the RC tag,
  GitHub Prerelease, attachments, or RC marketplace ref.
- Every RC runs one complete real Provider-backed fixed standard Deck through
  Flow 01 to Flow 08 in addition to offline tests.
- The user can inspect real Canary calls, costs, dimensions, Provider/model/
  Profile identity, retries, repairs, outputs, Issues, Suggestions, and every
  lock. Budget, timeout, pricing, Provider, model, Profile, or contract drift
  blocks promotion.
- The RC is installed in both a clean 80-server CI environment and a clean
  macOS Codex environment. The macOS check installs the exact RC ref, opens a
  new task, proves natural-language PPT routing and bundled Skill discovery,
  executes outside the source checkout, runs the full Canary, and verifies
  uninstall and clean reinstall.
- The user reviews both install receipts and the full Canary and explicitly
  approves formal promotion. The first approval cannot authorize this second
  gate.
- Formal promotion rejects any RC-to-final change outside version metadata,
  generated version indexes, and Changelog headings or dates.
- After formal approval, CI creates the immutable tag and GitHub Release,
  uploads the complete verifiable package, verifies installation from the
  formal tag, advances `release/stable`, and proves stable resolves to the
  exact formal package.
- Clean migration from Claude `1.x` disables or removes old runtime
  entrypoints, installs Codex `2.x`, requires a new Codex task, preserves
  historical Runs without rewriting them, and resumes only Runs satisfying
  current locks.
- A blocking released defect preserves the bad tag and Release, moves
  `release/stable` to the last-known-good version only after emergency
  approval and install verification, and then proceeds through a new Patch RC.
- Formal release completion is shown only after `release-lock.json` binds the
  GitHub Release, every attachment Hash, both environment receipts, the full
  real Canary, stable resolution, zero-Issue state, and final user approval.
- The workflow still exposes intake/routing, requirements research, material
  curation, narrative and page-spec approval, layout preview, design/review,
  editable reconstruction, delivery, installation, RC publication, formal
  promotion, stable verification, rollback, and release locking.
- Requirement, narrative, page-spec, layout, and calibration hard stops
  require the defined explicit user decisions.
- Resume from an existing valid run id does not repeat approved or accepted work.
- Final delivery produces the exact approved editable PPTX, reconstructed-page
  HTML preview, speaker notes, validation summaries, and
  `delivery-manifest.json` by default; PDF and 4K remain request-only.
- User-facing documentation contains Codex installation and usage only.
- The plugin never requires the separately installed global
  `newapi-imagegen` skill.
- The `ppt-imagegen` package is generated and governed through
  `yao-meta-skill`, not hand-scaffolded as an ungoverned Skill.

## System Criteria

- The official Codex plugin validator succeeds.
- Every plugin skill passes the Codex skill quick validator.
- `ppt-research` creates isolated research tracks, a normalized source ledger,
  stable claim ids, conflict and gap artifacts, a coverage report, and a
  human-readable review page.
- Every important Claim records its criticality, status, supporting and
  contradicting source ids, available dates, freshness, confidence,
  limitations, and allowed downstream use.
- Critical quantitative, date, market, policy, regulatory, and time-sensitive
  Claims use risk-based verification; community or social content alone cannot
  verify a high-risk fact.
- Research completion requires coverage of every planned question, verified
  critical Claims, acceptable source diversity/freshness, and no critical gap.
  A source count or model judgment alone cannot pass the gate.
- Query, source, time, retry, and concurrency budgets are durable. Budget
  exhaustion before the coverage gate passes stops for user action.
- `requirements.md` existence never satisfies approval. Resume validates both
  locks, their approval fields, and their hashes.
- Query hashes, canonical source identities, normalized URLs, and content
  hashes prevent duplicate research during resume.
- Purpose, audience, core-message, fact-cutoff, source-policy, page/time
  budget, tone, and wording changes follow targeted invalidation rules rather
  than blindly reusing or discarding all research.
- `ppt-content` material-pack mode creates information-claim modules without
  deciding chapter order, page ids, or layouts.
- Asset inventory records source path, content Hash, type, structural metadata,
  ownership, rights, sensitivity, availability, and parse state.
- Only selected assets are copied into the Run. Every snapshot and derivative
  preserves source/output hashes and deterministic lineage.
- OCR remains a confidence-labeled candidate. Creative generation, semantic
  rewriting, invented data, and final layout selection are rejected in Flow
  03.
- Complete material inventory is preserved while every item is classified as
  `must-use`, `recommended`, `reserve`, or `forbidden` with an audit reason.
- Every quantitative visual references a versioned `dataset_id` containing
  original values, units, definitions, time range, Claims, sources,
  transformations, formulas, tools, and hashes.
- Asset permissions independently gate local analysis, provider reference,
  final embedding, and external publication.
- Semantic curation and asset inventory may run in parallel with style
  exploration, but final visual-fit decisions and selected snapshots require
  the current style hash.
- Flow 03 performs no general research. Targeted amendments inside the approved
  Flow 02 scope update upstream locks; new scope, policy, cutoff, critical
  conflict, or budget change reopens Flow 02.
- `materials.md` existence never satisfies completion.
  `material-freeze.json` must validate all upstream and package hashes.
- Flow 04 cannot start without valid research, requirements, style, and
  material locks.
- Narrative framework selection produces one recommended candidate by default
  and creates two or three alternatives only for material structure,
  emphasis, audience, or evidence tradeoffs.
- Every page has a stable `page_id`, one core conclusion, near-final visible
  copy, supporting Claims, datasets, modules and assets, structured speaker
  guidance, semantic regions, density, visual weight, timing, and transitions.
- Factual pages cannot lock without allowed Claims. Quantitative pages cannot
  lock without reproducible datasets. Selected assets cannot lock without
  permitted downstream use.
- Controlled edit operations record target, actor, time, reason, before Hash,
  and proposed change, then pass server-side evidence, data, permission,
  budget, style, density, and continuity validation before an atomic write.
- Semantic wireframes permit layout-grammar selection, region reorder,
  relative proportion changes, and primary/secondary emphasis but reject
  pixel-level freeform composition.
- `narrative-lock.json` hashes the selected framework, sections, page ids,
  budget, deck message, climax, resolution, action, coverage, and upstream
  locks.
- Page review may be tracked per page, but `page-spec-lock.json` is written
  only after whole-deck order, transitions, coverage, permissions, budgets,
  text capacity, density, style, rhythm, and explicit approval pass.
- The narrative review service binds only to `127.0.0.1`, uses an ephemeral
  non-persisted Run token, exposes only allowlisted operations, rejects
  traversal, symlink escape, stale hashes, and conflicting sessions, and sends
  no review content externally.
- Browser DOM, localStorage, screenshots, generated HTML, generated JSON, and
  collaboration messages never satisfy either Flow 04 approval gate.
- Resume validates all upstream and Flow 04 hashes. Reorder recalculates
  transitions; page-local changes invalidate only dependent pages and
  downstream layouts; narrative, budget, material, style, and permission
  changes follow dependency-scoped invalidation.
- Flow 05 cannot start without current research, requirements, style, material,
  narrative, and page-spec locks.
- Every layout preview preserves separately hashed visual layer, deterministic
  content layer, composition recipe, and flattened `1280x720` review image.
- Provider prompts for layout-preview visual layers reject exact body copy,
  data, chart labels, citations, and Logos; these remain deterministic.
- Requested Provider dimensions, decoded visual-layer dimensions, content-layer
  dimensions, and final composite dimensions are recorded independently.
- Thumbnails are derived from the composite without new Provider calls.
  Enhanced preview quality is page-scoped and preserves the current recipe.
- `layout-smoke-approval.json` explicitly approves the cover,
  representative-content page, and most-complex page before remaining layout
  generation.
- Visual annotations preserve normalized region geometry, target version,
  severity, expected outcome, preserved and editable regions, before Hash, and
  resolution state.
- The repair router sends exact copy, data, Logo, chart, asset, geometry, crop,
  mask, alignment, and composition changes to deterministic rendering and only
  background or primary-visual changes to the image Provider.
- Each page allows at most two complete automatic repair rounds. Every round is
  Issue-directed, immutable, fully revalidated, and rejected if it regresses an
  already passing critical metric.
- Provider transport retries are bounded and tracked separately from design
  repair rounds.
- Initial and repaired versions retain scores, changed regions and layers,
  resolved and introduced Issues, operations, cost, time, and hashes. A model
  recommendation cannot write approval.
- Meaning-preserving page-spec amendments rerun Flow 04 validation, refresh the
  whole-deck page-spec lock, and invalidate dependent previews.
- Blocking `Issue` and optional `Suggestion` are distinct. Every Issue must
  reach resolved status; `accepted-with-warning` cannot satisfy Flow 05.
- Page failures preserve successful pages and record stage, category,
  retryability, attempts, and last valid version.
- Provider placeholders are explicit, cannot satisfy layout calibration, and
  cannot enter the layered layout lock.
- `layout-lock.json` records upstream locks, calibration, sequence, shared
  style, tool versions, diagnostics, selected page versions, visual/content
  layers, recipes, assets, datasets, geometry, Provider/model/Profile and
  dimensions, repair history, flattened previews, zero-Issue state, and
  explicit whole-deck approval.
- Style or shared composition changes invalidate calibration and all pages.
  Page-spec, asset, dataset, permission, layer, recipe, renderer, annotation,
  and Issue changes invalidate only dependent pages unless they alter order or
  narrative.
- Flow 06 cannot start without current research, requirements, style, material,
  narrative, page-spec, and layered layout locks and every referenced Flow 05
  layer, recipe, preview, dataset, asset, and permission.
- `render-mode-plan.json` records each page id, selected mode, rationale,
  exact-content risk, deterministic overlays, Provider references, composition
  recipe, preserved/editable regions, validation profile, and dependency
  Hashes.
- `visual-layer` final pages preserve exact copy, data, charts, Logos,
  citations, and approved assets deterministically. `full-slide` pages are
  restricted to eligible low-text pages and may receive deterministic
  overlays.
- Final generation preserves region structure, major geometry, safe areas,
  hierarchy, focal relationships, and asset placement. Detail, lighting,
  material, texture, edge quality, and controlled crop may change only within
  recorded tolerances.
- `final-calibration-approval.json` cannot be written until the cover,
  representative-content page, and most-complex page independently pass
  deterministic and visual validation with zero Issues and selected versions.
- Final calibration locks Provider, model, Profile, relevant generation
  parameters, reference policy, render-mode-plan Hash, requested and observed
  dimensions, and deterministic tool versions. Silent model switching is
  rejected.
- Every version preserves its native source. Non-native-4K output receives one
  separate deterministic `3840x2160` derivative with tool version, parameters,
  input Hash, output Hash, and `UPSCALED_4K` status. Repair starts from native
  output.
- Per-page request Hashes cover upstream locks, page specification, selected
  layout version and recipe, render mode, Provider configuration, references,
  assets, datasets, permissions, prompts, exact-content inputs, and tool
  versions.
- Deterministic final-image validation checks exact content, data lineage,
  Logos, citations, assets, permissions, locks, files, dimensions, request and
  version linkage, Hashes, and native/standard-4K provenance.
- Visual final-image validation checks layout drift, blur, noise, banding,
  pseudo-text, malformed important content, crop, safe areas, layer
  integration, page style, and whole-deck continuity.
- Blocking final-image `Issue` and optional `Suggestion` are distinct. Every
  Issue must reach resolved status; `accepted-with-warning` cannot satisfy page
  readiness, calibration, whole-deck approval, or final locking.
- The first design-repair round is automatic and Issue-directed. A second
  repair requires user approval. Both create immutable versions, preserve
  unaffected regions, rerun diagnostics, and remain distinct from bounded
  Provider transport retries.
- Initial and repaired final versions retain native and standard images,
  differences, resolved/remaining/introduced Issues, Suggestions, diagnostics,
  layers and operations, costs, elapsed time, retries, and all Hashes.
- Meaning-preserving final-image amendments refresh Flow 04 page-spec and Flow
  05 layout validation and invalidate only dependent pages. Fact, data,
  conclusion, Claim, asset, material, narrative, order, structure, timing, or
  budget changes return to Flow 04 and Flow 05.
- Failed final pages record category, stage, retryability, transport attempts,
  repair round, last valid version, request Hash, and next action. Resume
  processes only missing, failed, stale, invalidated, changed, or
  Hash-mismatched pages.
- Provider-unavailable placeholders cannot become ready, satisfy calibration,
  or enter the final image lock. Replacing the Provider or model invalidates
  calibration.
- The Flow 06 review surface reuses the localhost-only controlled transport
  with a separate allowlist and provides gallery, filmstrip, presentation,
  native zoom, low/high comparison, version difference, annotation, and
  page-cost diagnostics without browser-state authority.
- Flow 06 records estimates and actuals for calls, Provider cost,
  deterministic processing, repair reserve, elapsed time, retries, repairs,
  and concurrency. Projected overrun, pricing change, abnormal repair demand,
  or unreliable estimates stop the batch.
- `final-image-lock.json` records explicit whole-deck approval, all upstream
  Hashes, render-mode plan, calibration, Provider configuration, page order,
  request Hashes, selected versions, native and standard-4K provenance,
  references, Issues, Suggestions, repairs, diagnostics, costs, time, ready
  state, and zero-Issue state.
- `ppt-slide` preserves the MIT license and source provenance for
  `ningzimu/image-to-editable-ppt-skill` pinned at
  `fb869763127fd31ba7288d905671ffc4ea542f60`, while its public route is limited
  to the internal Flow 07 contract.
- `ppt-slide` satisfies Yao Governed Skill IR, compiler, trigger/output eval,
  Atlas, conformance, trust, package/install, upgrade, drift, waiver, and
  Review Studio gates with unavailable evidence labeled `missing evidence`.
- The PPT Agent prepare adapter produces native `editppt` deck, page-job,
  run-state, notes, and page-request artifacts without adding a duplicate page
  ledger or page Manifest layer.
- Flow 07 preserves `prepare -> run next -> dispatch/local -> record ->
  finalize`, active dispatch leases, page-local worker ownership, page reset
  guards, partial progress, and Manifest-based final assembly.
- Every page `manifest.json` independently rebuilds its page PPTX and preview;
  `run record` rejects missing coordinates, non-passing validation, false
  editability, exact-content drift, missing provenance, or artifacts that
  depend on custom page-local code.
- Flow 07 uses structured page content and data before layout geometry and
  selected final images; OCR is validation or missing-evidence support and
  cannot override approved copy or values.
- The migrated runtime has no independent image Provider path, does not read
  `~/.codex/auth.json` or `~/.editppt/config.yaml`, and routes missing required
  assets to the owning upstream flow.
- Native-object and independent-bitmap rules are validated per object. A
  capability boundary such as a photograph remaining a replaceable bitmap is
  allowed, while structured content flattened despite available structured
  input is blocking.
- Deterministic Flow 07 validation checks upstream Hashes, exact content and
  data, native object structure, coordinates, safe areas, fonts, assets,
  permissions, provenance, notes, page order, Manifest rebuild, PPTX package
  integrity, and full-slide raster fallback.
- Visual Flow 07 validation checks geometry, typography hierarchy and wrapping,
  colors, crop, focal placement, charts, Logos, citations, missing or duplicate
  content, unexpected flattening, and whole-deck continuity.
- Blocking editable-PPT `Issue` and optional `Suggestion` are distinct. Every
  Issue must be resolved; `accepted-with-warning` cannot satisfy record,
  finalize, review approval, or locking.
- Flow 07 invalidation routes content and page-structure changes to Flow 04,
  layout and layer changes to Flow 05, final visual changes to Flow 06, and
  page-local reconstruction changes only to dependent Flow 07 pages unless a
  shared runtime contract changes.
- `editable-ppt-lock.json` records source and tool versions, every upstream
  Hash, page order, reconstruction request Hashes, page artifact Hashes, native
  and bitmap object inventories, font decisions, Issues, Suggestions, final
  deck and validation Hashes, zero-Issue state, and explicit approval.
- `delivery-request.json` normalizes the default `standard-professional`
  profile, mandatory and optional formats, filename, output path, collision
  policy, request source, time, and upstream Hashes before staging begins.
- The delivery runtime consumes `editable-ppt-lock.json`, validates every
  required source, stages the full package in a temporary sibling, validates
  it, writes the Manifest, atomically replaces `output/`, verifies final
  Hashes, and retains the previous valid output on failure.
- Legacy delivery dependencies on `slide-*.svg`, per-slide and holistic SVG
  review Markdown, `accepted_with_warning`, SVG-embedded PPTX construction,
  legacy `outline.json` note inference, and caller-cwd path resolution are
  absent.
- The HTML preview contains only local assets, escapes untrusted content,
  includes complete page coverage and correct page order, and contains no CDN,
  analytics, tracking, remote fonts, remote scripts, credentials, or private
  absolute source paths.
- The speaker-notes export covers every page and matches the approved PPTX
  notes mapping.
- Requested PDF records converter, version, platform, command profile,
  input/output Hashes, page count, dimensions, warnings, and validation.
  Image-assembled PDF fails the contract.
- Requested standard-4K packaging preserves selected file bytes, stable page
  identity, page order, dimensions, native source Hash, quality label, Provider
  provenance, deterministic-upscale provenance, and a complete
  `4k-images-manifest.json`.
- The default package excludes research copies, private material snapshots,
  Provider prompts or raw responses, internal logs, temporary files, caches,
  review tokens, credentials, and unrelated Run artifacts.
- Source archive creation requires a separate explicit request and reviewed
  allowlist, privacy boundary, file count, total size, exclusions, and Hash
  inventory.
- Flow 08 deterministic validation checks all locks, requested formats, PPTX
  byte identity and integrity, notes, preview coverage, optional-format
  lineage, filenames, paths, sizes, Hashes, secrets, private paths, undeclared
  files, and complete staged-package atomicity.
- Blocking delivery `Issue` and optional `Suggestion` are distinct. Every
  Issue must be resolved; `accepted-with-warning` cannot satisfy technical
  readiness or delivery locking.
- `delivery-manifest.json` records the request, upstream Hashes, versions,
  complete file inventory, PPTX identity, preview and notes mapping,
  optional-format lineage, validations, Issues, Suggestions, staging lifecycle,
  rollback reference, and technical readiness without inferred approval.
- `delivery-lock.json` records the request and Manifest Hashes, all upstream
  Hashes, final output directory, accepted files and Hashes, requested-format
  satisfaction, zero-Issue state, acceptance time, and complete package Hash.
- Flow 08 rejects traversal, symlink escape, output outside allowlisted Run
  paths, unmanaged overwrite, credential leakage, private absolute paths,
  undeclared outputs, remote preview dependencies, and secret-bearing metadata.
- `release-request.json` is the only RC trigger. Ordinary `main` merges, local
  commands, dirty worktrees, mutable branch heads without a fixed SHA, and
  reused request ids cannot create a candidate.
- The first Codex-only formal version is `v2.0.0`, every version uses an RC,
  all version fields and refs agree, and no version or tag is reused.
- The 80-server CI runner proves an exact clean checkout and runs the complete
  required SpecNav, OpenSpec, Codex, Yao, static, unit, red-team,
  deterministic E2E, sensory, package/install, upgrade, drift,
  clean-migration, and package-relative path gates.
- A candidate with any failed, skipped, stale, missing, warning-accepted, or
  Hash-mismatched mandatory gate cannot become approvable.
- RC and formal packages contain the plugin archive, `SHA256SUMS`, Release
  Manifest, SBOM, source/builder/dependency/tool provenance, validation,
  install and Canary reports, Changelog, migration guide, limitations, and
  rollback target.
- CI credentials remain in the 80-server Secret Store and are absent from
  repository files, prompts, logs, artifacts, reports, receipts, and Release
  attachments.
- `rc-publication-approval.json` binds the exact request, source, archive Hash,
  results, budgets, risks, refs, rollback target, and external writes.
  `rc-publication-receipt.json` proves the created immutable RC state.
- The fixed Canary uses versioned public non-sensitive inputs and covers
  style, layout, final images, 4K lineage, editable reconstruction, notes,
  standard delivery, representative text/data/complex/image-heavy pages, and
  all Flow 01 through Flow 08 locks.
- Server and macOS install receipts bind the exact archive Hash, refs, platform,
  Codex version, paths, discovered Skills, routing, commands, install actions,
  Canary evidence, and results.
- `formal-release-approval.json` requires both install receipts, a complete
  passing Canary, zero Issues, unchanged candidate inputs, and a valid
  allowlisted promotion diff.
- Formal CI publication reruns every gate and writes immutable formal Release
  and stable-channel receipts whose refs, attachment Hashes, and installed
  package match the approved Manifest.
- `main`, the RC ref, immutable tags, and `release/stable` remain separated;
  unreleased and RC-only commits cannot enter stable.
- Rollback preserves every immutable tag, Release, Manifest, checksum, and
  receipt, verifies the last-known-good target, records emergency approval and
  installation, and never deletes, overwrites, hides, or reuses a bad version.
- Flow 09 resume preserves immutable completed evidence and reruns only safe
  incomplete or invalidated steps. Request, source, version, package, schema,
  tool, dependency, fixture, Provider, budget, receipt, promotion, Release, or
  stable-ref drift invalidates dependent approvals.
- `release-lock.json` records the request, approvals, source, version, RC,
  tags, GitHub Release, refs, archive, checksums, SBOM, Manifest, reports,
  server and macOS receipts, Canary inputs/calls/costs/outputs/locks, stable
  resolution, rollback state, zero Issues, and final approval.
- `ppt-imagegen` validates `style-preview`, `layout-preview`, `final-render`,
  and page-repair requests in dry-run mode without credentials and resolves
  executable scripts relative to the installed plugin package.
- `style-preview` uses a low-cost quality tier, `layout-preview` remains
  reviewable but non-final, and `final-render` uses the provider's highest
  supported native quality.
- A successful image call writes a non-empty image plus metadata containing the
  request profile, purpose, dimensions, prompt hash, provider response kind,
  and reference-image hashes when applicable.
- Invalid output dimensions, unsupported profile combinations, missing
  reference images, missing credentials for a real call, and provider HTTP
  errors fail explicitly without reporting success.
- Requested and decoded dimensions are both recorded; native 4K is never
  claimed from request parameters alone.
- Changing a deck-wide style lock invalidates all dependent page images.
  Changing one page specification, layout, or referenced asset invalidates only
  the affected page unless the style lock changed.
- Matching approved per-page request hashes are skipped on resume.
- Page repair records issues, preserved regions, editable regions, attempts,
  and the resulting output hash.
- `ppt-imagegen` passes Yao Governed gates including Skill IR, resource
  boundary, governance, trigger eval, output eval, trust, package/install,
  drift, and Review Studio; unavailable evidence remains explicitly marked
  `missing evidence`.
- All plugin-owned resource defaults resolve from the plugin package when invoked outside the repository cwd.
- No active workflow contract references Claude `Task`, `SendMessage`, `.claude-plugin`, or `/ppt-agent:ppt`.
- The delivery script rejects malformed SVG and invalid review/outline gates before replacing final output.
- Existing representative run directories remain deliverable without schema migration.

## Data Criteria

- No database or remote persistence is introduced.
- Run artifacts remain isolated under `openspec/changes/<run_id>/`.
- Manifests and checkpoint files remain the durable state authority.
- Secrets, cookies, tokens, and credentials are not persisted.
- Full copyrighted sources are not copied by default; research artifacts keep
  necessary metadata, hashes, location pointers, and short evidence extracts.
- Private, authenticated, cookie-backed, and paid source contents are not
  accessed without conditional approval and are never persisted with their
  credentials.
- Research sources, Claims, conflicts, gaps, coverage, and both approval locks
  are durable run artifacts.
- Material inventory, usage policy, snapshots, deterministic derivatives,
  datasets, modules, coverage, decisions, review, package, and freeze are
  durable run artifacts.
- Narrative candidates, the selected narrative plan, page specifications,
  controlled decision records, diagnostics, static review snapshot, state,
  narrative lock, and page-spec lock are durable run artifacts.
- Local review tokens, browser state, and active local-server sessions are
  ephemeral and are never persisted as approval evidence.
- Layout visual layers, exact content layers, composition recipes, smoke
  approval, annotations, Issues, versions, amendments, diagnostics, state,
  review snapshot, flattened previews, and layered layout lock are durable Run
  artifacts.
- Image prompts, images, logs, and metadata are written under the selected run
  directory rather than inside the installed plugin.
- Style locks, layout locks, calibration approval, image workflow state, and
  page hashes are durable run artifacts.
- Render-mode plan, final calibration manifest and approval, immutable native
  and standard-4K page versions, requests, Issues, Suggestions, diagnostics,
  costs, final review snapshot, workflow state, and final image lock are durable
  Run artifacts.
- Release request, attempts, candidate Manifest, both approvals, RC and formal
  publication receipts, server and macOS install receipts, fixed Canary
  Manifest and locks, stable-channel receipt, rollback request/approval/
  receipt, and `release-lock.json` are durable change-level artifacts.
- CI secret values, GitHub tokens, private keys, authorization headers, and
  active install credentials are ephemeral and never enter durable artifacts.

## Component Criteria

- `ppt`, `ppt-research`, `ppt-content`, `ppt-slide`, `ppt-review`, and
  `ppt-imagegen` have explicit inputs, outputs, and verification sections.
- `ppt` owns both clarification passes and approval writes.
  `ppt-research` owns retrieval and evidence processing but cannot approve
  plans, requirements, or workflow gates.
- `ppt-content` owns material semantics and package assembly; deterministic
  scripts own file processing, datasets, review generation, and freeze
  validation.
- `ppt-content` owns narrative and page-spec semantics but cannot approve its
  own output. Deterministic scripts own fishbone generation, semantic-layout
  validation, diagnostics, local review transport, decision validation, lock
  validation, resume, and invalidation.
- The lead `ppt` skill owns the Flow 04 review session, explicit user approval
  actions, upstream amendment routing, and both lock writes.
- `ppt-imagegen` owns Flow 05 visual layers, deterministic composition,
  calibration inputs, annotations, repair routing, versions, page state,
  Provider fallback, resume, and layered layout-lock inputs.
- The lead `ppt` skill owns layout-calibration and whole-deck approval writes.
  Flow 04 and Flow 05 reuse one generic localhost review transport with
  separate allowlists and validators.
- `ppt-imagegen` owns Flow 06 render-mode planning, final rendering,
  deterministic composition, native/standard-4K processing, calibration
  inputs, request hashes, Issues, versions, repair, cost, page state, resume,
  invalidation, and final-image-lock inputs.
- The lead `ppt` skill owns Flow 06 page selection, second-repair approval,
  highest-quality calibration approval, amendment routing, and final whole-deck
  image approval. Flow 06 reuses the generic localhost transport with its own
  allowlist and validator.
- `ppt-slide` owns the Flow 07 prepare adapter, bundled `editppt` runtime, page
  worker prompt, page Manifest and native-object reconstruction contract,
  record/finalize validation inputs, resume, invalidation, and
  editable-PPT-lock inputs.
- The lead `ppt` skill owns Flow 07 dispatch orchestration, progress, upstream
  amendment routing, review, explicit whole-deck approval, and the approval
  write in `editable-ppt-lock.json`.
- `skills/_shared/scripts/deliver-deck.mjs` and delivery utilities own Flow 08
  request consumption, staging, exact PPTX copy, HTML, notes, summaries,
  optional PDF/4K packaging, validation, Manifest, atomic replacement,
  rollback preservation, and targeted resume.
- The lead `ppt` skill owns delivery-request confirmation, technical-ready
  presentation, user acceptance, and `delivery-lock.json`.
- Release utilities own request/version validation, archive/checksum/SBOM/
  provenance generation, gate aggregation, RC/formal Manifest construction,
  promotion-diff validation, install-receipt validation, stable resolution,
  rollback validation, and release-lock validation.
- The 80-server CI service exclusively owns remote tags, GitHub Releases,
  attachments, RC/stable refs, and rollback writes.
- The local lead workflow owns both release approval presentations and writes.
  The macOS task owns installed-plugin discovery, routing, package-relative
  execution, the fixed real Canary, uninstall/reinstall, and receipt evidence.
- `ppt-review` is optional verification inside Flow 05, Flow 06, or Flow 07 and
  cannot own Flow 08 state, approval, repair, selection, delivery, or locks.
- Shared resources are reused through package-relative paths rather than copied.
- Deterministic validation is implemented in scripts instead of duplicated prose.

## Verification Surfaces

- Facticity: compare Codex docs, plugin manifest, marketplace entry, and skill contracts.
- Static: JSON/YAML/Markdown validation, forbidden-reference scan, `node --check`, skill validation, and `git diff --check`.
- Unit: path resolution, registry resolution, image profile/request validation,
  research-plan routing, source/claim normalization, coverage and budget gates,
  dual-lock validation, asset inventory, selected snapshots, derivative
  lineage, module construction, dataset reproducibility, usage permissions,
  material freeze, narrative candidate routing, stable page ids, controlled
  operations, semantic layout grammar, text-capacity diagnostics, narrative
  and page-spec dual locks, localhost review isolation, hybrid visual/content
  layers, composition recipes, layout calibration, annotations, repair routing,
  two-round version limits, page-spec amendments, Issue-zero gates, layered
  layout locks, partial failure, Provider fallback, targeted invalidation,
  render-mode planning, final calibration, Provider locking, native/standard-
  4K provenance, final-image Issues, two-round repair, budget state, final
  image locking, image lock invalidation, hash resume, metadata redaction,
  PPT Agent prepare adaptation, page Manifest rebuild, native object and bitmap
  boundary validation, page record/finalize, font handling, editable-PPT
  resume/invalidation, editable-PPT locking, delivery-request normalization,
  exact PPTX copy, preview and notes generation, requested PDF and 4K
  derivatives, delivery Manifest/Lock, atomic replacement, rollback, and output
  transaction tests, release-request/version validation, candidate packaging,
  checksum/SBOM/provenance, gate aggregation, RC and formal receipts,
  promotion-diff allowlists, fixed real Canary, server/macOS install receipts,
  stable resolution, clean migration, emergency rollback, and release locking.
- Redteam: malformed SVG, traversal run id, missing review artifact, stale
  approval, false requirements approval based on file existence, authenticated
  source use without approval, unsupported Claims, hidden evidence conflicts,
  budget exhaustion, unauthorized provider upload, unknown-license final
  embedding, invented or mixed-definition data, stale material freeze, general
  research from Flow 03, narrative planning from stale upstream locks,
  unbound factual or quantitative pages, unauthorized page assets, HTML or
  browser-state false approval, stale fishbone operations, review-service
  traversal or external bind, silent page expansion, silent text shrinking,
  freeform pixel editing, stale page-spec lock, generated pseudo-text in exact
  content regions, flattened-preview-only locking, missing layout calibration,
  unbounded or regressive repair, modified preserved regions, hidden blocking
  Issues, accepted-with-warning layout completion, placeholder approval,
  stale page-spec amendment, missing page version, stale layer or recipe Hash,
  final rendering from stale upstream locks, final render-mode policy bypass,
  layout drift, silent Provider/model switch, false native-4K claims, repair
  from an upscaled derivative, unapproved second repair, accepted-with-warning
  final image completion, final placeholder approval, cost-overrun continuation,
  missing native source, incomplete final image lock, generic conversion route
  leakage, OCR overriding structured content, direct auth/config reads,
  duplicate page ledgers, false full-slide editability, flattened structured
  content, missing object provenance, invalid page Manifest, stale editable
  inputs, accepted-with-warning editable completion, incomplete
  editable-ppt-lock, SVG delivery dependency, SVG-embedded replacement PPTX,
  legacy review acceptance, legacy outline notes, non-identical copied PPTX,
  preview hiding reconstruction drift, remote preview dependency, image-built
  PDF, wrong 4K provenance, missing requested format, partial output overwrite,
  unmanaged output deletion, stale delivery acceptance, incomplete
  delivery-lock, cwd mismatch, credential leakage, invalid image dimensions,
  unsupported image profile combinations, ordinary-main auto-release, dirty or
  unfixed release source, reused version/tag/request, skipped release gate,
  incomplete Release package, CI secret leakage, unapproved RC publication,
  stale candidate approval, mocked real Canary, old Canary receipt reuse,
  Provider/model/quality switch, budget bypass, missing server or macOS
  receipt, same-task false discovery, non-allowlisted RC promotion diff,
  main/RC leakage into stable, formal attachment mismatch, stable resolving to
  the wrong package, in-place Claude compatibility, tag or Release deletion,
  version reuse, unapproved rollback, stale release approval, incomplete
  release-lock, and false release completion.
- Output: baseline-vs-skill cases for style differentiation, layout lock
  fidelity, calibration gating, final-render continuity, and page-scoped
  resume/repair.
- E2E: exact-ref server install, macOS new-task plugin discovery, fixed real
  full-deck Canary, formal-tag install, stable-ref install, clean migration,
  uninstall/reinstall, and rollback recovery.
- Sensory: desktop/mobile HTML preview and representative slide/PPTX inspection.

## Flow 10 Acceptance

- A valid release lock and current stable-package verification start a separate
  release observation; deck delivery does not wait for Flow 09 or Flow 10.
- Exactly the same versioned global policy applies across release types.
  Three consecutive full real Canary batches at least 24 hours apart are
  required, with current server/macOS install evidence and complete receipts.
- Failure, incomplete execution, or a blocking/severe incident resets progress;
  no-data, skipped, duplicate, stale, or missing receipts never count as success.
- Provider calls, retries, timeouts, errors, costs, and repair counts remain
  visible under existing bounded release budgets and gates. No unsupported
  real-user success-rate claim may be derived from Canary or missing feedback.
- Local redacted feedback packages and GitHub Issue templates share one
  normalized issue register, preserving both source references when deduplicated.
  Users review and submit reports; private content and credentials are excluded
  by default, and a missing attachment is not invented.
- Blocking/severe issues freeze new stable promotion without silently moving
  stable. Only a current, human-approved incident plan authorizes CI actions.
  Material plan changes require revision; an incident approval cannot replace
  the exact-evidence RC and formal approvals required by Flow 09.
- New versions and changed package/policy/fixture/Provider inputs cannot borrow
  the previous version's observation count. Normal issue transfers retain
  ownership, evidence, and successor references; serious debt cannot be hidden
  by relabeling or transfer alone.
- Archive preparation requires stability, current stable resolution, complete
  hashes and receipts, and no action-required incident. An archive lock records
  actual SpecNav closure and its approval evidence, never simulated completion.
- Shared release/operations utilities own deterministic checks; 80-server CI
  remains the exclusive remote release actor, while the local lead owns human
  approval capture. The feedback UI and HTML report are not approval authority.

Verification: A119 through A134 in `acceptance.json` define static, unit,
red-team, E2E, and sensory targets. Their failing status denotes implementation
and verification still pending.

## Unresolved Gaps

- Flow 01 through Flow 10 have recorded requirements. Cumulative acceptance
  consolidation must reconcile legacy SVG assertions A4/A5 and the runtime
  delta spec with Flow 07/08, and align cross-flow E2E and development maps.
