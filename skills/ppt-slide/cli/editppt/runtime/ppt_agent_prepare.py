"""Internal state-machine adapter for validated inputs.

There is intentionally no CLI or fixture bypass. The public Node preparation
gate verifies Flow 06's final composition before invoking this builder.
"""
import re
import tempfile
from pathlib import Path

from PIL import Image

from deck_run_state import read_json, sha256_file, sha256_text, write_json
from prepare_deck_run import WIDE_SLIDE, write_page_jobs


ASSET_POLICY = {"backend_id": "ppt-agent-approved-assets", "network_enabled": False}


def speaker_notes(spec, contract=None):
    # source_display controls slide pixels; the evidence ledger remains complete
    # in native notes for both display modes.
    speaker = spec.get("speaker", {})
    text = "\n".join([*speaker.get("points", []), speaker.get("transition", "")]).strip()
    evidence = (contract or {}).get("source_evidence", [])
    if evidence:
        lines = ["来源与证据映射"]
        for source in evidence:
            lines.append(f'{source.get("label", "")} [{source["source_id"]}] {source.get("title", "")}')
            lines.append("完整来源：" + source.get("location", ""))
            for key, label in (("claim_ids", "论据"), ("dataset_ids", "数据集"), ("asset_ids", "素材")):
                if source.get(key):
                    lines.append(label + "：" + "、".join(source[key]))
        text += ("\n\n" if text else "") + "\n".join(lines)
    return text


def picture_asset(picture):
    suffix = {"image/png": ".png", "image/jpeg": ".jpg"}.get(picture.get("mime_type"))
    if not suffix or not re.fullmatch(r"[a-f0-9]{64}", picture.get("source_hash", "")):
        raise ValueError("editable-invalid-picture-source")
    return {"path": "assets/" + picture["source_hash"] + suffix,
            "sha256": picture["source_hash"], "source": picture["source"],
            "role": "approved-independent-picture", "asset_id": picture["asset_id"],
            "source_dimensions": picture["source_dimensions"], "mime_type": picture["mime_type"]}


def request_fields(page, envelope):
    fields = {
        "image_backend": ASSET_POLICY, "source_image_hash": page["source_hash"],
        "structured_content": page["page_spec"], "composition_recipe": page["composition_recipe"],
        "upstream_lock_hashes": envelope["upstream_lock_hashes"], "selected_version": page["selected_version"],
        "font_decision": page.get("font"), "render_contract": page.get("render_contract"),
        "reference_font_report": page.get("reference_font_report"),
        "approved_assets": ([{"path": "assets/approved-visual.png", "sha256": page["visual"]["hash"],
                             "role": page["visual"]["role"], "source": page["visual"]["source"]}]
                            if page.get("visual") else []) + [picture_asset(picture) for picture in page.get("pictures", [])],
        "editability_policy": "native-structured-content-independent-complex-visuals",
    }
    if page.get("pipeline_contract") == "full-page-text-v1":
        fields.update({"pipeline_contract": "full-page-text-v1", "model_image_role": "visual-reference-only",
                       "reference_layout_role": "semantic-and-layout-seed-only",
                       "reconstruction_plan_required": True})
    return fields


def _build(stage, target, envelope):
    pages = envelope["pages"]
    ids = [page["page_id"] for page in pages]
    if not ids or len(set(ids)) != len(ids) or not all(re.fullmatch(r"[a-z0-9][a-z0-9-]{0,79}", id) for id in ids):
        raise ValueError("invalid-editable-page-set")
    deck = {
        "schema_version": 1, "run_id": envelope["run_id"], "input_type": "ppt-agent-locked",
        "job_dir": str(target), "page_order": ids, "page_count": len(ids),
        "slide": dict(WIDE_SLIDE), "max_concurrent_pages": 6,
        "image_backend": ASSET_POLICY, "page_jobs": "page_jobs.json",
        "run_state": "run_state.json", "notes_manifest": "notes_manifest.json",
        "output": "final/deck.editable.pptx", "validation": "final/validation.json",
        "upstream_lock_hashes": envelope["upstream_lock_hashes"], "pages": [],
    }
    notes = []
    for index, page in enumerate(pages, 1):
        source = Path(page["source"])
        if source.is_symlink() or sha256_file(source) != page["source_hash"]:
            raise ValueError("editable-source-hash-mismatch")
        with Image.open(source) as image:
            image.load()
            if image.format != "PNG" or image.size != (3840, 2160):
                raise ValueError("editable-source-standard-4k-required")
        folder = "pages/" + page["page_id"]
        page_dir = stage / folder
        page_dir.mkdir(parents=True)
        # Copy bytes, not re-encode the selected final source.
        (page_dir / "source.png").write_bytes(source.read_bytes())
        if sha256_file(page_dir / "source.png") != page["source_hash"]:
            raise ValueError("editable-source-changed-during-copy")
        visual = page.get("visual")
        if page.get("pipeline_contract") == "full-page-text-v1" and visual:
            raise ValueError("editable-model-page-cannot-be-background")
        if visual:
            visual_source = Path(visual["source"])
            if visual_source.is_symlink() or sha256_file(visual_source) != visual["hash"]:
                raise ValueError("editable-visual-hash-mismatch")
            assets = page_dir / "assets"
            assets.mkdir()
            saved_visual = assets / "approved-visual.png"
            saved_visual.write_bytes(visual_source.read_bytes())
            if sha256_file(saved_visual) != visual["hash"]:
                raise ValueError("editable-visual-changed-during-copy")
        for picture in page.get("pictures", []):
            asset = picture_asset(picture)
            photo = Path(asset["source"])
            if photo.is_symlink() or sha256_file(photo) != asset["sha256"]:
                raise ValueError("editable-picture-hash-mismatch")
            with Image.open(photo) as image:
                image.load()
                if {"width": image.width, "height": image.height} != asset["source_dimensions"] or \
                        Image.MIME.get(image.format) != asset["mime_type"]:
                    raise ValueError("editable-picture-dimensions-mismatch")
            destination = page_dir / asset["path"]
            destination.parent.mkdir(exist_ok=True)
            destination.write_bytes(photo.read_bytes())
            if sha256_file(destination) != asset["sha256"]:
                raise ValueError("editable-picture-changed-during-copy")
        deck["pages"].append({
            "page_id": page["page_id"], "page_index": index, "page_dir": folder,
            "source_image": folder + "/source.png", "manifest": folder + "/manifest.json",
            "validation": folder + "/validation.json", "page_request": folder + "/page_request.json",
            "status": "pending", "accepted": False, "dispatch": None, "result": None,
        })
        speaker = page["page_spec"].get("speaker", {})
        text = speaker_notes(page["page_spec"], page.get("render_contract"))
        notes.append({"page_index": index, "page_id": page["page_id"],
                      "text": text, "text_sha256": sha256_text(text), "speaker": speaker})
    # Keep the upstream ledger schema and lifecycle rather than a parallel page list.
    write_page_jobs(stage, deck)
    jobs = read_json(stage / "page_jobs.json")
    for page, entry in zip(pages, jobs["pages"]):
        request_path = stage / entry["page_request"]
        request = read_json(request_path)
        def rebase(value):
            if isinstance(value, str) and value.startswith(str(stage) + "/"):
                return str(target) + value[len(str(stage)):]
            if isinstance(value, dict):
                return {key: rebase(child) for key, child in value.items()}
            if isinstance(value, list):
                return [rebase(child) for child in value]
            return value
        request = rebase(request)
        request.update(request_fields(page, envelope))
        write_json(request_path, request)
        entry["page_request_sha256"] = sha256_file(request_path)
    write_json(stage / "page_jobs.json", jobs)
    write_json(stage / "deck_manifest.json", deck)
    write_json(stage / "notes_manifest.json", {"schema_version": 1, "notes": notes})
    write_json(stage / "source-provenance.json", envelope["provenance"])
    write_json(stage / "run_state.json", {
        "schema_version": 1, "status": "inputs_prepared", "history": [],
        "provider_execution": False, "editable_ppt_locked": False,
    })


def build_prepared_run(target, envelope):
    """Internal only. Caller must hold the PPT Agent writer and validate inputs."""
    target = Path(target)
    if target.exists() or target.is_symlink():
        raise ValueError("editable-run-already-exists")
    if not target.parent.is_dir() or target.parent.is_symlink():
        raise ValueError("unsafe-editable-parent")
    target = target.parent.resolve() / target.name
    # Publish the directory once. A failed copy cannot leave a seemingly ready Run.
    with tempfile.TemporaryDirectory(prefix=".editable-preparing-", dir=target.parent) as temporary:
        staged = Path(temporary) / "editable-ppt"
        staged.mkdir()
        _build(staged, target, envelope)
        if target.exists() or target.is_symlink():
            raise ValueError("editable-run-already-exists")
        staged.rename(target)
    return target
