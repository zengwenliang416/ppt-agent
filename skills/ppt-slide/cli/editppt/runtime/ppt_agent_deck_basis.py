"""Compare prepared pages with a freshly Node-validated upstream envelope."""
from pathlib import Path

from deck_run_state import read_json, sha256_file, sha256_text
from ppt_agent_reconstruct import require, local_path
from ppt_agent_prepare import ASSET_POLICY, request_fields, speaker_notes
from prepare_deck_run import WIDE_SLIDE, page_request
from ppt_agent_visual_review import validate_page
from office_render import fingerprint, renderer_config
from record_page_result import REQUIRED_OUTPUTS


HERE = Path(__file__).resolve().parent
SKILL = HERE.parents[2]


def deck_basis(run, envelope):
    run = Path(run).resolve()
    deck = read_json(local_path(run, "deck_manifest.json"))
    jobs = read_json(local_path(run, "page_jobs.json"))
    pages = envelope["pages"]
    ids = [page["page_id"] for page in pages]
    require(ids and len(set(ids)) == len(ids), "editable-deck-invalid-page-set")
    require(deck.get("run_id") == jobs.get("run_id") == envelope["run_id"] and
            deck.get("job_dir") == str(run) and
            deck.get("input_type") == "ppt-agent-locked" and deck.get("image_backend") == ASSET_POLICY and
            deck.get("slide") == WIDE_SLIDE and deck.get("upstream_lock_hashes") == envelope["upstream_lock_hashes"] and
            deck.get("page_order") == ids and deck.get("page_count") == len(ids) and
            [p["page_id"] for p in deck["pages"]] == [p["page_id"] for p in jobs["pages"]] == ids,
            "editable-deck-upstream-or-order-changed")
    require(read_json(local_path(run, "source-provenance.json")) == envelope["provenance"] and
            envelope["provenance"].get("fixture") is not True, "editable-deck-provenance-mismatch")
    summaries, entries, notes = [], [], []
    required_keys = set(REQUIRED_OUTPUTS) | {"render_pdf", "render_receipt", "review", "render_selection",
                                           "visual_approval", "visual_approval_history"}
    for index, (upstream, definition, job) in enumerate(zip(pages, deck["pages"], jobs["pages"]), 1):
        id = upstream["page_id"]
        folder = local_path(run, "pages/" + id)
        require(definition["page_index"] == job["page_index"] == index and
                definition["page_dir"] == job["page_dir"] == "pages/" + id and
                definition["source_image"] == "pages/" + id + "/source.png" and
                definition["manifest"] == "pages/" + id + "/manifest.json" and
                definition["validation"] == "pages/" + id + "/validation.json" and
                definition["page_request"] == job["page_request"] == "pages/" + id + "/page_request.json",
                "editable-deck-page-location-changed")
        expected = {**page_request(run, deck, definition), **request_fields(upstream, envelope)}
        require(read_json(local_path(folder, "page_request.json")) == expected, "editable-prepared-page-does-not-match-live-upstream")
        report = validate_page(run, id)
        require(report["passed"] is True and not report["issues"], "editable-deck-page-not-approved")
        require(job["status"] in {"recorded", "accepted"}, "editable-deck-page-not-recorded")
        result = job.get("result") or {}
        outputs = result.get("outputs", {})
        require(result.get("validation_passed") is True and set(outputs) == set(result.get("hashes", {})) == required_keys,
                "editable-deck-record-incomplete")
        local_result = read_json(local_path(folder, "page_result.json"))
        render_base = "renders/" + report["render_id"]
        canonical = {**REQUIRED_OUTPUTS, "preview": render_base + "/render.png",
                     "render_pdf": render_base + "/page.pdf", "render_receipt": render_base + "/receipt.json",
                     "review": render_base + "/review.html", "render_selection": "render-selection.json",
                     "visual_approval": "visual-approval.json",
                     "visual_approval_history": "approvals/" + report["approval_sha256"] + ".json"}
        require(all(local_result.get(key) == value for key, value in canonical.items()), "editable-deck-noncanonical-record")
        for key, file in outputs.items():
            require(file == "pages/" + id + "/" + local_result.get(key, ""), "editable-deck-record-path-changed")
            require(sha256_file(local_path(run, file)) == result["hashes"][key], "editable-deck-recorded-artifact-changed")
        require(read_json(local_path(folder, "validation.json")) == report, "editable-deck-validation-stale")
        manifest = read_json(local_path(folder, "manifest.json"))
        speaker = upstream["page_spec"].get("speaker", {})
        text = speaker_notes(upstream["page_spec"], upstream.get("render_contract"))
        require(manifest["speaker_notes"] == text, "editable-deck-native-notes-mismatch")
        notes.append({"page_index": index, "page_id": id, "text": text, "text_sha256": sha256_text(text), "speaker": speaker})
        entries.append({"manifest": manifest, "manifest_path": folder / "manifest.json"})
        summaries.append({"page_id": id, "page_index": index, "request_sha256": job["page_request_sha256"],
                          "outputs": outputs, "hashes": result["hashes"], "approval_sha256": report["approval_sha256"],
                          "native_text_objects": report["native_text_objects"], "native_shape_objects": report["native_shape_objects"],
                          "independent_visual_objects": report["independent_visual_objects"],
                          "font": expected["font_decision"], "assets": expected["approved_assets"],
                          "source_hash": upstream["source_hash"], "notes_hash": sha256_text(text)})
    require(read_json(local_path(run, "notes_manifest.json")) == {"schema_version": 1, "notes": notes},
            "editable-deck-notes-changed")
    code = {p.name: sha256_file(p) for p in sorted(HERE.glob("*.py"))}
    code.update({"scripts/" + p.name: sha256_file(p) for p in sorted((SKILL / "scripts").glob("*")) if p.is_file()})
    metadata = {"source": envelope["provenance"], "skill": read_json(SKILL / "manifest.json"),
                "plugin": read_json(SKILL.parents[1] / ".codex-plugin/plugin.json"),
                "cli_metadata_sha256": sha256_file(SKILL / "cli/pyproject.toml")}
    basis = {"schema_version": 1, "run_id": envelope["run_id"], "upstream_lock_hashes": envelope["upstream_lock_hashes"],
             "envelope_hash": fingerprint(envelope), "page_order": ids, "pages": summaries,
             "notes_manifest_hash": fingerprint(notes), "renderer": renderer_config(), "code": code, "metadata": metadata}
    return basis, deck, entries, notes
