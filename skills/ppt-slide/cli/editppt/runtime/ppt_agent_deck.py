"""Internal whole-deck operations. Public entry is the Node upstream-lock gate."""
from datetime import datetime, timezone, timedelta
from html import escape
from pathlib import Path
import re
import shutil
import tempfile
import zipfile

from PIL import Image

from build_pptx_from_manifest import write_deck
from deck_run_state import read_json, write_json, sha256_file, run_writer, set_run_status
from office_render import fingerprint, export_page, analyze_pdf, raster_pdf
from ppt_agent_reconstruct import require, local_path
from ppt_agent_deck_basis import deck_basis
from ppt_agent_raster_provenance import raster_assets, raster_provenance


DECK_CHECKS = ("page_order", "exact_content_and_notes", "visual_continuity", "typography_wrapping",
               "visual_assets", "object_editability", "zero_issues")


def pixels_equal(first, second):
    with Image.open(first) as a, Image.open(second) as b:
        return a.size == b.size and a.convert("RGB").tobytes() == b.convert("RGB").tobytes()


def compare_package(first, second):
    with zipfile.ZipFile(first) as actual, zipfile.ZipFile(second) as expected:
        require(actual.testzip() is None and len(actual.namelist()) == len(set(actual.namelist())) and
                set(actual.namelist()) == set(expected.namelist()) and
                all(actual.read(name) == expected.read(name) for name in expected.namelist()),
                "editable-deck-package-rebuild-mismatch")


def review_html(receipt):
    basis = receipt["basis"]
    sections = []
    for page, audit in zip(basis["pages"], receipt["audits"]):
        id = page["page_id"]
        issues = ", ".join(audit["issues"]) or "自动检查通过，仍需跨页人工审查"
        sections.append('<section><h2>' + str(page["page_index"]) + ' / ' + escape(id) + '</h2><p>' + escape(issues) +
                        '</p><div class="compare"><figure><img src="pages/' + id + '/source.png" alt="批准的原图"><figcaption>批准的完整原图</figcaption></figure>' +
                        '<figure><img src="pages/' + id + '/render.png" alt="整套 PPTX 中的实际渲染"><figcaption>整套 PPTX 实际渲染 · 1920 × 1080</figcaption></figure></div>' +
                        '<p>原生文本 ' + str(page["native_text_objects"]) + ' · 原生形状 ' + str(page["native_shape_objects"]) +
                        ' · 独立视觉图片 ' + str(page["independent_visual_objects"]) + '</p></section>')
    return '''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>整套可编辑 PPT 评审</title><style>
:root{color-scheme:light}*{box-sizing:border-box}body{margin:0;background:#f7f3eb;color:#20303a;font:17px/1.7 'PingFang SC',sans-serif}
main{max-width:1500px;margin:auto;padding:36px 24px}h1{font:36px/1.3 'Songti SC',Georgia,serif}header{border-top:5px solid #a34227}
section{border-top:1px solid #c7bbaa;margin-top:32px;padding-top:12px}.compare{display:grid;grid-template-columns:1fr 1fr;gap:24px}
figure{margin:0}img{width:100%;height:auto;border:1px solid #c7bbaa}a{color:#a34227}code{overflow-wrap:anywhere}
@media(max-width:800px){.compare{grid-template-columns:1fr}main{padding:20px 16px}h1{font-size:28px}}</style>
<main><header><p>FLOW 07 / 整套候选稿</p><h1>整套可编辑 PPT 评审</h1>
<p>实际引擎：LibreOffice Impress + Poppler，未做 Microsoft PowerPoint 实机验证。此快照只读，不代表用户已批准。</p>
<p>核对页序、跨页风格、换行、素材与备注。每页须与已批准单页渲染一致；不能用整套批准豁免阻断问题。</p>
<p><a href="deck.editable.pptx">查看可编辑 PPTX</a> · <a href="deck.pdf">查看整套 PDF</a></p>
<p>版本 <code>''' + receipt["deck_id"] + '</code></p></header>' + "".join(sections) + '</main></html>'


def inspect_deck(run, envelope):
    basis, deck, entries, notes = deck_basis(run, envelope)
    selection = read_json(local_path(run, "final/deck-selection.json"))
    id = selection.get("deck_id", "")
    require(isinstance(id, str) and re.fullmatch(r"[a-f0-9]{64}", id), "invalid-editable-deck-selection")
    output = local_path(run, "final/versions/" + id)
    receipt = read_json(local_path(output, "receipt.json"))
    require(receipt.get("basis") == basis and receipt.get("deck_id") == fingerprint(basis) == id and
            fingerprint(receipt) == selection.get("receipt_hash"), "stale-editable-deck")
    expected_files = {"deck.editable.pptx", "deck.pdf", "review.html", "validation.json"}
    expected_files |= {"pages/" + p["page_id"] + "/" + f for p in basis["pages"] for f in ("source.png", "render.png", "render-4k.png")}
    require(set(receipt["files"]) == expected_files, "invalid-editable-deck-file-set")
    for name, digest in receipt["files"].items():
        require(sha256_file(local_path(output, name)) == digest, "editable-deck-artifact-changed")
    with tempfile.TemporaryDirectory(prefix="ppt-agent-deck-check-") as temporary:
        temp = Path(temporary)
        write_deck(deck, entries, temp / "expected.pptx", notes)
        compare_package(output / "deck.editable.pptx", temp / "expected.pptx")
        audits, image_exports = [], []
        for page, entry in zip(basis["pages"], entries):
            audit = analyze_pdf(output / "deck.pdf", entry["manifest"], basis["renderer"], temp,
                                page["page_index"], len(entries))
            png = raster_pdf(output / "deck.pdf", basis["renderer"], temp, page["page_index"])
            saved = output / "pages" / page["page_id"]
            require(sha256_file(saved / "source.png") == page["source_hash"] and
                    sha256_file(png) == receipt["files"]["pages/" + page["page_id"] + "/render.png"],
                    "editable-deck-render-evidence-changed")
            if not pixels_equal(png, local_path(run, page["outputs"]["preview"])):
                audit["issues"].append("assembled-page-differs-from-approved-single-page")
            image4k = raster_pdf(output / "deck.pdf", basis["renderer"], temp, page["page_index"],
                                 basis["renderer"]["export_dimensions"])
            png_hash = sha256_file(image4k)
            require(png_hash == receipt["files"]["pages/" + page["page_id"] + "/render-4k.png"],
                    "editable-deck-4k-render-evidence-changed")
            image_exports.append(page_export(run, page, entry, receipt["files"]["deck.editable.pptx"],
                                             receipt["files"]["deck.pdf"], png_hash, basis["renderer"]))
            audits.append(audit)
        require(audits == receipt["audits"], "editable-deck-audit-changed")
        require(image_exports == receipt.get("image_exports"), "editable-deck-4k-lineage-changed")
    require((output / "review.html").read_text() == review_html(receipt), "editable-deck-review-changed")
    expected_validation = technical_validation(receipt)
    require(read_json(output / "validation.json") == expected_validation, "editable-deck-validation-changed")
    return output, receipt


def page_export(run, page, entry, pptx_hash, pdf_hash, png_hash, config):
    folder = local_path(run, "pages/" + page["page_id"])
    assets = raster_assets(entry["manifest"], folder, read_json(folder / "page_request.json"))
    return {"page_id": page["page_id"], "file": "pages/" + page["page_id"] + "/render-4k.png",
            **raster_provenance(pptx_hash, pdf_hash, png_hash, page["page_index"], config, assets)}


def technical_validation(receipt):
    issues = [f'{page["page_id"]}:{issue}' for page, audit in zip(receipt["basis"]["pages"], receipt["audits"]) for issue in audit["issues"]]
    return {"schema_version": 1, "deck_id": receipt["deck_id"], "structural_passed": True,
            "render_passed": not issues, "passed": False, "issues": issues,
            "pending": "explicit-whole-deck-approval", "powerpoint_verified": False,
            "upstream_revalidated": True}


def build_deck(run, envelope):
    if local_path(run, "final/deck-selection.json").exists():
        return inspect_deck(run, envelope)
    require(not local_path(run, "editable-ppt-lock.json").exists(), "editable-ppt-already-locked")
    basis, deck, entries, notes = deck_basis(run, envelope)
    id = fingerprint(basis)
    target = local_path(run, "final/versions/" + id)
    require(not target.exists(), "editable-deck-orphan-recovery-required")
    with tempfile.TemporaryDirectory(prefix=".deck-building-", dir=run) as temporary:
        scratch = Path(temporary)
        stage = scratch / "evidence"
        stage.mkdir()
        write_deck(deck, entries, stage / "deck.editable.pptx", notes)
        pdf = export_page(stage / "deck.editable.pptx", basis["renderer"], scratch)
        shutil.copyfile(pdf, stage / "deck.pdf")
        audits, image_exports = [], []
        for page, entry in zip(basis["pages"], entries):
            folder = stage / "pages" / page["page_id"]
            folder.mkdir(parents=True)
            shutil.copyfile(run / "pages" / page["page_id"] / "source.png", folder / "source.png")
            audit = analyze_pdf(pdf, entry["manifest"], basis["renderer"], scratch, page["page_index"], len(entries))
            png = raster_pdf(pdf, basis["renderer"], scratch, page["page_index"])
            shutil.copyfile(png, folder / "render.png")
            if not pixels_equal(png, local_path(run, page["outputs"]["preview"])):
                audit["issues"].append("assembled-page-differs-from-approved-single-page")
            image4k = raster_pdf(pdf, basis["renderer"], scratch, page["page_index"],
                                 basis["renderer"]["export_dimensions"])
            shutil.copyfile(image4k, folder / "render-4k.png")
            image_exports.append(page_export(run, page, entry, sha256_file(stage / "deck.editable.pptx"),
                                             sha256_file(pdf), sha256_file(image4k), basis["renderer"]))
            audits.append(audit)
        receipt = {"schema_version": 1, "deck_id": id, "basis": basis, "audits": audits, "image_exports": image_exports}
        (stage / "review.html").write_text(review_html(receipt), encoding="utf-8")
        write_json(stage / "validation.json", technical_validation(receipt))
        receipt["files"] = {p.relative_to(stage).as_posix(): sha256_file(p) for p in sorted(stage.rglob("*")) if p.is_file()}
        write_json(stage / "receipt.json", receipt)
        require(deck_basis(run, envelope)[0] == basis, "editable-deck-input-changed-during-build")
        target.parent.mkdir(parents=True, exist_ok=True)
        stage.rename(target)
        write_json(run / "final/deck-selection.json", {"deck_id": id, "receipt_hash": fingerprint(receipt)})
        set_run_status(run, "editable_deck_review", "assembled deck requires explicit whole-deck approval")
    return target, receipt


def approved_lock(run, envelope, receipt, decision):
    keys = {"approved_by", "scope", "decision", "user_message_ref", "approved_at", "approve_editable_deck",
            "deck_id", "deck_hash", "review_hash", "checks", "accept_powerpoint_unverified"}
    require(isinstance(decision, dict) and set(decision) == keys and decision["approved_by"] == "user" and
            decision["scope"] == "editable-deck" and decision["decision"] == "approve" and
            decision["approve_editable_deck"] is True and decision["accept_powerpoint_unverified"] is True,
            "explicit-editable-deck-approval-required")
    require(isinstance(decision["user_message_ref"], str) and 0 < len(decision["user_message_ref"].strip()) <= 2000,
            "editable-user-message-reference-required")
    when = datetime.fromisoformat(decision["approved_at"].replace("Z", "+00:00"))
    require(when.tzinfo is not None and when <= datetime.now(timezone.utc) + timedelta(seconds=60), "editable-approval-time-invalid")
    require(decision["deck_id"] == receipt["deck_id"] and decision["deck_hash"] == receipt["files"]["deck.editable.pptx"] and
            decision["review_hash"] == fingerprint(receipt), "stale-editable-deck-decision")
    checks = decision["checks"]
    require(isinstance(checks, dict) and set(checks) == set(DECK_CHECKS), "editable-deck-observations-required")
    for check in checks.values():
        require(isinstance(check, dict) and set(check) == {"result", "evidence_ref"} and check["result"] == "pass" and
                isinstance(check["evidence_ref"], str) and 0 < len(check["evidence_ref"].strip()) <= 2000,
                "editable-deck-observations-required")
    require(not technical_validation(receipt)["issues"], "editable-deck-issues-must-be-resolved")
    report = {**technical_validation(receipt), "passed": True, "pending": None,
              "receipt_hash": fingerprint(receipt), "decision_hash": fingerprint(decision),
              "deck_hash": receipt["files"]["deck.editable.pptx"]}
    validation = "final/validations/" + fingerprint(report) + ".json"
    lock = {"schema_version": 1, "run_id": envelope["run_id"], "editable_ppt_locked": True,
            "deck_id": receipt["deck_id"], "receipt_hash": fingerprint(receipt), "basis": receipt["basis"],
            "output": "final/versions/" + receipt["deck_id"] + "/deck.editable.pptx",
            "output_hash": receipt["files"]["deck.editable.pptx"], "validation": validation,
            "validation_hash": fingerprint(report), "decision": decision, "issues": [], "suggestions": [],
            "issue_count": 0, "powerpoint_verified": False, "upstream_revalidated": True}
    return lock, report


def validate_lock(run, envelope, receipt):
    saved = read_json(local_path(run, "editable-ppt-lock.json"))
    expected, report = approved_lock(run, envelope, receipt, saved["decision"])
    require(saved == expected and read_json(local_path(run, "approvals/" + fingerprint(expected) + ".json")) == expected,
            "editable-deck-lock-history-changed")
    require(read_json(local_path(run, expected["validation"])) == report, "editable-final-validation-changed")
    return expected


def complete_state(run, lock):
    jobs = read_json(run / "page_jobs.json")
    for page in jobs["pages"]:
        page.update({"status": "accepted", "accepted": True, "accepted_at": lock["decision"]["approved_at"]})
    jobs["run_status"] = "complete"
    write_json(run / "page_jobs.json", jobs)
    set_run_status(run, "complete", "whole-deck approval and editable lock validated")
    state = read_json(run / "run_state.json")
    state["editable_ppt_locked"] = True
    write_json(run / "run_state.json", state)
    write_json(run / "final/run_summary.json", {"run_id": lock["run_id"], "status": "complete",
               "output": lock["output"], "output_hash": lock["output_hash"], "lock_hash": fingerprint(lock),
               "validation": lock["validation"], "delivery_published": False, "powerpoint_verified": False})


def operate(run, action, payload):
    """Internal only: the Node caller validates live upstream under its writer."""
    run = Path(run).resolve()
    envelope, decision = payload["envelope"], payload.get("decision")
    require(action in {"finalize", "review", "approve", "validate"}, "invalid-editable-deck-action")
    with run_writer(run):
        output, receipt = build_deck(run, envelope) if action == "finalize" else inspect_deck(run, envelope)
        result = {"status": "editable_deck_review", "deck_id": receipt["deck_id"], "review_hash": fingerprint(receipt),
                  "deck_hash": receipt["files"]["deck.editable.pptx"], "review": str(output / "review.html"),
                  "output": str(output / "deck.editable.pptx"), "issues": technical_validation(receipt)["issues"],
                  "required_checks": DECK_CHECKS, "editable_ppt_locked": False, "upstream_revalidated": True,
                  "powerpoint_verified": False, "provider_requests": 0}
        active = local_path(run, "editable-ppt-lock.json")
        if action == "approve":
            lock, report = approved_lock(run, envelope, receipt, decision)
            if active.exists():
                require(validate_lock(run, envelope, receipt) == lock, "editable-deck-already-approved")
            else:
                for file, value in ((lock["validation"], report), ("approvals/" + fingerprint(lock) + ".json", lock)):
                    path = local_path(run, file)
                    require(not path.exists() or read_json(path) == value, "editable-deck-immutable-artifact-changed")
                    write_json(path, value)
                write_json(active, lock)
            validate_lock(run, envelope, receipt)
            complete_state(run, lock)
        if active.exists():
            lock = validate_lock(run, envelope, receipt)
            result.update({"status": "editable_ppt_locked", "valid": True, "editable_ppt_locked": True,
                           "lock_hash": fingerprint(lock), "validation": str(run / lock["validation"])})
        elif action == "validate":
            raise ValueError("editable-deck-user-approval-required")
        return result
