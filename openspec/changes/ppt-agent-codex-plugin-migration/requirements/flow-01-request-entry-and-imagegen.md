# Flow 01 Decision: Request Intake And PPT Image Generation

## Status

- Decision state: confirmed
- Confirmed by: user
- Confirmed at: 2026-08-28
- Parent change: `ppt-agent-codex-plugin-migration`
- Scope: first plugin workflow only

This record is one confirmed slice of the overall plugin requirements. It does
not approve the complete plugin workflow, development scope, prototype handoff,
or implementation start.

## Request Intake

Phase 1 is request intake, workspace discovery, intent routing, and safe run
initialization rather than an argument-only Init phase.

The workflow:

1. Captures the original request and explicit constraints.
2. Inspects relevant local PPT materials and existing run artifacts.
3. Distinguishes new deck, style exploration, review, revision, resume,
   delivery, and material-preparation intents.
4. Separates explicit user requirements, workspace facts, and model inference.
5. Asks only questions that block the selected next output.
6. Writes `request.json`, `context-inventory.json`, `route.json`, and
   `workflow-state.json`.
7. Detects run collisions and never silently resumes a same-topic run.

## PPT Image Generation Boundary

`ppt-imagegen` is a bundled plugin Skill and does not depend on the separately
installed global `newapi-imagegen` Skill.

It owns exactly two business stages:

1. Style selection when the user has not established a PPT style.
2. Per-page image production after each page's content and layout are approved.

It does not define or own the user's downstream `ppt-slide` processing method.
It is not a general-purpose social image, article cover, background library,
transparent asset, or unrelated reference-editing Skill.

## Quality Profiles

- `style-preview`: low-cost, low-quality 16:9 images for comparing 4-6
  materially different visual directions.
- `layout-preview`: reviewable, non-final 16:9 images for validating every
  page's content placement, composition, density, and deck rhythm.
- `final-render`: the image provider's highest supported native 16:9 quality.

Requested dimensions and decoded dimensions are separate facts. Requested 4K
must not be described as native 4K unless the decoded output is actually
`3840x2160`. Upscaled delivery derivatives remain distinguishable from native
outputs.

## Approval Gates

The image workflow has three mandatory user stops:

1. Style approval after reviewing 4-6 low-cost style directions.
2. Whole-deck layout approval after reviewing low-cost images for every page.
3. Highest-quality calibration approval after reviewing the cover, one
   representative page, and the most complex page.

No later gate is inferred from generated files, previews, or internal status.

## Style Lock

Style approval produces:

- `style-lock.json`
- `style-guide.md`
- a hashed approved style master

The lock records palette, composition, imagery, density, allowed elements,
forbidden elements, and any approved traits borrowed from another candidate.
A style-lock change invalidates every dependent layout preview and final page.

## Layout Lock

After page content and layout specifications are approved, the complete deck is
generated with `layout-preview`. Page-scoped revisions continue until explicit
approval produces `layout-lock.json`.

The layout lock records the style-lock hash and each page's specification,
approved preview, layout identity, referenced assets, and approval state.
Highest-quality rendering consumes the approved preview as a composition
reference and may not freely replace the approved layout.

## Calibration, Final Rendering, And Repair

Before batch final rendering, `ppt-imagegen` generates three representative
highest-quality pages. Flow 06 full rendering is blocked until
`final-calibration-approval.json` records explicit approval.

Final rendering is incremental. Page repair receives concrete issues,
preserved regions, and editable regions rather than restarting from an
unconstrained prompt.

Each run declares `render_mode` as `full-slide` or `visual-layer`; the selected
mode controls prompt and text-accuracy validation.

## Hash And Resume

Per-page request hashes cover the relevant style lock, layout lock, page
content/layout, referenced assets, render profile, and model.

- A style-lock change invalidates the whole deck.
- A page-local content, layout, or asset change invalidates only affected pages.
- Matching approved outputs are skipped during resume.
- Failed, changed, or invalidated pages are regenerated.

## Yao Governed Generation

`skills/ppt-imagegen` must be generated through:

`/Users/wenliang_zeng/.codex/skills/yao-meta-skill/SKILL.md`

The operating mode is Governed. The target is the plugin Skill directory and
the Yao engine remains read-only.

Required evidence includes:

- Skill IR
- trigger positives, negatives, near neighbors, blind holdout, adversarial
  holdout, and route-confusion evaluation
- output evaluation
- owner and `review_cadence: per-release`
- `output contract`
- `rollback boundary`
- `trust report`
- `reports/output_quality_scorecard.md`
- package/install, upgrade, drift, and Review Studio evidence

File-backed eval inputs preserve the literal labels `file-backed fixture` and
`input_files`. Unavailable provider, telemetry, approval, benchmark, or
model-execution evidence is labeled `missing evidence`.

## Deferred To Later Flows

- Requirement research
- Material collection
- Outline and page-content planning
- The user's downstream `ppt-slide` processing method
- Review and repair beyond the image workflow
- Delivery, PPTX/HTML output, installation, and release behavior
