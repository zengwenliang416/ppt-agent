# Capability: Codex Plugin Runtime

## ADDED Requirements

### Requirement: Codex plugin is the only supported runtime package

The repository MUST expose a valid `.codex-plugin/plugin.json` and SHALL use
Codex skills as the only active workflow entrypoints. Claude-specific plugin,
command, and agent entrypoints MUST be removed after their behavior is migrated.

#### Scenario: Codex discovers the plugin

- **WHEN** the repository marketplace is added and `ppt-agent` is installed
- **THEN** Codex validates the plugin manifest and discovers the declared skills
- **AND** a new Codex task can route PPT requests to the lead `ppt` skill

#### Scenario: Obsolete runtime is absent

- **WHEN** the final plugin package is scanned for active runtime contracts
- **THEN** `.claude-plugin/`, `commands/`, `agents/`, and `CLAUDE.md` are absent
- **AND** no Codex skill depends on Claude `Task` or `SendMessage` semantics

### Requirement: Durable workflow gates are preserved and strengthened

The lead `ppt` skill SHALL preserve intake and routing, requirement research,
material curation, narrative and page-spec planning, layout preview, design and
review, and delivery. Requirement, narrative, page-spec, layout, final-image,
and calibration approvals MUST remain explicit durable gates where their
confirmed flows require them.

#### Scenario: New deck reaches delivery through all gates

- **WHEN** a user requests a new deck and approves requirements, narrative,
  page specifications, layout, and calibration
- **THEN** the workflow creates every phase artifact in order
- **AND** delivery runs only after the current editable-PPT lock and its referenced files pass validation

#### Scenario: Resume respects approval and accepted slides

- **WHEN** a user resumes an existing run
- **THEN** the lead skill selects the deepest valid checkpoint
- **AND** it does not skip a missing or stale narrative or page-spec lock or
  regenerate accepted slides

### Requirement: Narrative planning uses a controlled fishbone and dual locks

Flow 04 MUST consume current research, requirements, style, and material locks.
It SHALL generate an interactive fishbone review with stable page identities,
near-final visible copy, allowed evidence and materials, speaker guidance,
semantic wireframes, and whole-deck diagnostics. Narrative approval and
whole-deck page-spec approval MUST remain separate.

#### Scenario: User approves narrative and page specifications

- **WHEN** the user selects or confirms the narrative structure in the
  fishbone
- **THEN** the workflow writes a hash-valid `narrative-lock.json`
- **AND** it generates complete page specifications for whole-deck review
- **WHEN** every page and deck-level diagnostic passes and the user explicitly
  approves the complete deck
- **THEN** the workflow writes a hash-valid `page-spec-lock.json`

#### Scenario: Browser artifacts cannot forge approval

- **WHEN** narrative JSON, page-spec JSON, HTML, DOM state, browser storage,
  screenshots, collaboration messages, or legacy `outline.json` approval exist
  without current locks
- **THEN** Flow 04 remains incomplete
- **AND** Flow 05 layout generation is blocked

#### Scenario: Controlled review remains local and isolated

- **WHEN** the fishbone editor accepts a page or section change
- **THEN** an ephemeral `127.0.0.1` service validates an allowlisted operation
  against a before Hash and the canonical Run directory
- **AND** traversal, symlink escape, external bind, stale operation, and
  browser-only persistence are rejected

### Requirement: Layout preview uses hybrid layers and a zero-Issue lock

Flow 05 MUST consume current upstream and page-spec locks. It SHALL combine a
low-cost Provider visual layer, deterministic exact-content layer, and
versioned composition recipe into a `1280x720` review image. It MUST require a
three-page user calibration before full-deck generation and a separate
zero-Issue whole-deck approval before writing `layout-lock.json`.

#### Scenario: User calibrates and approves the complete layout

- **WHEN** the cover, representative-content page, and most-complex page pass
  validation
- **THEN** the workflow stops for explicit layout-calibration approval
- **AND** remaining pages do not start until
  `layout-smoke-approval.json` is current
- **WHEN** every page has a selected real visual version, all Issues are
  resolved, deck diagnostics pass, and the user approves the complete deck
- **THEN** the workflow writes a reproducible layered `layout-lock.json`

#### Scenario: Layout repair is bounded and auditable

- **WHEN** a page has layout Issues
- **THEN** exact-content and geometry changes route to deterministic rendering
- **AND** background and primary-visual changes route to Provider editing
- **AND** at most two immutable automatic repair rounds are allowed
- **AND** every round preserves unaffected regions and rejects critical metric
  regression

#### Scenario: Page-spec amendments preserve authority

- **WHEN** a layout review proposes spelling, punctuation, line-break,
  typography, or meaning-preserving compression changes
- **THEN** Flow 04 validation refreshes the page-spec lock before the layout
  continues
- **AND** factual, data, material, narrative, order, or budget changes return
  to Flow 04

#### Scenario: Provider fallback cannot forge layout completion

- **WHEN** the image Provider is unavailable
- **THEN** the workflow may render exact content and an explicit visual
  placeholder
- **AND** the placeholder cannot satisfy calibration or enter
  `layout-lock.json`

### Requirement: Highest-quality page images use mixed rendering and a final image lock

Flow 06 MUST consume current upstream and layered layout locks. It SHALL plan
each page as `visual-layer` or eligible `full-slide`, preserve the approved
composition, require a three-page highest-quality calibration, lock Provider
configuration after approval, preserve native output separately from standard
4K derivatives, and require zero-Issue whole-deck approval before writing
`final-image-lock.json`.

#### Scenario: User approves the highest-quality calibration and final deck

- **WHEN** the cover, representative-content page, and most-complex page each
  have a selected version, valid native and standard 4K outputs, and zero
  blocking Issues
- **THEN** the workflow stops for explicit batch approval
- **AND** remaining pages do not start until
  `final-calibration-approval.json` is current
- **WHEN** every page is ready and the user approves the complete final-image
  deck
- **THEN** the workflow writes a hash-valid `final-image-lock.json`

#### Scenario: Final rendering preserves layout and exact content

- **WHEN** a content, data, chart, Logo, quotation, citation, or exact-label
  page is rendered
- **THEN** it uses `visual-layer` mode and deterministic exact-content
  composition
- **AND** a low-text visual page may use `full-slide` only inside the approved
  exact-content policy
- **AND** region structure, major geometry, safe areas, hierarchy, focal
  relationships, and asset placement remain within recorded tolerances

#### Scenario: Provider configuration cannot drift after calibration

- **WHEN** calibration is approved
- **THEN** Provider, model, Profile, relevant parameters, reference policy,
  render-mode-plan Hash, observed dimensions, and deterministic tool versions
  are locked
- **AND** changing the configuration invalidates calibration and requires all
  three pages to be calibrated again

#### Scenario: Native and upscaled 4K claims remain truthful

- **WHEN** a selected native output decodes to exactly `3840x2160`
- **THEN** it may be labeled `NATIVE_4K`
- **WHEN** the native output has another dimension
- **THEN** the workflow preserves it and creates a separate deterministic
  `3840x2160` derivative labeled `UPSCALED_4K`
- **AND** repair uses the native source rather than the upscaled derivative

#### Scenario: Final repair remains bounded and auditable

- **WHEN** the initial final image has blocking Issues
- **THEN** one Issue-directed repair runs automatically
- **AND** a second repair requires explicit user approval after scope, cost,
  and drift risk are shown
- **AND** unresolved Issues after two rounds block page readiness and final
  image locking
- **AND** Provider transport retries are tracked separately

#### Scenario: Final generation resumes without hiding incomplete pages

- **WHEN** one final page fails or the Provider is unavailable
- **THEN** successful pages remain valid and resume processes only missing,
  failed, stale, invalidated, changed, or Hash-mismatched pages
- **AND** any placeholder, failed page, stale page, or blocking Issue prevents
  `final-image-lock.json`

#### Scenario: Cost changes pause the batch

- **WHEN** projected cost exceeds the approved budget, Provider pricing
  changes, repair demand exceeds reserve, or estimates become unreliable
- **THEN** final generation pauses for explicit user action
- **AND** the workflow does not silently switch models for speed or cost

### Requirement: Role responsibilities are represented as bounded Codex skills

Research, content, slide generation, and review MUST each have a dedicated
Codex skill with explicit inputs, outputs, stop conditions, and verification.
The filesystem SHALL remain the durable handoff authority.

#### Scenario: Bounded collaboration completes a phase

- **WHEN** the lead skill delegates an independent phase or slide task
- **THEN** the selected role skill writes only its declared artifacts
- **AND** the lead validates those files before advancing the workflow

### Requirement: Plugin resources resolve independently of caller cwd

Scripts, references, styles, assets, and registry entries MUST resolve relative
to the installed plugin package. No default resource path may depend on the
caller's current working directory.

#### Scenario: Delivery runs from an unrelated directory

- **WHEN** the delivery script is invoked by absolute path while cwd is `/tmp`
- **THEN** it locates the preview template and default style from its plugin root
- **AND** it produces the same validated artifacts as a repository-root invocation

### Requirement: Delivery validates gates and replaces output atomically

Delivery MUST consume the current Flow 07 editable-PPT lock, exact approved
PPTX, reconstructed previews and approved notes. It MUST reject stale upstream
locks, missing reconstruction evidence, hash mismatches and incomplete requested
outputs. It SHALL copy the PPTX byte-for-byte, and replace prior valid output
only after the complete staged package passes validation.

#### Scenario: Invalid input preserves prior output

- **WHEN** a stale editable-PPT lock or missing reconstruction artifact is supplied to delivery
- **THEN** the command exits non-zero without writing a successful delivery manifest
- **AND** an existing valid `output/` directory remains unchanged

#### Scenario: Valid input produces complete deliverables

- **WHEN** a representative approved and reviewed run is delivered with the default format
- **THEN** reconstructed-preview HTML, approved speaker notes, the byte-identical editable PPTX, and delivery manifest are present
- **AND** the manifest records successful validation of every required output

### Requirement: Codex marketplace installation is verifiable

The repository MUST include marketplace metadata with installation and
authentication policy. Installation verification SHALL include a new Codex task
because already-running tasks do not reload plugin skills.

#### Scenario: Fresh task observes installed skills

- **WHEN** the marketplace and plugin are installed or updated
- **THEN** validation is performed in a newly opened Codex task
- **AND** the task can identify the plugin and its PPT workflow skills
