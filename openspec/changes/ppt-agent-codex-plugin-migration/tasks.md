# Tasks: Codex Plugin Migration

## Status

This is a cumulative draft task map for one SpecNav change. Flow 01 request
intake and `ppt-imagegen`, Flow 02 requirements research and evidence locking,
Flow 03 material curation and structured content packaging, and Flow 04
narrative fishbone planning and page-spec locking, and Flow 05 hybrid layout
preview and layout locking, and Flow 06 highest-quality page images and final
image locking, Flow 07 object-level editable PPT reconstruction, Flow 08
atomic final delivery, and Flow 09 CI release and installation locking are
confirmed. Later sections remain provisional until their workflows are
discussed. This file is not an approved development baseline.

## 1. Codex Plugin Receives And Routes PPT Requests

User outcome: 用户通过自然语言提出新建、风格探索、审查、修改、续做或交付
请求时，插件检查当前工作区并进入正确流程，而不是默认立即生成整套 PPT。

- [ ] 1.1 Add `.codex-plugin/plugin.json` and repository marketplace metadata.
- [ ] 1.2 Create the lead `ppt` Codex skill and preserve downstream workflow gates.
- [ ] 1.3 Implement Phase 1 request capture, bounded workspace discovery, intent routing, minimal blocking questions, and route-specific initialization.
- [ ] 1.4 Persist and validate `request.json`, `context-inventory.json`, `route.json`, and `workflow-state.json`.
- [ ] 1.5 Add run collision detection and artifact-derived resume without silently reusing a same-topic run.
- [ ] 1.6 Make plugin and shared resource paths package-relative and independent of caller cwd.

## 2. User Approves An Evidence-Backed PPT Brief

User outcome: 用户先用最少问题确定调研边界，再完成可追溯的完整研究；核心事实有
Claim 级证据，冲突和缺口可见，批准后形成独立研究锁与需求锁。

- [ ] 2.1 Implement minimum pre-research clarification from Flow 01 artifacts and persist field provenance in `brief-draft.json`.
- [ ] 2.2 Define `research-plan.json` with tracks, source policy, freshness, criticality, budgets, coverage, and escalation rules.
- [ ] 2.3 Implement conditional plan approval for broad, conflicting, long-running, paid, authenticated, private, sensitive, or strict-source work.
- [ ] 2.4 Implement isolated complete-research tracks and serial evidence aggregation.
- [ ] 2.5 Normalize sources and stable Claims with dates, freshness, criticality, support, contradictions, confidence, limitations, and downstream usage.
- [ ] 2.6 Implement risk-based verification, source-tier enforcement, conflict preservation, and critical/non-critical gap classification.
- [ ] 2.7 Implement the coverage gate, bounded research budgets, and user escalation when budgets expire before completion.
- [ ] 2.8 Implement the evidence-driven post-research clarification pass.
- [ ] 2.9 Generate `research-report.md` and `research-review.html` for Brief, coverage, Claims, sources, conflicts, gaps, and narrative choices.
- [ ] 2.10 Require one review interaction to write independently hashed and approved `research-lock.json` and `requirements-lock.json`.
- [ ] 2.11 Implement research resume, deduplication, stale-lock detection, and targeted invalidation.

## 3. User Selects A PPT Style Through Fast Visual Comparison

User outcome: 用户没有明确 PPT 风格时，系统通过少量问询和当前材料提出 4-6 个
真正不同的方向，用低成本图片完成选择，并把批准结果固化为可复用的风格锁。

- [ ] 3.1 Generate `skills/ppt-imagegen` through `yao-meta-skill` in Governed mode with a locked external target and read-only Yao engine.
- [ ] 3.2 Define the lean Skill entrypoint, Skill IR, manifest ownership, per-release review cadence, output contract, rollback boundary, and resource boundaries.
- [ ] 3.3 Require valid `research-lock.json` and `requirements-lock.json` before style exploration when style is not explicit.
- [ ] 3.4 Implement focused style questioning and evidence-backed direction planning.
- [ ] 3.5 Implement low-cost `style-preview` generation for 4-6 compositionally distinct 16:9 directions.
- [ ] 3.6 Generate style selection manifests and a local review page with direction names, fit, risks, and recommendation.
- [ ] 3.7 Require explicit approval and write `style-lock.json`, `style-guide.md`, and a hashed approved style master.

## 4. User Receives A Frozen Structured Material Pack

User outcome: 用户的研究证据、数据、案例和本地素材被整理成可追溯的内容模块；
图表数据可复现，素材权限清晰，正常情况自动冻结，关键风险才需要用户决策。

- [ ] 4.1 Add `material-pack` mode to `ppt-content` without adding a new top-level material Skill.
- [ ] 4.2 Implement asset inventory with source Hash, metadata, ownership, rights, sensitivity, availability, and parse state.
- [ ] 4.3 Implement selected-asset snapshots and reject automatic copying of large, sensitive, private, or license-unknown files.
- [ ] 4.4 Implement deterministic document/table extraction, OCR candidates, thumbnails, contact sheets, format normalization, and derivative lineage.
- [ ] 4.5 Implement information-claim modules without chapter order, page ids, or final layouts.
- [ ] 4.6 Preserve the complete inventory and classify materials as must-use, recommended, reserve, or forbidden with reasons.
- [ ] 4.7 Implement reproducible datasets with original values, units, definitions, Claims, sources, formulas, transformations, tools, and hashes.
- [ ] 4.8 Implement use-specific asset permissions for local analysis, provider reference, final embedding, and external publication.
- [ ] 4.9 Run semantic curation and inventory in parallel with style exploration, then join on the current style hash for visual fit and snapshots.
- [ ] 4.10 Implement governed targeted research amendments and Flow 02 reopen conditions.
- [ ] 4.11 Generate material coverage, decisions, review, package, and freeze artifacts with conditional approval.
- [ ] 4.12 Implement material resume, stale-freeze detection, and Claim/budget/style/file/permission targeted invalidation.

## 5. User Approves The Narrative Fishbone And Complete Page Specifications

User outcome: 用户在一个交互式鱼骨图中检查整套叙事路径、每页近终稿内容、
证据、素材、演讲节奏和语义布局；先锁定叙事，再锁定整套页面规格。

- [ ] 5.1 Add `narrative-plan` and `page-spec` modes to `ppt-content` without adding a new top-level narrative Skill.
- [ ] 5.2 Define versioned narrative-candidate, narrative-plan, page-spec, decision, diagnostic, state, narrative-lock, and page-spec-lock contracts.
- [ ] 5.3 Implement framework selection with one recommended candidate by default and conditional two-to-three candidate comparison.
- [ ] 5.4 Implement stable page ids, section and page allocation, near-final visible copy, Claim/dataset/module/asset bindings, speaker guidance, timing, transitions, density, and visual weight.
- [ ] 5.5 Implement semantic layout grammar, region trees, wireframe thumbnails, style constraints, and text-capacity validation without pixel-level freeform layout.
- [ ] 5.6 Generate the responsive light-only fishbone review with spine/branch navigation, zoom, section collapse, filters, candidate comparison, page drawers, and whole-deck diagnostics.
- [ ] 5.7 Implement allowlisted controlled operations for reorder, add/remove/merge/split, copy, material assignment, speaker guidance, layout grammar, and region proportions.
- [ ] 5.8 Implement the localhost-only ephemeral review service with Run-scoped token, canonical-path isolation, traversal/symlink protection, server-side validation, stale-operation rejection, and atomic writes.
- [ ] 5.9 Require explicit narrative approval and write `narrative-lock.json` before complete page specifications can lock.
- [ ] 5.10 Implement quantified budget-overload alternatives and block silent page expansion, must-use removal, timing compression, or font reduction.
- [ ] 5.11 Track page-scoped decisions but require whole-deck order, transition, evidence, data, permission, coverage, budget, density, style, and rhythm validation before `page-spec-lock.json`.
- [ ] 5.12 Generate a static post-approval fishbone snapshot without treating HTML, browser state, JSON existence, or collaboration messages as approval.
- [ ] 5.13 Implement artifact-derived resume, stable page identity, stale-session rejection, and dependency-scoped narrative/page/downstream invalidation.

## 6. User Approves The Complete Low-Quality Deck Layout

User outcome: 每页内容和布局确定后，用户先检查整套低成本布局图，按页修改并
批准页面构图，避免在最高画质阶段才发现内容、密度或节奏错误。

- [ ] 6.1 Define versioned visual-layer, content-layer, composition-recipe, calibration, annotation, Issue, version, amendment, diagnostic, state, manifest, and layered layout-lock contracts.
- [ ] 6.2 Require valid research, requirements, style, material, narrative, and page-spec locks before Flow 05 starts.
- [ ] 6.3 Implement hybrid `layout-preview` generation with a low-cost Provider visual layer, deterministic exact-content layer, and reproducible composition recipe.
- [ ] 6.4 Produce consistent `1280x720` composites, separately record requested/decoded/composite dimensions, derive thumbnails without Provider calls, and support page-scoped enhanced previews.
- [ ] 6.5 Generate cover, representative-content, and most-complex layout previews and require explicit `layout-smoke-approval.json` before the remaining pages start.
- [ ] 6.6 Reuse the localhost review service with gallery, filmstrip, presentation, version-difference, and visual-annotation views.
- [ ] 6.7 Implement bounded-region annotations with structured issues, expected results, preserved regions, and editable regions.
- [ ] 6.8 Route exact-content and geometry repairs deterministically and background/main-visual repairs through the image Provider without changing unaffected layers.
- [ ] 6.9 Allow at most two complete automatic repair rounds per page, preserve immutable versions, reject critical metric regressions, and track Provider transport retries separately.
- [ ] 6.10 Show initial and repaired versions, changed regions, resolved/new Issues, scores, operations, cost, and elapsed time; recommend but never auto-approve.
- [ ] 6.11 Implement meaning-preserving page-spec amendments with Flow 04 revalidation and route substantive content, data, material, order, or narrative changes back to Flow 04.
- [ ] 6.12 Require every blocking Issue to be cleared and prohibit accepted-with-warning layout completion.
- [ ] 6.13 Continue successful pages when another page fails, use bounded retries, and resume only missing, failed, stale, or invalidated pages.
- [ ] 6.14 Generate explicit Provider-unavailable placeholders for content review while blocking calibration and layout approval.
- [ ] 6.15 Track page-scoped decisions but require explicit whole-deck approval and a zero-Issue reproducible layered `layout-lock.json`.
- [ ] 6.16 Implement style-wide, shared-system, page-spec, asset, dataset, permission, layer, recipe, renderer, annotation, calibration, and page-local targeted invalidation.

## 7. User Receives Consistent Highest-Quality Page Images

User outcome: 用户批准风格和布局后，先确认三张最高画质校准稿，再增量生成
整套页面；原生图与标准 4K 图可追溯，局部问题按规则修复，最终整套图片形成锁。

- [ ] 7.1 Define versioned render-mode-plan, final-calibration, native-output, standard-4K, request, Issue, Suggestion, version, cost, state, diagnostic, review, and final-image-lock contracts.
- [ ] 7.2 Require current research, requirements, style, material, narrative, page-spec, layout, selected preview, recipe, asset, dataset, Claim, and permission inputs before Flow 06 starts.
- [ ] 7.3 Implement `build-render-mode-plan.mjs` with `visual-layer` defaults for exact-content pages and controlled `full-slide` eligibility for low-text visual pages.
- [ ] 7.4 Implement highest-quality visual-layer generation plus deterministic exact-content composition and controlled full-slide overlays.
- [ ] 7.5 Compare highest-quality output to the layered layout lock and create blocking layout-drift Issues outside approved tolerances.
- [ ] 7.6 Generate cover, representative-content, and most-complex highest-quality calibration pages and require every page to be ready before explicit batch approval.
- [ ] 7.7 Lock Provider, model, Profile, relevant parameters, render-mode plan, observed dimensions, reference policy, and tool versions after calibration; reject silent model switching.
- [ ] 7.8 Preserve Provider-native output and create a separate deterministic `3840x2160` derivative when required, with truthful `NATIVE_4K` or `UPSCALED_4K` status.
- [ ] 7.9 Implement deterministic and visual final-image gates for exact content, provenance, dimensions, layout drift, artifacts, pseudo-text, crop, and cross-page continuity.
- [ ] 7.10 Implement an automatic first Issue-directed repair and a user-approved second repair, with immutable versions and separately bounded Provider transport retries.
- [ ] 7.11 Preserve every final version's native/standard images, diffs, Issues, Suggestions, diagnostics, operations, cost, time, retries, and Hashes.
- [ ] 7.12 Implement meaning-preserving content amendments through Flow 04 page-spec and Flow 05 layout revalidation and return substantive changes to Flow 04 and Flow 05.
- [ ] 7.13 Implement partial failure, Provider-unavailable placeholders, last-valid-version state, bounded retry, and targeted resume without accepting incomplete pages.
- [ ] 7.14 Reuse the localhost review transport with Flow 06-specific gallery, filmstrip, presentation, native zoom, low/high comparison, version-diff, annotation, selection, and approval operations.
- [ ] 7.15 Implement pre-batch call, cost, repair-reserve, time, and concurrency estimates plus pause-on-overrun behavior and per-page actual accounting.
- [ ] 7.16 Require every blocking Issue to clear and prohibit `accepted-with-warning` for page readiness, calibration, whole-deck approval, and locking.
- [ ] 7.17 Require explicit page-version selection and zero-Issue whole-deck validation before final image approval.
- [ ] 7.18 Write and validate `final-image-lock.json` with all upstream Hashes, render modes, calibration, Provider configuration, page order, requests, selected versions, native and standard-4K provenance, repairs, diagnostics, costs, time, and explicit approval.

## 8. User Receives An Object-Level Editable PowerPoint

User outcome: 用户获得与最终页面视觉一致、结构化内容可原生编辑、复杂视觉可独立
替换的 PowerPoint，而不是整页图片加文字覆盖的伪可编辑文件。

- [ ] 8.1 Generate `skills/ppt-slide` through `yao-meta-skill` Governed mode from the pinned upstream commit while preserving MIT license and source provenance.
- [ ] 8.2 Remove the generic conversion route, independent image backend, Codex OAuth file reads, and `~/.editppt/config.yaml` reads.
- [ ] 8.3 Implement the PPT Agent lock-to-`editppt` prepare adapter without duplicating page-job, Manifest, or handoff state.
- [ ] 8.4 Define structured-content, layout-geometry, visual-reference, OCR-support, and object-provenance authority rules.
- [ ] 8.5 Build authoritative per-page Manifests for native text, shapes, tables, charts, formulas, notes, and independent positioned bitmap objects.
- [ ] 8.6 Preserve `prepare -> run next -> dispatch/local -> record -> finalize`, active leases, reset guards, partial progress, and page-local ownership.
- [ ] 8.7 Require every page to rebuild independently from `manifest.json` and produce page PPTX, preview, inventory, validation, and result artifacts.
- [ ] 8.8 Reject full-slide image backgrounds with editable overlays, flattened structured content, missing bitmap provenance, and custom page-only rebuild code.
- [ ] 8.9 Implement exact copy/data, object, font, geometry, asset, permission, provenance, notes, PPTX integrity, visual fidelity, and deck-continuity validation.
- [ ] 8.10 Implement Issue/Suggestion separation, zero-Issue gates, review, targeted resume, upstream routing, and explicit `editable-ppt-lock.json`.
- [ ] 8.11 Produce Yao trigger/output evals, trust, package/install, upgrade, drift, waiver, output scorecard, and Review Studio evidence.

## 9. User Receives An Atomic Standard Professional Delivery Package

User outcome: 用户收到与可编辑锁完全一致的 PPTX、本地预览、演讲备注和验证摘要；
可选 PDF/4K 有完整血缘，失败不会破坏上一版有效交付。

- [ ] 9.1 Define versioned delivery-request, attempt, validation-summary, optional-format lineage, Manifest, and Lock contracts.
- [ ] 9.2 Replace `deliver-deck.mjs` with an editable-lock-driven runtime and remove SVG input/review/PPTX, legacy outline-note, caller-cwd, and accepted-with-warning behavior.
- [ ] 9.3 Normalize the `standard-professional` profile, mandatory/optional formats, filename, output, collision, overwrite, and source-archive policy.
- [ ] 9.4 Copy the exact Flow 07 PPTX bytes and reject any rebuild, mutation, flattening, SVG embedding, image replacement, or metadata rewrite.
- [ ] 9.5 Build responsive local-only HTML from Flow 07 reconstructed previews with escaped content, complete page order, notes, and no remote dependency.
- [ ] 9.6 Export approved speaker notes with exact page mapping and reject visual inference, legacy outline fallback, rewriting, invented defaults, and private paths.
- [ ] 9.7 Implement request-only PDF export from the exact PPTX with converter lineage and request-only exact standard-4K copy with truthful provenance.
- [ ] 9.8 Stage the complete package in a unique sibling, validate it transactionally, atomically replace output, preserve the previous valid package, and retain immutable attempts.
- [ ] 9.9 Build file inventory, privacy scan, validation summaries, `delivery-manifest.json`, Issue/Suggestion state, technical readiness, and targeted resume.
- [ ] 9.10 Present technically ready outputs and require explicit user acceptance before `delivery-lock.json` and complete-workflow claims.

## 10. Operator Publishes And Locks A Governed Codex Plugin

User outcome: 每个版本都由 80 服务器 CI 从固定提交构建，经两次人工审批、真实完整
Canary 和双环境安装验收后发布，并通过可回滚 stable 通道和发布锁证明结果。

- [ ] 10.1 Add `release-request.json` as the only release trigger with target SemVer, RC, exact SHA, complete gates, fixed Canary, Provider budgets, refs, artifact profile, approvers, and rollback target.
- [ ] 10.2 Start the Codex line at `v2.0.0`, require `vX.Y.Z-rc.N` for every release, validate all version fields, and reject reused requests, tags, or versions.
- [ ] 10.3 Configure the 80-server CI service as the only tag, GitHub Prerelease/Release, attachment, RC/stable-ref, and rollback actor with least-privilege Secret Store credentials and redacted logs.
- [ ] 10.4 Add Yao trigger positives, negatives, near neighbors, blind holdout, adversarial holdout, route-confusion, file-backed output evals, trust, package/install, upgrade, drift, and Review Studio gates.
- [ ] 10.5 Add complete Flow 02 through Flow 09 fixtures plus static, unit, red-team, deterministic E2E, sensory, path, clean-migration, package/install, upgrade, drift, and official Codex validation.
- [ ] 10.6 Build a complete verifiable package containing plugin archive, `SHA256SUMS`, Manifest, SBOM, provenance, validation, installation, Canary, Changelog, migration, limitation, and rollback evidence.
- [ ] 10.7 Build an RC evidence summary and require `rc-publication-approval.json` before CI creates the RC tag, GitHub Prerelease, attachments, RC ref, and publication receipt.
- [ ] 10.8 Create the fixed public non-sensitive standard Deck and run a complete real Provider-backed Flow 01 through Flow 08 Canary for every RC with hard cost, time, concurrency, model, Profile, and quality gates.
- [ ] 10.9 Install the exact RC in a clean 80-server environment and validate archive, checksum, discovery, package-relative execution, headless fixtures, uninstall/reinstall, and targeted upgrade.
- [ ] 10.10 Install the exact RC marketplace ref on macOS, open a new Codex task, verify natural-language routing and bundled Skills, run outside the checkout, execute the full real Canary, and verify uninstall/reinstall.
- [ ] 10.11 Require `formal-release-approval.json` after both install receipts, the complete Canary, zero Issues, unchanged inputs, and a valid metadata-only promotion diff.
- [ ] 10.12 Enforce RC-to-final allowlists for version metadata, generated indexes, and Changelog only; require a new RC for any logic, script, prompt, template, asset, test, schema, dependency, or behavior change.
- [ ] 10.13 Rerun every gate, create the immutable formal tag and GitHub Release, upload all attachments, and verify installation from the formal tag.
- [ ] 10.14 Separate `main`, RC, immutable tags, and `release/stable`; advance stable only after formal-tag install passes and prove stable resolves to the exact formal package.
- [ ] 10.15 Implement clean Claude `1.x` to Codex `2.x` migration with conflict detection, old-entrypoint removal, new-task requirement, historical Run preservation, and no compatibility layer.
- [ ] 10.16 Implement emergency approved stable rollback to last-known-good, post-rollback install verification, immutable bad-release evidence, and forward recovery through a new Patch RC.
- [ ] 10.17 Implement release attempt, resume, drift invalidation, receipt validation, false-completion rejection, and final `release-lock.json`.
- [ ] 10.18 Migrate README, AGENTS, CHANGELOG, llmdoc, installation, release, migration, rollback, and operator documentation to the final Codex contract.

## 11. Operator Observes, Maintains, And Archives A Released Version

User outcome: 发布版本经跨时段真实验证与反馈核查后进入维护；事件按方案审批，
归档保留可验证的发布事实和后续问题归属。

- [ ] 11.1 Define versioned observation, global stability policy, batch receipt, feedback, issue register, incident plan/approval, maintenance, and archive contracts.
- [ ] 11.2 Bind observation to the exact released package and validated release lock; keep release lifecycle separate from user deck Runs.
- [ ] 11.3 Reuse the fixed real standard Deck and dual install environments for three complete batches at least 24 hours apart, preserving budget, call, cost, retry, repair, output, and lock receipts.
- [ ] 11.4 Reject missing, skipped, duplicate, stale, or incomplete evidence; reset the count on failure, serious incidents, or changed observation inputs.
- [ ] 11.5 Implement a locally reviewed redacted feedback package and GitHub Issue template, normalized source-preserving deduplication, unknown-field handling, and one issue register.
- [ ] 11.6 Freeze new promotion on blocking/severe incidents; validate exact-action versioned human incident approvals before 80-server CI pause, rollback, or restoration.
- [ ] 11.7 Preserve Flow 09 request, RC-publication, formal-promotion, installation, Canary, and release-lock gates during Patch recovery; reject blanket future publication approval.
- [ ] 11.8 Reverify affected flows and restart observation for the verified release without borrowing older version success.
- [ ] 11.9 Establish maintained status only after full stability and issue disposition; record normal issue transfers, owners, limitations, support, and migration information.
- [ ] 11.10 Build a local human-readable operations and archive review with a matching machine-readable evidence inventory.
- [ ] 11.11 Validate actual SpecNav closure evidence, approval, stable target, hashes, receipts, and transfers before archive-lock completion; preserve archived facts.
- [ ] 11.12 Verify Flow 10 boundary, redaction, deduplication, sampling, budget, incident, drift, transfer, resume, and false-archive cases against A119 through A134.
- [ ] 11.13 Complete cumulative cross-flow consolidation: reconcile legacy SVG acceptance and delta-spec clauses with Flow 07/08; align state, task, owner, acceptance-freeze, and prototype-promotion maps before development.
