# PPT Image Workflow

| Profile | Purpose | Quality | Input gate |
| --- | --- | --- | --- |
| style-preview | 4-6 distinct style directions | low | research + requirements locks |
| layout-preview | complete text-bearing page from content/layout reference | low | page-spec + style + material locks |
| final-render | complete text-bearing page at highest declared quality | capability-declared highest | layout lock; final calibration before batch |

The caller must supply capability and pricing evidence for the selected Provider.
Model catalog entries are not generation compatibility proof. Unknown fields,
quality, size, price and dimensions must not be guessed. No fixed model name is
hard-coded into the skill. Approved copy, data, asset bindings and citations remain
the semantic authority. Fixed-font content and layout are reference inputs only;
the model generates the complete page, including text. Use `full-page-text-v1`
and `render_mode=full-slide` for both page profiles; see full-page-generation.md.

Highest-quality calibration covers cover, representative content and the most
complex page. Final-image changes preserve native originals and selected versions.
Style changes invalidate all dependent pages; local page changes affect their
own dependencies. Flow 07 consumes the final-image lock and cannot regenerate it.

## Development Boundary

`style-preview.mjs` now provides the question/plan/per-candidate execute/review/
approve/validate path. See style-selection.md for the live research-lock gate,
fixed low-quality comparison sample, immutable style master and downstream token
binding. Mixed-style revisions remain unsupported. Style candidate requests are
separate from the full-page reference-image requests used for approved pages.

The request CLI plans Provider calls offline and never consumes credentials or
executes/approves Provider images. The gated layout-visual CLI can send one
authorized low-quality text-bearing page request with the exact reference PNG
and complete content prompt; see provider-execution.md.
Flow 06 now has a separate `final-render.mjs` executor for one explicitly authorized
highest-quality page at a time. It preserves native output and creates a separately
hashed standard 3840x2160 derivative when needed; only local synthetic transports are
verified so far. The separate layout preparation CLI renders
three deterministic, visibly blocked placeholder composites after upstream lock
validation; see layout-preparation.md. Dimension helpers inspect encoded headers:
they do not decode pixels or establish NATIVE_4K truth. Actual decoded dimensions,
output hashes, independent visual inspection and upscale lineage remain required
before final locking. All such unexecuted checks are missing evidence.

Page normalization preserves model pixels and their lineage without local text
overlays; deterministic glyphs are reference-only. See layout-composition.md. The calibration review CLI records version-bound
observations and issues, and the lead owns explicit approval/reopen; see
layout-calibration.md. Calibration approval still leaves layout_approved=false
and does not grant final rendering or paid permissions. Full-deck preparation and
individually authorized remaining-page expansion now use full-deck-layout.md;
the final zero-Issue deck still requires a separate explicit layout approval.

## Sources

- Approved project Flow 01, Flow 05 and Flow 06 requirements supplied to Yao init.
- Image API Workbench source: reuse separation of request and actual dimensions,
  credential-free metadata, prompt hashes and catalog-versus-execution evidence.
  The global skill is an authoring reference, never a runtime dependency.

## Governed Output

owner: PPT Agent maintainer

review cadence: per-release

output contract: planned requests, phase-specific native/standard image provenance,
and explicit final-calibration/final-image locks; visual review and editable PPT
delivery remain separate gates.

rollback boundary: immutable prior approved versions.

trust report: reports/trust-boundary.md

file-backed fixture: tests use synthetic inputs; input_files must never contain
user private slides or credentials.
