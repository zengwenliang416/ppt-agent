# Component Seam Prototype

## Component Tree

- Codex plugin
  - Plugin manifest and marketplace metadata
  - `ppt` orchestration skill
    - `ppt-research`
      - minimum pre-research Brief inputs
      - conditional research-plan approval boundary
      - isolated complete-research tracks
      - source and Claim ledgers
      - risk-based verification and conflict preservation
      - coverage and bounded-budget gate
      - research review and dual-lock inputs
    - `ppt-content`
      - material-pack semantic curation
      - information-claim modules
      - must-use/recommended/reserve/forbidden priority
      - visual-opportunity candidates
      - material coverage and conditional decisions
      - narrative framework and conditional candidates
      - interactive fishbone data model
      - stable page ids and near-final page specifications
      - semantic layout region trees and wireframes
      - speaker guidance, transitions, timing, density, and visual weight
      - narrative and page-spec decision inputs
      - narrative and page-spec lock inputs
    - `ppt-slide`
      - pinned upstream source and MIT-license provenance
      - PPT Agent lock-to-editppt prepare adapter
      - page worker prompts and page-local ownership
      - authoritative page Manifests
      - native text, shape, table, chart, formula, and notes reconstruction
      - independent positioned bitmap objects with provenance
      - page build, preview, validation, record, reset, and finalize
      - false full-slide editability rejection
      - partial failure, request-Hash resume, and upstream invalidation
      - editable-PPT review and zero-Issue lock inputs
      - Yao Governed Skill IR, eval, trust, package, drift, and review evidence
    - Flow 08 delivery
      - normalized standard-professional delivery request
      - current editable-PPT lock and complete upstream Hash validation
      - byte-for-byte canonical PPTX copy
      - Flow 07 reconstructed-preview local HTML
      - approved speaker-notes export and page mapping
      - optional exact-PPTX-derived PDF with converter lineage
      - optional final-image-lock-selected standard-4K package
      - sibling staging and complete transactional validation
      - atomic output replacement and previous-output rollback
      - immutable attempt records and targeted resume
      - delivery Manifest and technical-readiness gate
      - explicit user acceptance and zero-Issue delivery lock
    - Flow 09 release control plane
      - versioned exact-SHA release request and all-release RC policy
      - complete governed candidate gate aggregation
      - release archive, checksum, SBOM, provenance, and evidence
      - first explicit RC publication approval
      - immutable RC tag, GitHub Prerelease, attachments, and RC ref
      - fixed public real Provider-backed Flow 01-through-08 Canary
      - 80-server exact-ref install receipt
      - macOS new-task install, routing, Canary, and reinstall receipt
      - second explicit formal promotion approval
      - metadata-only RC-to-final promotion validation
      - immutable formal tag, GitHub Release, and attachments
      - exact-tag install and verified release/stable promotion
      - clean Claude 1.x to Codex 2.x installation
      - emergency stable rollback and forward Patch recovery
      - immutable attempts, receipts, and zero-Issue release lock
    - Flow 10 post-release operations and archive
      - exact-release observation and global stability policy
      - three spaced Canary batches and receipt validation
      - local/GitHub feedback normalization and issue register
      - human-approved incident action plan and CI execution receipts
      - maintenance transfer and actual SpecNav closure evidence
    - `ppt-review`
    - `ppt-imagegen`
      - style questioning and low-cost style previews
      - style lock and approved master
      - low-cost Provider visual layers
      - deterministic exact-copy, data, chart, Logo, citation, and asset layers
      - reproducible geometry, crop, mask, stack, and focal-point recipes
      - flattened `1280x720` review composites and derived thumbnails
      - three-page low-quality layout calibration and approval inputs
      - full-deck low-quality layout previews
      - bounded visual annotations and typed Issues
      - deterministic-versus-Provider repair routing
      - initial plus at most two immutable automatic repair versions
      - Flow 04 page-spec amendment bridge
      - Issue-zero page and whole-deck gate
      - partial failure, Provider placeholder, targeted resume, and invalidation
      - reproducible layered layout-lock inputs
      - per-page visual-layer or eligible full-slide render-mode planning
      - controlled final layout refinement and drift detection
      - separate three-page highest-quality calibration and Provider lock
      - native output and deterministic standard-4K provenance
      - deterministic and visual final-image gates
      - automatic first and user-approved second final-image repair
      - immutable final versions, Issues, Suggestions, cost, and timing
      - final Provider placeholder, partial failure, targeted resume, and invalidation
      - zero-Issue whole-deck final-image-lock inputs
      - per-page final request hashes and resume
      - PPT prompt and artifact contracts
      - NewAPI-compatible generation/edit executable
      - image profile, dimension, metadata, and claim validation
      - Yao Governed Skill IR, eval, trust, package, drift, and review evidence
  - Shared resource registry
    - Prompt references
    - Style tokens
    - Preview asset
    - Delivery and validation scripts
    - material inventory, extraction, dataset, review, and freeze scripts
    - narrative package, fishbone, and validation scripts
    - generic `serve-review.mjs` controlled-review transport for Flow 04,
      Flow 05, Flow 06, and Flow 07 with separate operation schemas
    - layout compositor, review, annotation, repair, version, diagnostic,
      resume, and lock-validation scripts
    - final render-mode, calibration, native/4K, review, repair, cost, resume,
      and final-lock validation scripts
    - editable-PPT prepare, Manifest, object, font, record/finalize, review,
      resume, provenance, and lock-validation scripts
    - delivery request, exact-copy, preview, notes, optional export, staging,
      validation, Manifest, rollback, resume, and lock-validation scripts
    - release request, packaging, checksum, SBOM, provenance, gate, approval,
      receipt, Canary, install, promotion, stable, migration, rollback, resume,
      and release-lock validation scripts
  - Provider skills
    - `agent-reach`
    - `gemini-cli`
  - External provider boundary
    - user-configured NewAPI/OpenAI-compatible image endpoint
  - Local review boundary
    - ephemeral `127.0.0.1` controlled-review service
    - separate allowlisted Run-scoped narrative, layout, final-image, and
      editable-PPT operations
    - server-side validation and atomic writes
  - External release boundary
    - 80-server CI as the only remote release actor
    - GitHub immutable RC and formal tags and Releases
    - isolated RC and verified `release/stable` marketplace refs
    - macOS Codex clean-install and new-task verification
    - CI Secret Store with no credential persistence

## Cohesion Check

- One reason to change: each role skill owns one workflow responsibility;
  `ppt-imagegen` owns presentation image generation only.
- State owner: the lead skill owns phase transitions; run files own durable
  state; research and requirements locks own Flow 02 approval; the material
  freeze owns Flow 03 readiness; narrative and page-spec locks own Flow 04
  readiness; the layout-smoke approval, selected immutable preview versions,
  zero-Issue state, and layered layout lock own Flow 05 readiness; style and
  final calibration approval, selected native/standard versions, zero-Issue
  state, and final image lock own Flow 06 readiness; recorded page Manifests,
  reconstructed object inventories, final PPTX validation, zero-Issue state,
  and editable-PPT lock own Flow 07 readiness; image sidecars and request hashes
  own generation provenance; the normalized request, exact copied PPTX,
  reconstructed-preview HTML, approved notes, optional-format lineage,
  staged-package validation, delivery Manifest, zero-Issue state, and explicit
  delivery lock own Flow 08 readiness; the exact release request, complete
  candidate package, both approvals, RC/formal receipts, server/macOS install
  receipts, full real Canary, exact stable resolution, rollback state,
  zero-Issue state, and release lock own Flow 09 readiness; the observation
  policy, three-batch receipts, issue register, incident plan, maintenance
  transfers, and actual closure evidence own Flow 10 readiness.
- Side effects: role skills write only declared run artifacts; delivery owns `output/`.

## Coupling Check

- Allowed imports: role skills may read `_shared`; `ppt-imagegen` may call only
  the configured image endpoint and local filesystem helpers.
- Forbidden imports: Claude runtime protocols, cwd-relative defaults, and hidden cross-run state.
- Public API: skill arguments, run file contracts, registry entries, and script CLI flags.
- Extraction target: package path resolution and deterministic validation
  become shared scripts; research source/Claim normalization, coverage, and
  lock validation remain inside `ppt-research`; material semantics remain in
  `ppt-content` while deterministic file/data operations remain scripts;
  provider mechanics, image locks, hashes, calibration, and repair remain
  inside `ppt-imagegen`; editable-PPT prepare, page Manifest, native object,
  record/finalize, and lock behavior remain inside `ppt-slide`; narrative
  semantics remain in `ppt-content`, while the lead skill owns explicit
  approval and Flow 04/05/06/07 amendment routing; deterministic scripts own
  fishbone, layout and final composition, native/4K provenance, shared
  localhost transport, diagnostics, validation, versioning, cost state, and
  invalidation; the shared delivery runtime owns exact copying, local preview,
  notes, optional exports, staging, validation, Manifest, rollback, and resume,
  while the lead skill alone owns final user acceptance and delivery locking;
  release utilities own deterministic release facts, 80-server CI alone owns
  remote side effects, the lead workflow owns two approvals, and macOS owns
  only installed-plugin and Canary evidence.

## Review Result

The component seam preserves the existing domain separation while replacing
host-specific orchestration. Flow 01 through Flow 10 are represented without
editing production runtime files. Cumulative legacy SVG and runtime delta-spec
reconciliation still blocks development promotion.
