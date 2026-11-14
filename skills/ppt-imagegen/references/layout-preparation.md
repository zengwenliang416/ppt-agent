# Flow 05 Content And Layout Reference Preparation

This deterministic preparation path renders the fixed-font content/layout
reference for three calibration pages. The reference tells the image model what
the complete page contains and how it is arranged; it does not determine the
final visual font. It cannot issue calibration approval or write layout-lock.json.
Never relabel a reference/placeholder as a generated page. The subsequent model
request follows full-page-generation.md and actually attaches the reference PNG.

## Inputs And Runtime

Require validated research/material/narrative/page-spec locks. The current
upstream path accepts the approved explicit-style constraint hash; generated
style-lock validation is still pending. Renderer tokens are proposed calibration
settings, not independent proof of conformance to the natural-language style.

The caller supplies a system JSON containing font_family, font_sizes
(title/body/source, each 16-64), colors (paper/ink/accent, six-digit hex), margin
(32-80) and gap (8-32). It must reflect the approved style and readable hierarchy.
No pixel coordinates, arbitrary renderer flags or font-autofit setting is accepted.

Runtime dependency: the installed `sharp` package with Pango/librsvg text/SVG
support and an explicitly selected readable font file. `PPT_AGENT_NODE_MODULES`
may point to a trusted installed Node package directory; otherwise local package
resolution is used. Do not download dependencies, copy licensed font binaries,
or bake this workstation's runtime/font paths into the plugin. Font bytes and
renderer/tool versions are hashed, but the font file itself is not copied.

```text
node scripts/layout-preview.mjs prepare WORKSPACE RUN_ID SYSTEM_JSON FONT_FILE
node scripts/layout-preview.mjs validate WORKSPACE RUN_ID FONT_FILE
```

The validate command uses the stored system. Validation needs the current font/runtime to detect drift and
decode the saved PNGs. A checkpoint without that context stops at
validate-layout-preparation rather than claiming the artifacts remain valid.

## Composition And Evidence

Calibration uses three distinct stable page IDs: cover, a median-complexity
remaining page and the highest-scoring non-cover page. The deterministic rubric
records density, quantitative/data/asset references, region count and copy length.
This rubric is a first-version heuristic, not an aesthetic ranking model.

Weighted semantic regions become bounded geometry. stack/evidence-led/visual-led
use a vertical arrangement; split/comparison use horizontal top-level regions.
Nested groups stack vertically. Placeholder/issue/source bands are reserved.

Exact copy and supporting/conflicting source URLs come from locked artifacts.
Pango renders text with an explicit font file, width, fixed font size and 72 DPI.
Height/autofit is never supplied. Measured overflow writes an Issue and a red
region, not a silently shrunk or clipped version. Exact text remains in the recipe
even when the rendered region fails. Font fallback/glyph coverage and style
compliance still need inspection and are explicitly unresolved.

The content SVG embeds rendered glyph PNG layers. It is not editable vector text
or an editable PPT. The recipe retains exact text, geometry, measured sizes,
page-spec/renderer/font hashes and layer lineage. The composite is 1280x720; the
320x180 thumbnail is derived locally without another Provider call. No dimensions
are reported as Provider-native, since no model page has been generated.

Data, chart and asset objects must be explicitly bound and resolved into the
shared scene; unbound or unsupported content adds blocking Issues. A rendered
reference cannot certify the later model page's exact data, text or asset presentation.
Assets included in a transmitted reference also need provider_reference permission.
The placeholder and pending review block page approval even when all reference
text fits. No readiness/approval operation is exposed here.

## Durable Output

Artifacts are stored in imagegen/layout/preparation/<plan_hash>/:

- content-layers/<page_id>.svg
- recipes/<page_id>.json
- composites/<page_id>.png
- thumbnails/<page_id>.png
- review.html and manifest.json

layout-workflow-state.json points to the active plan/manifest hashes. The plan
binds page/spec/upstream hashes, system settings, font bytes, renderer source
and dependency versions. Changed inputs create a different retained preparation;
an unchanged, valid bundle is reused. Corrupted existing artifacts fail rather
than being silently overwritten. Orphan partial files are not authority without
a committed manifest; page rendering failures remain explicit per-page records.

For an authorized calibration model page, use the separate layout-visual CLI
described in provider-execution.md. Its prompt contains complete semantic content
and its multipart request carries the exact reference PNG. Then use
layout-composition.md to normalize and register the model page without local
text overlays; neither step overwrites this reference or approves calibration.

Validation checks upstream locks, lineage, confined paths, hashes and decoded PNG
dimensions. It reports layout_calibration_blocked even for valid preparation
artifacts. Reference generation alone provides no evidence of real model text
accuracy, calibration approval, remaining-page generation or a zero-Issue layout lock.

## Local Checks

`tests/layout.test.mjs` has pure geometry/selection checks and raster integration.
Set PPT_AGENT_TEST_FONT and configure sharp for the raster checks; without a font
they explicitly skip and do not establish pixel evidence. `tests/demo-layout.mjs`
creates retained synthetic examples using those variables. Fixture approvals are
not real user approvals and no test calls a Provider.
