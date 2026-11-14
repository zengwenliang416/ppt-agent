# Manifest Schema

This document describes the responsibilities, owners, and current field contracts for `editppt` run/page JSON files. All key state is advanced by `editppt` commands; page reconstructors write only page-local files.

## Contents

- `deck_manifest.json`
- `page_jobs.json`
- `page_request.json`
- `page_result.json`
- `pages/page_NNN/validation.json`
- `pages/page_NNN/manifest.json`
- `pages/page_NNN/imagegen-jobs.json`
- `notes_manifest.json`

## `deck_manifest.json`

Owner: the internal preparation builder; deck operations read it without replacing
the preparation basis. Preparation requires Flow 06 full-page-text-v1 model-page validation;
see ppt-agent-adapter.md. Current immutable final output paths come from
editable-ppt-lock.json, not the compatibility deck.output default.

Required fields include run_id, input_type="ppt-agent-locked", page_order,
page_count, slide, max_concurrent_pages, pages, page_jobs, run_state,
notes_manifest, output and upstream_lock_hashes. Each page preserves page_id and
page_index, plus Run-relative page_dir/source_image/manifest/validation paths.

The compatibility image_backend field is fixed:
`{"backend_id":"ppt-agent-approved-assets","network_enabled":false}`.
It names an asset-reuse policy, not an image generation service.

## `page_jobs.json`

Owner: created by `editppt prepare`, updated by `editppt run` commands.

Purpose:

- Source of truth for page state.
- Dispatch records.
- Result records.

Structure:

```json
{
  "schema_version": 1,
  "run_id": "job-id",
  "max_concurrent_pages": 6,
  "pages": [
    {
      "page_id": "page_001",
      "status": "pending",
      "page_dir": "pages/page_001",
      "page_request": "pages/page_001/page_request.json",
      "source": "pages/page_001/source.png",
      "dispatch": null,
      "result": null
    }
  ]
}
```

`dispatch` is written by `editppt run dispatch`. It includes `execution_mode`: `"worker"` for normal page-worker dispatch and `"local"` for the parent agent's single-page local claim; older dispatch records without this field are treated as `"worker"`. A page with status `dispatched` is an active execution lease until explicit completion, failure, cancellation, or lost-worker verification; elapsed time alone does not make it lost. `result` is written by `editppt run record`. `accepted` is written by `editppt run finalize`.

## `page_request.json`

Owner: `editppt prepare`.

Purpose: task boundary for the page worker.

Includes:

- page id
- page directory
- source image
- slide size
- content box
- max concurrent pages
- allowed write scope
- required outputs
- user constraints
- image backend contract
- pipeline_contract: full-page-text-v1; model_image_role: visual-reference-only
- render_contract: approved semantic content and fixed-font layout seed, not model typography
- render_contract.structured_scene: the same resolved chart, table, picture,
  formula, shape and text reference geometry sent to the model, including data bindings
- render_contract.source_evidence: full source IDs, titles, locations and
  claim/dataset/asset mappings behind the visible compact citations
- approved_assets: separately hashed original local pictures only; the full model
  page is never imported as a background. Object-plan independent assets are
  imported separately with hashes, dimensions and removal/separation provenance.
- reconstruction_plan_required: true; see object-reconstruction.md. The assistant
  creates this plan after inspecting the model page; the user reviews visuals in
  the persistent workbench rather than editing technical JSON.

The reference render_contract contains no legacy `plates` or `plate_opacity`.
An object plan must explicitly provide `native_plates`: an empty array means no
native reading plates; other entries carry their own id/box/fill/opacity. The
builder never derives plates from reference text boxes or removed image overlays.

Must not include:

- page type prediction
- `imagegen_required` prediction
- object-level decisions

page_request.json retains the fixed approved-assets-only policy from the deck.

`slide` and `content_box` are computed automatically by `editppt prepare`. Inputs close to 16:9 use the standard widescreen canvas; other inputs use a custom canvas converted from the source image pixel dimensions. The agent must copy these two fields into the page `manifest.json` and must not compress, stretch, or recalculate the canvas.

## `page_result.json`

Owner: created by the page reconstructor, validated by `editppt run record`.

Includes:

- manifest path
- imagegen jobs path
- page pptx path
- preview path
- contact sheet path
- validation path
- page-local output hashes, which may be supplemented by `editppt run record`

Minimal required shape (paths are relative to the page directory):

```json
{
  "page_manifest": "manifest.json",
  "imagegen_jobs": "imagegen-jobs.json",
  "page_pptx": "page.pptx",
  "preview": "preview.png",
  "contact_sheet": "split_assets_contact.png",
  "validation": "validation.json",
  "page_result": "page_result.json"
}
```

The `manifest` artifact is the authoritative page source for final assembly. `editppt run finalize` rebuilds the final deck from recorded page manifests in page order. The `page_pptx` artifact remains a page-level deliverability artifact and is validated by `editppt run record`, but it is not the final assembly input.

## `pages/page_NNN/validation.json`

Owner: created by the page reconstructor, read by `editppt run record`.

Purpose: page-level deliverability conclusion.

Must contain at top level:

```json
{
  "passed": true
}
```

`passed` must be a boolean. `editppt run record` only reads top-level `passed` to decide whether the page can enter final assembly. `status: "pass"`, `runtime_validation.passed`, or other nested fields may remain as supplemental information, but they cannot replace top-level `passed`.

## `pages/page_NNN/manifest.json`

Owner: page reconstructor.

Purpose: source of truth for page-level PPTX construction.

The manifest is not a summary of a separately authored `page.pptx`. It is the build contract for both page-level validation and final deck assembly. A page may not pass validation if the page PPTX can only be reproduced by custom page-local code while the manifest lacks object positions.

Must contain:

- `slide`
- `content_box`
- `source`
- `text_inventory`
- `visual_inventory`
- `background_strategy`
- `quality_checks`
- `text_boxes`
- `shapes`
- `images`
- `charts` and `tables` (empty arrays for pages without those native objects)
- `pdf_text_regions` for native chart labels and table cell contents
- `asset_provenance`
- page strategy

`slide`, `content_box`, and `source.width_px/source.height_px` must come from `page_request.json`. All `box_px`, `points_px`, and `polygon_px` values use `source.png` pixel coordinates; the runtime maps these coordinates into `content_box` instead of stretching them to the whole slide. Coordinate layouts:

- `box_px: [x, y, width, height]`
- `points_px: [x1, y1, x2, y2]`

Positioned build object requirements:

- Every `text_boxes[]` item must have `box_px`. Text in `text_inventory` does not create a positioned text box.
- Every `images[]` item must have `box_px`.
- Every non-line `shapes[]` item must have `box_px`.
- Every line shape must have `points_px`.
- Every native `charts[]` item has `box_px`, `plot_box_px`, `type` (`line` or
  `bar`), full category labels, an explicit value axis, series values and source
  bindings. Nulls remain missing points; numeric zero remains zero. Chart parts
  include deterministic embedded XLSX data for editing in Office.
- Every native `tables[]` item has `box_px`, `column_widths_px`,
  `row_heights_px`, `cell_margin_px` and all row strings, including units. These
  become an `a:tbl` in a `p:graphicFrame`, not individual rectangle/text shapes.
- A simple formula is an editable native text object with
  `semantic_type:"formula"`; this does not claim OMML equation support.
- Picture provenance includes source hash/dimensions, unchanged embedded
  dimensions, displayed 4K dimensions and whether display enlarges the source.
  A 4K slide raster does not make a lower resolution photograph native 4K.

`speaker_notes` combines approved Chinese speaker notes with the complete
`source_evidence` map. Preparation, reconstruction, deck assembly and delivery
must use the same text; a compact citation must never discard the full URL.

`text_inventory` and `visual_inventory` are only inventories; they do not substitute for positioned `text_boxes`, `images`, and `shapes`. The manifest must be sufficient to rebuild the page without reading any custom page script.

Missing coordinates are page-contract violations. The runtime must reject them during `editppt run record` and deck validation because otherwise missing values fall back to default positions such as the top-left corner.

Text-size fitting:

- The inherited low-level builder may shrink text by default. PPT Agent's adapter
  always sets `fit_text:false` and `autofit:"none"` at the native-object boundary.
  Never shrink approved text to hide an overflow; native-render overflow blocks review.
- Source boxes use 3x design pixels. The physical font size in points is design
  font_size * content_box.height * 72 / 720, rounded to hundredths of a point.
- `text_boxes[].box_px` should describe the source text bounds plus modest padding. Do not use an entire card, chart, table cell group, or unrelated container as the text box, because the fitter can only infer size from the box it receives.
- Optional tuning fields are `min_font_size`, `max_font_size`, `text_fit_safety`, and `line_height`.

Text alignment:

- `text_boxes[].align` accepts `left`, `center`, or `right` (default `left`). The equivalent DrawingML tokens `l`, `ctr`, and `r` are also accepted.
- `text_boxes[].valign` accepts `top`, `middle`, or `bottom` (default `top`); `center` is an alias for `middle`. The equivalent DrawingML tokens `t`, `ctr`, and `b` are also accepted.
- The deterministic builder translates these manifest values to valid DrawingML enum tokens. Unsupported values are page-contract violations instead of silently falling back to an application default.

`text_inventory` may be a list of strings or a list of structured objects. In structured objects, the fields used for exact text validation are `text`, `required_text`, `items`, or `texts`; fields such as `id`, `decision`, `description`, and `note` are only records and are not used for exact text matching. Example:

```json
[
  {"id": "title", "text": "Market Overview", "decision": "native-text"},
  {"id": "metrics", "required_text": ["Annual recurring revenue", "42.8M"]}
]
```

`quality_checks` must include at least:

```json
{
  "font_size_calibrated": true,
  "visual_inventory_matched": true,
  "background_strategy_checked": true,
  "shape_corner_geometry_checked": true
}
```

Those are inherited final-acceptance assertions, not values for an automatic builder
to invent. The current PPT Agent candidate has an empty quality_checks object and
visual_review_required:true. Its structural_passed report does not set passed:true.
For prepared pages, the validator rebuilds from page_request.json and compares
the actual package, then checks the selected real render and explicit visual
approval. A validated page snapshot may pass without rewriting these historical
builder assertions. Full-deck acceptance is a separate live-upstream gate described
in deck-lock.md, not implied by page snapshot approval.

`background_strategy` must explain at least:

- `mode`: `native-or-script`, `source-preserving-local-cleanup`, `imagegen-full-clean-base`, or similar.
- `source_consistency_contract`: which composition, perspective, object positions, colors, lighting, and key details are preserved.
- `removed_foreground`: which foreground objects were removed from the background and rebuilt later.
- `comparison_note`: the background consistency conclusion after comparing the preview against the source.

`asset_provenance` requirements — every path referenced in `images[]` must have a matching entry:

- `path`: the image path as referenced in `images[]`.
- `source`: the file the asset was produced from (for separated assets and clean bases this is typically `source.png` or the recorded asset sheet; for formulas the `.tex` file). The referenced file must exist.
- `source_type`: exactly one of `asset-sheet-separated`, `imagegen`, `latex-rendered-formula`, `user-provided`, `user-approved-rasterization`. No other value passes validation.
- `provenance_note`: a non-empty explanation of how the asset was produced.

Validation keyword-scans the free text of `visual_inventory` and `asset_provenance` entries:

- An item whose description names a foreground object (icon, photo, logo, screenshot, badge, 图标, 照片, ...) must state its separation method in its text — include a term like "asset-sheet separated" / "image edit" / "分离" — unless the text marks it as background, formula, or native structure. Matching is substring-level, so words like "benchmark" or "trademark" also trigger the foreground check ("mark"); give native structural items an explicit "native structural" / "结构" marker in their description to exempt them.
- Terms naming forbidden fallbacks — "crop", "approximation", "fallback", "emoji", "裁剪", "近似", "降级", and similar — fail validation wherever they appear in these texts, even inside negations such as "no crop". Describe what was done ("asset-sheet separated from source"), not what was avoided.

`roundRect` shapes must record `source_corner_radius_px`; they may also record `corner_reason`. If the source is a straight-corner rectangle, use `rect`.

Recommended record:

```json
{
  "type": "roundRect",
  "box_px": [64, 169, 472, 187],
  "source_corner_radius_px": 12,
  "corner_category": "small-radius",
  "corner_reason": "source card corners are lightly rounded"
}
```

Allowed `corner_category` values: `straight`, `small-radius`, `large-radius`, `pill`. `straight` should not use `roundRect`.

`latex-rendered-formula` formula assets must record:

```json
{
  "images": [
    {
      "id": "formula_c2_1",
      "path": "assets/formula_c2_1.svg",
      "box_px": [105, 392, 390, 90],
      "alt": "LaTeX rendered formula formula_c2_1",
      "z_index": 220
    }
  ],
  "asset_provenance": [
    {
      "path": "assets/formula_c2_1.svg",
      "source": "assets/formula_c2_1.tex",
      "source_type": "latex-rendered-formula",
      "provenance_note": "Rendered from LaTeX by editppt formula render-latex; visual fidelity is prioritized over formula editability."
    }
  ],
  "formula_inventory": [
    {
      "id": "formula_c2_1",
      "decision": "latex-rendered-image",
      "editable": false,
      "image": "assets/formula_c2_1.svg",
      "tex_source": "assets/formula_c2_1.tex"
    }
  ]
}
```

The retained upstream formula rasterizer does not prove native equation editability. Required native equations remain blocked until a supported object renderer is available.

## `pages/page_NNN/imagegen-jobs.json`

Retained for compatibility with page validation. The builder initializes an empty
jobs array. It does not authorize remote generation or an alternate image backend.
The adapter preserves the full model page as a reference and imports no model
background implicitly. The object plan supplies hash-bound independent clean
assets; unsupported or missing asset records block reconstruction instead of
invoking a second generation backend. All-native pages can contain no raster images.

## `notes_manifest.json`

Owner: created by `editppt prepare`, read by `editppt run finalize`.

Purpose:

- Original PPT/PPTX speaker notes.
- Notes hashes.
- Page mapping.

Approved structured speaker points are available in the request. The adapter copies
them into native page notes without rewriting. Deck assembly preserves the same
ordered notes_manifest text; neither file grants visual acceptance.
