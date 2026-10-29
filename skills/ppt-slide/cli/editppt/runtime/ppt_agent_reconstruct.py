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
from ppt_agent_prepare import ASSET_POLICY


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


def manifest_for(folder, request, digest):
    contract = request.get("render_contract") or {}
    require(contract.get("schema_version") == 1 and contract.get("canvas") == {"width": 1280, "height": 720},
            "editable-render-contract-required-reprepare")
    spec = request["structured_content"]
    require(not spec.get("quantitative") and not spec.get("dataset_ids") and not spec.get("asset_ids") and
            contract.get("dataset_ids") == [] and contract.get("asset_ids") == [],
            "editable-data-assets-renderer-required")
    require(request.get("image_backend") == ASSET_POLICY and
            request["source_size_px"] == {"width": 3840, "height": 2160}, "editable-source-contract-mismatch")
    source = local_path(folder, "source.png")
    require(sha256_file(source) == request["source_image_hash"], "editable-source-hash-mismatch")
    assets = request.get("approved_assets", [])
    require(len(assets) == 1 and assets[0]["path"] == "assets/approved-visual.png" and
            assets[0]["role"] == "approved-text-free-visual-layer", "editable-independent-visual-required")
    asset = assets[0]
    visual = local_path(folder, asset["path"])
    require(sha256_file(visual) == asset["sha256"] and asset["sha256"] != request["source_image_hash"],
            "editable-visual-hash-mismatch")
    for image_path in (source, visual):
        with Image.open(image_path) as image:
            image.load()
            require(image.format == "PNG" and image.size == (3840, 2160), "editable-image-size-mismatch")
    font = request.get("font_decision") or {}
    require(font.get("family") and font.get("path") and sha256_file(font["path"]) == font.get("hash"),
            "editable-font-hash-mismatch")
    colors = contract["colors"]
    require(all(re.fullmatch(r"#[a-fA-F0-9]{6}", colors[key]) for key in ("paper", "ink")),
            "editable-invalid-color")
    opacity = contract["plate_opacity"]
    require(type(opacity) in (int, float) and 0 <= opacity <= 1, "editable-invalid-opacity")
    layers = contract["text_layers"]
    require(layers and layers[-1]["id"] == "citations" and len({l["id"] for l in layers}) == len(layers),
            "editable-invalid-content-sequence")
    # Geometry is 3x source pixels. Pango's 72-dpi design size becomes physical
    # points using the content box, not by treating a design pixel as one point.
    point_scale = request["content_box"]["height"] * 72 / 720
    texts = []
    for layer in layers:
        size = layer["font_size"]
        require(type(size) in (int, float) and math.isfinite(size) and size > 0 and
                isinstance(layer["text"], str), "editable-invalid-text-layer")
        texts.append({"id": layer["id"], "text": layer["text"], "box_px": box_pixels(layer["box"]),
                      "font": font["family"], "preview_font": font["path"],
                      "font_size": round(size * point_scale, 2), "fit_text": False,
                      "autofit": "none", "wrap": "square", "color": colors["ink"], "z_index": 300})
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
        require(isinstance(item.get("text"), str) and type(item.get("font_size")) in (int, float) and
                math.isfinite(item["font_size"]) and item["font_size"] >= 16,
                "editable-invalid-structured-text")
        if not item["text"]:
            continue
        structured_texts.append({"id": item["id"], "text": item["text"],
                                 "box_px": box_pixels(item["box"]),
                                 "font": font["family"], "preview_font": font["path"],
                                 "font_size": round(item["font_size"] * point_scale, 2),
                                 "fit_text": False, "autofit": "none", "wrap": "square",
                                 "color": item["color"], "z_index": 320})
    texts.extend(structured_texts)
    speaker = spec.get("speaker", {})
    notes = "\n".join([*speaker.get("points", []), speaker.get("transition", "")]).strip()
    return {
        "schema_version": 1, "adapter": "ppt-agent-native-text-v1", "page_id": request["page_id"],
        "page_request_sha256": digest, "upstream_lock_hashes": request["upstream_lock_hashes"],
        "slide": {**request["slide"], "background": colors["paper"]}, "content_box": request["content_box"],
        "source": {"path": "source.png", "width_px": 3840, "height_px": 2160,
                   "sha256": request["source_image_hash"]},
        "fit_text": False, "text_boxes": texts, "shapes": shapes,
        "structured_objects": structured,
        "images": [{"id": "approved-visual", "path": asset["path"], "box_px": [0, 0, 3840, 2160], "z_index": 100}],
        "asset_provenance": [{"path": asset["path"], "source": asset["path"], "sha256": asset["sha256"],
                              "source_type": "imagegen", "provenance_note": "Flow 06 approved independent background visual layer"}],
        "text_inventory": [{"id": t["id"], "text": t["text"]} for t in texts],
        "visual_inventory": [{"path": asset["path"], "role": asset["role"]}],
        "background_strategy": {"mode": "approved-independent-visual-plus-native-plates"},
        "quality_checks": {}, "speaker_notes": notes,
        "preview_evidence": "pillow-diagnostic-not-pptx-render", "visual_review_required": True,
    }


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
            "independent_visual_objects": 1, "preview_evidence": expected["preview_evidence"],
            "editable_ppt_locked": False}


def reconstruct(run, page_id, agent_id):
    folder, request, digest = context(run, page_id, agent_id)
    with run_writer(folder):
        require(not any(local_path(folder, name).exists() for name in OUTPUTS), "editable-candidate-already-exists")
        manifest = manifest_for(folder, request, digest)
        with tempfile.TemporaryDirectory(prefix=".reconstructing-", dir=folder) as temporary:
            stage = Path(temporary)
            write_json(stage / "manifest.json", manifest)
            write_pptx(manifest, stage / "page.pptx", folder / "manifest.json")
            render_preview(manifest, folder / "manifest.json", stage / "preview.png")
            with Image.open(folder / "assets/approved-visual.png") as image:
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
                manifest_for(folder, request, digest)
                for name in OUTPUTS:
                    require(not local_path(folder, name).exists(), "editable-candidate-already-exists")
                for name in OUTPUTS:
                    (stage / name).rename(folder / name)
    return report
