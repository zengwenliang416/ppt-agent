"""Deterministic Flow 07 candidates, not visual acceptance or final delivery."""
import math
import re
import tempfile
import zipfile
from pathlib import Path

from PIL import Image

from build_pptx_from_manifest import write_pptx, render_preview
from deck_run_state import (
    find_page, load_jobs, load_deck, read_json, write_json, sha256_file, run_writer,
)
from ppt_agent_prepare import ASSET_POLICY, speaker_notes
from ppt_agent_object_plan import PIPELINE, load_plan, import_plan, font_for, font_attributes, fingerprint


OUTPUTS = ("manifest.json", "page.pptx", "preview.png", "validation.json",
           "page_result.json", "split_assets_contact.png")


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def local_path(root, relative):
    root = Path(root).resolve()
    path = root / relative
    require(path.is_relative_to(root) and not Path(relative).is_absolute(), "editable-path-outside-page")
    require(".." not in Path(relative).parts, "editable-path-outside-page")
    require(not any(part.is_symlink() for part in [path, *path.parents] if part != root and part.is_relative_to(root)),
            "editable-symlink-forbidden")
    return path


def context(run, page_id, agent_id=None):
    run = Path(run).resolve()
    deck = load_deck(run)
    require(deck.get("input_type") == "ppt-agent-locked" and deck.get("image_backend") == ASSET_POLICY,
            "editable-prepared-run-required")
    page = find_page(load_jobs(run), page_id)
    folder = local_path(run, page["page_dir"])
    request_path = local_path(run, page["page_request"])
    require(request_path == folder / "page_request.json", "editable-request-location-mismatch")
    digest = sha256_file(request_path)
    require(digest == page.get("page_request_sha256"), "page-request-changed-after-prepare")
    dispatch = page.get("dispatch") or {}
    require(page.get("status") in {"dispatched", "recorded", "accepted"} and
            dispatch.get("page_request_sha256") == digest, "editable-dispatch-required")
    if agent_id is not None:
        require(page["status"] == "dispatched" and dispatch.get("agent_id") == agent_id,
                "editable-active-owner-required")
    request = read_json(request_path)
    require(request["page_id"] == page["page_id"] and
            request["upstream_lock_hashes"] == deck["upstream_lock_hashes"], "editable-request-basis-mismatch")
    return folder, request, digest


def box_pixels(box):
    values = [box[key] for key in ("x", "y", "width", "height")]
    require(all(type(v) in (int, float) and math.isfinite(v) for v in values), "editable-invalid-geometry")
    x, y, w, h = values
    require(x >= 0 and y >= 0 and w > 0 and h > 0 and x + w <= 1280 and y + h <= 720,
            "editable-geometry-outside-canvas")
    return [value * 3 for value in values]


def native_data_objects(folder, scene, assets, font, point_scale):
    result = {"charts": [], "tables": [], "images": [], "formula_texts": [],
              "pdf_text_regions": [], "asset_provenance": []}
    for table in scene.get("tables", []):
        table_font = font_for(table, font)
        rows, widths, heights = table["rows"], table["column_widths"], table["row_heights"]
        require(rows and all(isinstance(row, list) and len(row) == len(widths) for row in rows) and
                len(heights) == len(rows) and all(isinstance(v, str) for row in rows for v in row),
                "editable-native-table-data-invalid")
        require(all(type(v) in (int, float) and math.isfinite(v) and v > 0 for v in [*widths, *heights]) and
                abs(sum(widths) - table["box"]["width"]) < .01 and
                abs(sum(heights) - table["box"]["height"]) < .01, "editable-native-table-geometry-invalid")
        native = {**table, "box_px": box_pixels(table["box"]), **font_attributes(table_font),
                  "preview_font": table_font["path"], "font_size": round(table["font_size"] * point_scale, 2),
                  "column_widths_px": [v * 3 for v in widths], "row_heights_px": [v * 3 for v in heights],
                  "cell_margin_px": table["cell_margin"] * 3, "z_index": 250}
        result["tables"].append(native)
        result["pdf_text_regions"].append({"id": table["id"], "kind": "table", "box_px": native["box_px"],
                                           "texts": [value for row in rows for value in row]})
    for chart in scene.get("charts", []):
        chart_font = font_for(chart, font)
        require(chart["type"] in {"line", "bar"}, "editable-native-chart-type-invalid")
        labels, axis = chart["category_axis"]["labels"], chart["value_axis"]
        require(labels and all(isinstance(label, str) for label in labels) and chart["series"] and
                all(len(series["values"]) == len(labels) and all(v is None or type(v) in (int, float) and math.isfinite(v)
                    for v in series["values"]) for series in chart["series"]), "editable-native-chart-data-invalid")
        require(all(type(axis[key]) in (int, float) and math.isfinite(axis[key]) for key in ("min", "max", "major_unit")) and
                axis["min"] < axis["max"] and axis["major_unit"] > 0, "editable-native-chart-axis-invalid")
        native = {**chart, "box_px": box_pixels(chart["box"]), "plot_box_px": box_pixels(chart["plot_box"]),
                  **font_attributes(chart_font),
                  "font_size": round(chart["font_size"] * point_scale, 2), "z_index": 250}
        result["charts"].append(native)
        result["pdf_text_regions"].append({"id": chart["id"], "kind": "chart", "box_px": native["box_px"],
            "texts": [labels[i] for i in chart["category_axis"]["tick_indices"]] +
                     [format(value, '.12g') for value in axis["tick_values"]]})
    pictures = scene.get("pictures", [])
    require(len(pictures) == len(assets), "editable-independent-picture-count-mismatch")
    for picture, asset in zip(pictures, assets):
        require(asset["asset_id"] == picture["asset_id"] and asset["role"] == "approved-independent-picture" and
                asset["sha256"] == picture["source_hash"], "editable-picture-basis-mismatch")
        photo = local_path(folder, asset["path"])
        require(sha256_file(photo) == picture["source_hash"], "editable-picture-hash-mismatch")
        with Image.open(photo) as image:
            image.load()
            require({"width": image.width, "height": image.height} == picture["source_dimensions"] == asset["source_dimensions"] and
                    Image.MIME.get(image.format) == picture["mime_type"] == asset["mime_type"], "editable-picture-dimensions-mismatch")
        result["images"].append({"id": picture["id"], "path": asset["path"], "box_px": box_pixels(picture["box"]),
                                 "alt": picture.get("caption", picture["asset_id"]), "z_index": 250})
        result["asset_provenance"].append({"path": asset["path"], "source": picture["source_file"],
            "sha256": picture["source_hash"], "source_type": "approved-independent-picture",
            "asset_id": picture["asset_id"], "source_dimensions": picture["source_dimensions"],
            "embedded_dimensions": picture["source_dimensions"], "display_dimensions_4k": {
                "width": round(picture["box"]["width"] * 3), "height": round(picture["box"]["height"] * 3)},
            "upscaled_at_4k": picture["upscaled_at_4k"], "credit": picture["credit"]})
    for formula in scene.get("formulas", []):
        formula_font = font_for(formula, font)
        require(isinstance(formula.get("text"), str) and formula["text"].strip(), "editable-formula-text-required")
        result["formula_texts"].append({"id": formula["id"], "text": formula["text"], "semantic_type": "formula",
            "box_px": box_pixels(formula["box"]), **font_attributes(formula_font),
            "font_size": round(formula["font_size"] * point_scale, 2), "color": formula["color"],
            "fit_text": False, "autofit": "none", "wrap": "square", "z_index": 320})
    return result


def manifest_for(folder, request, digest):
    object_plan = load_plan(folder, request, digest) if request.get("pipeline_contract") == PIPELINE else None
    contract = object_plan["render_contract"] if object_plan else request.get("render_contract") or {}
    require(contract.get("schema_version") == 1 and contract.get("canvas") == {"width": 1280, "height": 720},
            "editable-render-contract-required-reprepare")
    spec = request["structured_content"]
    require(contract.get("dataset_ids") == spec.get("dataset_ids", []) and
            contract.get("asset_ids") == spec.get("asset_ids", []), "editable-data-assets-contract-mismatch")
    require(request.get("image_backend") == ASSET_POLICY and
            request["source_size_px"] == {"width": 3840, "height": 2160}, "editable-source-contract-mismatch")
    source = local_path(folder, "source.png")
    require(sha256_file(source) == request["source_image_hash"], "editable-source-hash-mismatch")
    assets = request.get("approved_assets", [])
    if object_plan:
        require(all(item["role"] == "approved-independent-picture" for item in assets),
                "editable-model-page-cannot-be-background")
        image_paths = (source,)
    else:
        require(len(assets) >= 1 and assets[0]["path"] == "assets/approved-visual.png" and
                assets[0]["role"] == "approved-text-free-visual-layer", "editable-independent-visual-required")
        asset = assets[0]
        visual = local_path(folder, asset["path"])
        require(sha256_file(visual) == asset["sha256"] and asset["sha256"] != request["source_image_hash"],
                "editable-visual-hash-mismatch")
        image_paths = (source, visual)
    for image_path in image_paths:
        with Image.open(image_path) as image:
            image.load()
            require(image.format == "PNG" and image.size == (3840, 2160), "editable-image-size-mismatch")
    font = object_plan["font_decision"] if object_plan else request.get("font_decision") or {}
    require(font.get("family") and font.get("path") and sha256_file(font["path"]) == font.get("hash"),
            "editable-font-hash-mismatch")
    colors = contract["colors"]
    require(all(re.fullmatch(r"#[a-fA-F0-9]{6}", colors[key]) for key in ("paper", "ink")),
            "editable-invalid-color")
    layers = contract["text_layers"]
    source_display = contract.get("source_display", "show")
    layer_ids = [layer["id"] for layer in layers]
    require(source_display in {"show", "hide"} and layers and len(set(layer_ids)) == len(layers),
            "editable-invalid-content-sequence")
    regions = request.get("composition_recipe", {}).get("regions")
    if regions is not None:
        require(isinstance(regions, list) and all(isinstance(region, dict) and
                isinstance(region.get("region_id"), str) and region["region_id"] for region in regions),
                "editable-invalid-content-regions")
        region_ids = [region["region_id"] for region in regions]
        require(len(set(region_ids)) == len(region_ids) and "citations" not in region_ids and
                layer_ids == region_ids + (["citations"] if source_display == "show" else []),
                "editable-invalid-content-sequence")
    else:
        # Historical show contracts did not all record region identities. A new
        # hidden-source contract must bind the exact approved content sequence.
        require(source_display == "show" and layer_ids[-1] == "citations",
                "editable-invalid-content-sequence")
    # Geometry is 3x source pixels. Pango's 72-dpi design size becomes physical
    # points using the content box, not by treating a design pixel as one point.
    point_scale = request["content_box"]["height"] * 72 / 720
    texts = []
    for layer in layers:
        layer_font = font_for(layer, font)
        size = layer["font_size"]
        require(type(size) in (int, float) and math.isfinite(size) and size > 0 and
                isinstance(layer["text"], str), "editable-invalid-text-layer")
        texts.append({"id": layer["id"], "text": layer["text"], "box_px": box_pixels(layer["box"]),
                      **font_attributes(layer_font),
                      "font_size": round(size * point_scale, 2), "fit_text": False,
                      "autofit": "none", "wrap": "square", "color": colors["ink"], "z_index": 300})
    if object_plan:
        # The assistant's measured object plan explicitly chooses native plates
        # (including []). The former local image-overlay recipe is not a source.
        plates = [{"id": item["id"], "type": "rect", "box_px": box_pixels(item["box"]),
                   "fill": item["fill"], "fill_opacity": item["opacity"], "stroke": "none", "z_index": 200}
                  for item in object_plan["native_plates"]]
    else:
        # Historical candidates can still be inspected, but reconstruct refuses
        # their legacy pipeline before reaching this branch.
        opacity = contract["plate_opacity"]
        require(type(opacity) in (int, float) and 0 <= opacity <= 1, "editable-invalid-opacity")
        plates = [{"id": f"plate-{index}", "type": "rect", "box_px": box_pixels(box),
                   "fill": colors["paper"], "fill_opacity": opacity, "stroke": "none", "z_index": 200}
                  for index, box in enumerate(contract["plates"])]
        require(len(plates) == len(layers), "editable-plate-count-mismatch")
    structured = contract.get("structured_objects")
    require(isinstance(structured, list) and len(structured) <= 80, "editable-invalid-structured-objects")
    scene = contract.get("structured_scene")
    require(isinstance(scene, dict) and scene.get("schema_version") == 1 and
            scene.get("canvas") == {"width": 1280, "height": 720} and
            isinstance(scene.get("shapes"), list) and isinstance(scene.get("texts"), list),
            "editable-structured-scene-required")
    shapes = list(plates)
    structured_texts = []
    for item in scene["shapes"]:
        kind = item.get("type")
        if kind == "line":
            points = item.get("points")
            require(isinstance(points, list) and len(points) == 4 and
                    all(type(v) in (int, float) and math.isfinite(v) and v >= 0 for v in points) and
                    points[0] <= 1280 and points[2] <= 1280 and points[1] <= 720 and points[3] <= 720,
                    "editable-invalid-connector-geometry")
            shapes.append({"id": item["id"], "type": "line", "points_px": [v * 3 for v in points],
                           "stroke": item["stroke"], "stroke_width": item["stroke_width"] * point_scale,
                           "end_arrow": item["end_arrow"], "connector_from": item["from"],
                           "connector_to": item["to"], "connector_from_site": item["from_site"],
                           "connector_to_site": item["to_site"], "z_index": 220})
            continue
        require(kind in {"rect", "roundRect"},
                "editable-unsupported-structured-object")
        shapes.append({"id": item["id"], "type": kind, "box_px": box_pixels(item["box"]),
                       "fill": item["fill"], "fill_opacity": item["fill_opacity"], "stroke": item["stroke"],
                       "stroke_width": item["stroke_width"] * point_scale,
                       "source_corner_radius_px": item["radius"] * 3, "z_index": 240})
    for item in scene["texts"]:
        item_font = font_for(item, font)
        require(isinstance(item.get("text"), str) and type(item.get("font_size")) in (int, float) and
                math.isfinite(item["font_size"]) and item["font_size"] >= 16,
                "editable-invalid-structured-text")
        if not item["text"]:
            continue
        structured_texts.append({"id": item["id"], "text": item["text"],
                                 "box_px": box_pixels(item["box"]),
                                 **font_attributes(item_font),
                                 "font_size": round(item["font_size"] * point_scale, 2),
                                 "fit_text": False, "autofit": "none", "wrap": "square",
                                 "color": item["color"], "z_index": 320})
    texts.extend(structured_texts)
    native = native_data_objects(folder, scene, assets if object_plan else assets[1:], font, point_scale)
    bindings = scene.get("data_bindings", [])
    rendered_ids = {item["id"] for key in ("charts", "tables", "pictures") for item in scene.get(key, [])}
    rendered_ids.update(item["id"][:-6] for item in scene["texts"] if item["id"].endswith("-value"))
    require(all(binding["object_id"] in rendered_ids for binding in bindings), "editable-material-binding-without-object")
    evidence_scene = contract.get("evidence_scene", scene)
    require(isinstance(evidence_scene, dict), "editable-evidence-scene-required")
    evidence_bindings = evidence_scene.get("data_bindings", [])
    dataset_ids = {binding["dataset_id"] for binding in evidence_bindings if binding["kind"] == "dataset"}
    require(set(contract["dataset_ids"]).issubset(dataset_ids), "editable-dataset-scene-coverage-required")
    require(set(contract["asset_ids"]) == {item["asset_id"] for item in evidence_scene.get("pictures", [])},
            "editable-picture-scene-coverage-required")
    if spec.get("quantitative"):
        require(native["charts"] or native["tables"] or scene.get("formulas") or
                any(item.get("type") == "metric" for item in structured), "editable-quantitative-object-required")
    texts.extend(native.pop("formula_texts"))
    notes = speaker_notes(spec, contract)
    if object_plan:
        visual_images = [{"id": item["id"], "path": item["path"], "box_px": box_pixels(item["box"]),
                          "z_index": 100} for item in object_plan["independent_visuals"]]
        visual_provenance = [{"path": item["path"], "source": "source.png", "sha256": item["sha256"],
                              "source_type": "imagegen", "source_dimensions": item["dimensions"],
                              "source_hash": item["sha256"], "provenance_note": item["provenance"]["text_free_observation"],
                              "reconstruction_provenance": item["provenance"]} for item in object_plan["independent_visuals"]]
        visual_inventory = [{"path": item["path"], "role": item["role"]} for item in object_plan["independent_visuals"]]
        background_strategy = {"mode": "model-reference-native-reconstruction", "model_page_is_reference_only": True,
                               "source_consistency_contract": object_plan["observations"]}
    else:
        visual_images = [{"id": "approved-visual", "path": asset["path"], "box_px": [0, 0, 3840, 2160], "z_index": 100}]
        visual_provenance = [{"path": asset["path"], "source": asset["path"], "sha256": asset["sha256"],
                              "source_type": "imagegen", "provenance_note": "Flow 06 approved independent background visual layer"}]
        visual_inventory = [{"path": asset["path"], "role": asset["role"]}]
        background_strategy = {"mode": "approved-independent-visual-plus-native-plates"}
    result = {
        "schema_version": 1, "adapter": "ppt-agent-native-structured-v2", "page_id": request["page_id"],
        "page_request_sha256": digest, "upstream_lock_hashes": request["upstream_lock_hashes"],
        "slide": {**request["slide"], "background": colors["paper"]}, "content_box": request["content_box"],
        "source": {"path": "source.png", "width_px": 3840, "height_px": 2160,
                   "sha256": request["source_image_hash"]},
        "fit_text": False, "text_boxes": texts, "shapes": shapes,
        "theme_fonts": {"chinese_family": font["family"], "latin_family": font.get("latin", font)["family"]},
        "structured_objects": structured,
        "charts": native["charts"], "tables": native["tables"], "pdf_text_regions": native["pdf_text_regions"],
        "images": [*visual_images, *native["images"]],
        "asset_provenance": [*visual_provenance, *native["asset_provenance"]],
        "source_evidence": contract.get("source_evidence", []),
        "source_display": source_display,
        "evidence_scene": evidence_scene,
        "text_inventory": [{"id": t["id"], "text": t["text"]} for t in texts],
        "visual_inventory": visual_inventory,
        "background_strategy": background_strategy,
        "quality_checks": {}, "speaker_notes": notes,
        "preview_evidence": "pillow-diagnostic-not-pptx-render", "visual_review_required": True,
    }
    if object_plan:
        result.update({"pipeline_contract": PIPELINE, "reconstruction_plan_sha256": fingerprint(object_plan),
                       "reference_layout_role": "semantic-and-layout-seed-only"})
    return result


def inspect_candidate(run, page_id, pptx=None, manifest_path=None):
    folder, request, digest = context(run, page_id)
    expected = manifest_for(folder, request, digest)
    manifest_path = Path(manifest_path) if manifest_path else local_path(folder, "manifest.json")
    pptx = Path(pptx) if pptx else local_path(folder, "page.pptx")
    require(read_json(manifest_path) == expected, "editable-manifest-does-not-match-approved-request")
    # Compare uncompressed package members, ignoring ZIP timestamps. This covers
    # actual text, object transforms, font, alpha, notes, media and relationships.
    with tempfile.TemporaryDirectory(prefix="ppt-agent-package-check-") as temporary:
        reference = Path(temporary) / "expected.pptx"
        write_pptx(expected, reference, folder / "manifest.json")
        with zipfile.ZipFile(reference) as good, zipfile.ZipFile(pptx) as actual:
            require(actual.testzip() is None and len(actual.namelist()) == len(set(actual.namelist())) and
                    set(actual.namelist()) == set(good.namelist()), "editable-package-members-mismatch")
            require(all(actual.read(name) == good.read(name) for name in good.namelist()),
                    "editable-package-content-mismatch")
    return {"schema_version": 1, "page_id": request["page_id"], "passed": False,
            "structural_passed": True, "status": "visual-review-required",
            "issues": ["native-render-and-visual-review-required"], "page_request_sha256": digest,
            "manifest_sha256": sha256_file(manifest_path), "pptx_sha256": sha256_file(pptx),
            "native_text_objects": len(expected["text_boxes"]), "native_shape_objects": len(expected["shapes"]),
            "native_chart_objects": len(expected["charts"]), "native_table_objects": len(expected["tables"]),
            "independent_visual_objects": len(expected["images"]), "preview_evidence": expected["preview_evidence"],
            "editable_ppt_locked": False}


def reconstruct(run, page_id, agent_id, plan_file=None):
    folder, request, digest = context(run, page_id, agent_id)
    with run_writer(folder):
        require(not any(local_path(folder, name).exists() for name in OUTPUTS), "editable-candidate-already-exists")
        require(request.get("pipeline_contract") == PIPELINE, "editable-legacy-run-read-only-reprepare-required")
        if plan_file:
            import_plan(folder, request, digest, plan_file)
        manifest = manifest_for(folder, request, digest)
        with tempfile.TemporaryDirectory(prefix=".reconstructing-", dir=folder) as temporary:
            stage = Path(temporary)
            write_json(stage / "manifest.json", manifest)
            write_pptx(manifest, stage / "page.pptx", folder / "manifest.json")
            render_preview(manifest, folder / "manifest.json", stage / "preview.png")
            with Image.open(stage / "preview.png") as image:
                image.thumbnail((640, 360))
                image.save(stage / "split_assets_contact.png")
            report = inspect_candidate(run, page_id, stage / "page.pptx", stage / "manifest.json")
            write_json(stage / "validation.json", report)
            write_json(stage / "page_result.json", {
                "page_manifest": "manifest.json", "page_pptx": "page.pptx", "preview": "preview.png",
                "validation": "validation.json", "contact_sheet": "split_assets_contact.png",
                "imagegen_jobs": "imagegen-jobs.json", "page_result": "page_result.json",
                "status": "visual-review-required", "page_request_sha256": digest,
            })
            with run_writer(run):
                require(context(run, page_id, agent_id)[2] == digest, "editable-request-changed-during-build")
                require(manifest_for(folder, request, digest) == manifest, "editable-input-changed-during-build")
                for name in OUTPUTS:
                    require(not local_path(folder, name).exists(), "editable-candidate-already-exists")
                for name in OUTPUTS:
                    (stage / name).rename(folder / name)
    return report
