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


def request_fields(page, envelope):
    return {
        "image_backend": ASSET_POLICY, "source_image_hash": page["source_hash"],
        "structured_content": page["page_spec"], "composition_recipe": page["composition_recipe"],
        "upstream_lock_hashes": envelope["upstream_lock_hashes"], "selected_version": page["selected_version"],
        "font_decision": page.get("font"), "render_contract": page.get("render_contract"),
        "approved_assets": ([{"path": "assets/approved-visual.png", "sha256": page["visual"]["hash"],
                             "role": page["visual"]["role"], "source": page["visual"]["source"]}]
                            if page.get("visual") else []),
        "editability_policy": "native-structured-content-independent-complex-visuals",
    }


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
        deck["pages"].append({
            "page_id": page["page_id"], "page_index": index, "page_dir": folder,
            "source_image": folder + "/source.png", "manifest": folder + "/manifest.json",
            "validation": folder + "/validation.json", "page_request": folder + "/page_request.json",
            "status": "pending", "accepted": False, "dispatch": None, "result": None,
        })
        speaker = page["page_spec"].get("speaker", {})
        text = "\n".join([*speaker.get("points", []), speaker.get("transition", "")]).strip()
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
