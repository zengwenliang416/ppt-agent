"""Hash-bound object reconstruction from a full model slide.

The reference layout is a semantic seed, not an assertion of the model's font or
geometry. A page worker supplies measured native objects and independent clean
assets. These observations create a candidate, never visual approval.
"""
import copy
import json
import math
import re
from pathlib import Path

from PIL import Image, ImageChops, ImageFont

from deck_run_state import read_json, sha256_file, sha256_text, write_json


PIPELINE = "full-page-text-v1"
VISUAL_KEYS = {"box", "plot_box", "font_size", "font_decision", "color", "colors",
               "fill", "fill_opacity", "stroke", "stroke_width", "radius", "points",
               "from_site", "to_site", "column_widths", "row_heights", "cell_margin"}


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def fingerprint(value):
    return sha256_text(json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")))


def safe_path(root, relative):
    root = Path(root).resolve()
    relative = Path(relative)
    require(not relative.is_absolute() and ".." not in relative.parts, "editable-object-plan-path-outside-root")
    result = root / relative
    require(not any(p.is_symlink() for p in [result, *result.parents] if p != root and p.is_relative_to(root)),
            "editable-object-plan-symlink-forbidden")
    return result


def semantic(value):
    if isinstance(value, dict):
        return {key: semantic(child) for key, child in value.items() if key not in VISUAL_KEYS}
    if isinstance(value, list):
        return [semantic(child) for child in value]
    return value


def validate_font(font):
    require(isinstance(font, dict) and isinstance(font.get("family"), str) and font["family"].strip() and
            isinstance(font.get("path"), str) and Path(font["path"]).is_file() and
            not Path(font["path"]).is_symlink() and sha256_file(font["path"]) == font.get("hash"),
            "editable-font-hash-mismatch")
    actual = ImageFont.truetype(font["path"], size=16).getname()[0]
    require(same_family(actual, font["family"]), "editable-font-family-file-mismatch")
    if "latin" in font:
        require(isinstance(font["latin"], dict) and "latin" not in font["latin"], "editable-invalid-latin-font")
        validate_font(font["latin"])
    return font


def same_family(left, right):
    normalize = lambda name: re.sub(r"[\s_-]", "", name).lower()
    aliases = {"微软雅黑": "microsoftyahei", "黑体": "simhei"}
    return aliases.get(normalize(left), normalize(left)) == aliases.get(normalize(right), normalize(right))


def font_attributes(font):
    return {"font": font["family"], "preview_font": font["path"],
            "latin_font": font.get("latin", font)["family"],
            "latin_preview_font": font.get("latin", font)["path"]}


def validate_typography_font(font, policy):
    if not policy:
        return
    for script, face in (("chinese", font), ("latin", font.get("latin", font))):
        if not same_family(face["family"], policy[script + "_family"]):
            reason = face.get("substitution_reason") or font.get("substitution_reason")
            require(isinstance(reason, str) and reason.strip(), "editable-explicit-font-substitution-required:" + script)


def font_for(item, default):
    return validate_font(item.get("font_decision", default))


def validate_plan(plan, request, digest):
    require(request.get("pipeline_contract") == PIPELINE and plan.get("pipeline_contract") == PIPELINE and
            plan.get("schema_version") == 1, "editable-full-page-object-plan-required")
    require(plan.get("page_request_sha256") == digest and plan.get("source_image_hash") == request["source_image_hash"],
            "editable-object-plan-stale-reference")
    observations = plan.get("observations", {})
    require(all(isinstance(observations.get(key), str) and observations[key].strip() for key in
                ("model_visual_inventory", "geometry_and_typography", "font_substitutions")),
            "editable-object-plan-observations-required")
    reference, contract = request["render_contract"], plan.get("render_contract", {})
    require(contract.get("typography") == reference.get("typography"), "editable-object-plan-semantic-drift:typography")
    source_display = reference.get("source_display", "show")
    require(source_display in {"show", "hide"} and
            contract.get("source_display", "show") == source_display,
            "editable-object-plan-semantic-drift:source_display")
    require(contract.get("schema_version") == 1 and contract.get("canvas") == reference["canvas"],
            "editable-render-contract-required-reprepare")
    require("plates" not in contract and "plate_opacity" not in contract,
            "editable-object-plan-legacy-plates-forbidden")
    plates = plan.get("native_plates")
    require(isinstance(plates, list) and len(plates) <= 80, "editable-explicit-native-plates-required")
    occupied = {item.get("id") for item in contract.get("text_layers", [])}
    for group in ("shapes", "texts", "tables", "charts", "pictures", "formulas"):
        occupied.update(item.get("id") for item in contract.get("structured_scene", {}).get(group, []))
    for plate in plates:
        require(isinstance(plate, dict) and set(plate) == {"id", "box", "fill", "opacity"} and
                isinstance(plate.get("id"), str) and re.fullmatch(r"[a-z0-9][a-z0-9-]{0,79}", plate["id"]) and
                plate["id"] not in occupied, "editable-native-plate-invalid")
        occupied.add(plate["id"])
        box = plate["box"]
        require(isinstance(box, dict) and set(box) == {"x", "y", "width", "height"} and
                all(type(value) in (int, float) and math.isfinite(value) for value in box.values()) and
                box["x"] >= 0 and box["y"] >= 0 and box["width"] > 0 and box["height"] > 0 and
                box["x"] + box["width"] <= 1280 and box["y"] + box["height"] <= 720,
                "editable-native-plate-geometry-invalid")
        require(isinstance(plate["fill"], str) and re.fullmatch(r"#[a-fA-F0-9]{6}", plate["fill"]) and
                type(plate["opacity"]) in (int, float) and math.isfinite(plate["opacity"]) and
                0 <= plate["opacity"] <= 1, "editable-native-plate-style-invalid")
    for key in ("dataset_ids", "asset_ids", "source_evidence", "structured_objects"):
        require(contract.get(key, []) == reference.get(key, []), "editable-object-plan-semantic-drift:" + key)
    require(contract.get("evidence_scene") == reference.get("evidence_scene"),
            "editable-object-plan-semantic-drift:evidence_scene")
    text_signature = lambda rows: [(item.get("id"), item.get("text")) for item in rows]
    require(text_signature(contract.get("text_layers", [])) == text_signature(reference["text_layers"]),
            "editable-object-plan-exact-text-mismatch")
    require(semantic(contract.get("structured_scene")) == semantic(reference["structured_scene"]),
            "editable-object-plan-structured-content-mismatch")
    validate_font(plan.get("font_decision"))
    validate_typography_font(plan["font_decision"], reference.get("typography"))
    for item in [*contract["text_layers"], *contract["structured_scene"].get("texts", []),
                 *contract["structured_scene"].get("tables", []), *contract["structured_scene"].get("charts", []),
                 *contract["structured_scene"].get("formulas", [])]:
        validate_typography_font(font_for(item, plan["font_decision"]), reference.get("typography"))
    visuals = plan.get("independent_visuals")
    require(isinstance(visuals, list) and len(visuals) <= 80 and
            len({item.get("id") for item in visuals}) == len(visuals), "editable-object-plan-assets-invalid")
    for item in visuals:
        require(re.fullmatch(r"[a-z0-9][a-z0-9-]{0,79}", item.get("id", "")) and
                item.get("role") in {"text-free-background", "separated-illustration"} and
                re.fullmatch(r"[a-f0-9]{64}", item.get("sha256", "")) and
                item["sha256"] != request["source_image_hash"], "editable-full-page-raster-forbidden")
        provenance = item.get("provenance", {})
        require(provenance.get("method") in {"local-text-removal", "provider-text-removal", "independent-original-asset"} and
                provenance.get("reference_image_hash") == request["source_image_hash"] and
                all(isinstance(provenance.get(key), str) and provenance[key].strip() for key in
                    ("source_hash", "evidence_ref", "text_free_observation")), "editable-clean-asset-provenance-required")
        require(re.fullmatch(r"[a-f0-9]{64}", provenance["source_hash"]), "editable-clean-asset-source-hash-required")
    return plan


def validate_asset(path, item, source):
    require(path.is_file() and sha256_file(path) == item["sha256"], "editable-visual-hash-mismatch")
    with Image.open(path) as image:
        image.load()
        require(image.format == "PNG" and item.get("dimensions") == {"width": image.width, "height": image.height},
                "editable-clean-asset-dimensions-mismatch")
        # Re-encoding the selected model page does not turn it into a clean asset.
        with Image.open(source) as original:
            original.load()
            require(image.size != original.size or
                    ImageChops.difference(image.convert("RGB"), original.convert("RGB")).getbbox() is not None,
                    "editable-full-page-raster-forbidden")


def load_plan(folder, request, digest):
    file = safe_path(folder, "reconstruction-plan.json")
    require(file.is_file(), "editable-object-reconstruction-plan-required")
    plan = validate_plan(read_json(file), request, digest)
    history = safe_path(folder, "reconstruction-history/" + fingerprint(plan) + ".json")
    require(history.is_file() and read_json(history) == plan, "editable-object-plan-history-changed")
    for item in plan["independent_visuals"]:
        require(item["path"] == "assets/reconstruction/" + item["sha256"] + ".png",
                "editable-clean-asset-noncanonical-path")
        validate_asset(safe_path(folder, item["path"]), item, safe_path(folder, "source.png"))
    return plan


def import_plan(folder, request, digest, input_file):
    """Called inside the page writer; import immutable, page-local candidate data."""
    input_file = Path(input_file)
    require(input_file.is_file() and not input_file.is_symlink(), "editable-object-plan-file-required")
    plan = copy.deepcopy(validate_plan(read_json(input_file), request, digest))
    inputs = []
    for item in plan["independent_visuals"]:
        source = safe_path(input_file.parent, item["path"])
        validate_asset(source, item, safe_path(folder, "source.png"))
        item["path"] = "assets/reconstruction/" + item["sha256"] + ".png"
        inputs.append((source, safe_path(folder, item["path"]), item))
    target = safe_path(folder, "reconstruction-plan.json")
    if target.exists():
        previous = load_plan(folder, request, digest)
        if previous == plan:
            return plan
        # Called before any candidate is published. A corrected object plan may
        # supersede a failed build, while the prior plan and assets stay intact.
        require(not any(safe_path(folder, name).exists() for name in
                        ("manifest.json", "page.pptx", "render-selection.json", "visual-approval.json")),
                "editable-object-plan-candidate-already-exists")
    for source, dest, item in inputs:
        dest.parent.mkdir(parents=True, exist_ok=True)
        if dest.exists():
            require(sha256_file(dest) == item["sha256"], "editable-clean-asset-already-exists")
        else:
            with dest.open("xb") as stream:
                stream.write(source.read_bytes())
        validate_asset(dest, item, safe_path(folder, "source.png"))
    history = safe_path(folder, "reconstruction-history/" + fingerprint(plan) + ".json")
    if history.exists():
        require(read_json(history) == plan, "editable-object-plan-history-changed")
    else:
        write_json(history, plan)
    write_json(target, plan)
    return load_plan(folder, request, digest)
