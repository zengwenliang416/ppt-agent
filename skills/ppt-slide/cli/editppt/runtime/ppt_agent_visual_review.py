"""Explicit page observations bound to an immutable Office render snapshot."""
from datetime import datetime, timezone, timedelta
from pathlib import Path

from deck_run_state import read_json, write_json, run_writer
from office_render import fingerprint
from ppt_agent_reconstruct import context, inspect_candidate, local_path, require
from ppt_agent_render import inspect_render


PAGE_CHECKS = ("exact_content", "geometry_alignment", "typography_wrapping", "color_contrast",
               "visual_crop", "citations", "no_missing_or_flattened_content")


def approval_document(request, receipt, decision):
    keys = {"approved_by", "scope", "decision", "user_message_ref", "approved_at", "approve_editable_page",
            "page_id", "render_id", "review_hash", "checks", "accept_powerpoint_unverified"}
    require(isinstance(decision, dict) and set(decision) == keys, "explicit-editable-page-decision-required")
    require(decision["approved_by"] == "user" and decision["scope"] == "editable-page" and
            decision["decision"] == "approve" and decision["approve_editable_page"] is True and
            decision["accept_powerpoint_unverified"] is True, "explicit-editable-page-decision-required")
    ref = decision["user_message_ref"]
    require(isinstance(ref, str) and 0 < len(ref.strip()) <= 2000, "editable-user-message-reference-required")
    when = datetime.fromisoformat(decision["approved_at"].replace("Z", "+00:00"))
    require(when.tzinfo is not None and when <= datetime.now(timezone.utc) + timedelta(seconds=60),
            "editable-approval-time-invalid")
    require(decision["page_id"] == request["page_id"] and decision["render_id"] == receipt["render_id"] and
            decision["review_hash"] == fingerprint(receipt), "stale-editable-page-decision")
    checks = decision["checks"]
    require(isinstance(checks, dict) and set(checks) == set(PAGE_CHECKS), "editable-page-observations-required")
    for check in checks.values():
        require(isinstance(check, dict) and set(check) == {"result", "evidence_ref"} and check["result"] == "pass" and
                isinstance(check["evidence_ref"], str) and 0 < len(check["evidence_ref"].strip()) <= 2000,
                "editable-page-observations-required")
    require(not receipt["audit"]["issues"], "editable-render-issues-must-be-resolved")
    return {"schema_version": 1, "page_id": request["page_id"], "render_id": receipt["render_id"],
            "review_hash": fingerprint(receipt), "basis": receipt["basis"], "decision": decision,
            "scope": "page-snapshot-only", "powerpoint_verified": False, "issue_count": 0}


def validate_page(run, page_id, pptx=None, manifest_path=None):
    folder, request, _ = context(run, page_id)
    report = inspect_candidate(run, page_id, pptx, manifest_path)
    if not local_path(folder, "render-selection.json").exists():
        return report
    # A different candidate cannot borrow the selected canonical render.
    require(pptx is None or Path(pptx).resolve() == folder / "page.pptx", "editable-canonical-pptx-required")
    require(manifest_path is None or Path(manifest_path).resolve() == folder / "manifest.json",
            "editable-canonical-manifest-required")
    _, output, receipt, _ = inspect_render(run, page_id)
    report.update({"render_id": receipt["render_id"], "review_hash": fingerprint(receipt),
                   "renderer": receipt["basis"]["renderer"]["engine"], "powerpoint_verified": False,
                   "preview_evidence": "libreoffice-pptx-pdf-poppler", "render_audit": receipt["audit"],
                   "preview": str((output / "render.png").relative_to(folder)),
                   "issues": [*receipt["audit"]["issues"], "explicit-page-visual-approval-required"]})
    approval_path = local_path(folder, "visual-approval.json")
    if not approval_path.exists():
        return report
    require(request.get("selected_version", {}).get("fixture") is not True and
            read_json(Path(run) / "source-provenance.json").get("fixture") is not True,
            "synthetic-editable-page-not-approvable")
    saved = read_json(approval_path)
    expected = approval_document(request, receipt, saved["decision"])
    digest = fingerprint(expected)
    require(saved == expected and read_json(local_path(folder, "approvals/" + digest + ".json")) == expected,
            "editable-page-approval-history-changed")
    report.update({"passed": True, "status": "page-snapshot-validated", "issues": [],
                   "approval_sha256": digest, "upstream_revalidated": False})
    return report


def approve_page(run, page_id, decision):
    folder, request, _ = context(run, page_id)
    with run_writer(folder), run_writer(run):
        folder, request, _ = context(run, page_id)
        require(request.get("selected_version", {}).get("fixture") is not True and
                read_json(Path(run) / "source-provenance.json").get("fixture") is not True,
                "synthetic-editable-page-not-approvable")
        _, output, receipt, _ = inspect_render(run, page_id)
        expected = approval_document(request, receipt, decision)
        active = local_path(folder, "visual-approval.json")
        if active.exists():
            require(read_json(active) == expected, "editable-page-already-approved")
            validate_page(run, page_id)
        history = local_path(folder, "approvals/" + fingerprint(expected) + ".json")
        if history.exists():
            require(read_json(history) == expected, "editable-page-approval-history-changed")
        else:
            write_json(history, expected)
        write_json(active, expected)
        report = validate_page(run, page_id)
        write_json(folder / "validation.json", report)
        result = read_json(local_path(folder, "page_result.json"))
        relative = str(output.relative_to(folder))
        result.update({"status": report["status"], "preview": relative + "/render.png",
                       "render_pdf": relative + "/page.pdf", "render_receipt": relative + "/receipt.json",
                       "review": relative + "/review.html", "render_selection": "render-selection.json",
                       "visual_approval": "visual-approval.json", "visual_approval_history": str(history.relative_to(folder))})
        write_json(folder / "page_result.json", result)
        return report
