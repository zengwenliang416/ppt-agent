"""Real LibreOffice/Poppler, synthetic content and synthetic user decisions.

Production-shaped envelopes below exercise internal builders only. They are not
real upstream approvals and are never published as deliverable decks.
"""
from datetime import datetime, timezone
from html.parser import HTMLParser
import json
import hashlib
import os
from pathlib import Path
import shutil
import sys
import unittest
from unittest.mock import patch
from PIL import Image

import ppt_slide_runtime_test as fixtures
from deck_run_state import read_json, write_json
from office_render import execute, fingerprint, expected_font_usage, font_key
from ppt_agent_render import render_page, inspect_render, export_page
from ppt_agent_visual_review import PAGE_CHECKS, approve_page, validate_page


class RenderTests(unittest.TestCase):
    def setUp(self):
        self.fixture = fixtures.RuntimeTests()
        self.fixture.setUp()
        self.addCleanup(self.fixture.doCleanups)
        self.run = self.fixture.target

    def prepare(self, synthetic_marker=False, overflow=False, missing_font=False, expected_error=None):
        original = self.fixture.envelope
        def envelope(count=1):
            data = original(count)
            if not synthetic_marker:
                data["provenance"] = {"evidence": "unit-test-only-not-a-real-approval"}
                data["upstream_lock_hashes"] = {"final_image_lock": "a" * 64, "layout_lock": "b" * 64, "render_plan": "c" * 64}
                for page in data["pages"]:
                    page["selected_version"] = {"test_reference": "synthetic-whitebox-only"}
            return data
        self.fixture.envelope = envelope
        if overflow or missing_font:
            from ppt_agent_prepare import build_prepared_run
            def alter(target, data):
                if overflow:
                    data["pages"][0]["render_contract"]["text_layers"][0]["font_size"] = 400
                if missing_font:
                    data["pages"][0]["font"]["family"] = "PptAgentNonexistentFontForTest"
                return build_prepared_run(target, data)
            with patch.object(fixtures, "build_prepared_run", side_effect=alter):
                self.fixture.prepare_renderable()
        else:
            self.fixture.prepare_renderable()
        self.fixture.claim()
        built = self.fixture.reconstruct()
        if expected_error:
            self.assertNotEqual(built.returncode, 0)
            self.assertIn(expected_error, built.stderr)
            self.assertFalse((self.run / "pages/stable-0/page.pptx").exists())
            return
        self.assertEqual(built.returncode, 0, built.stderr)
        self.page = self.run / "pages/stable-0"

    def decision(self, receipt):
        return {"approved_by": "user", "scope": "editable-page", "decision": "approve",
                "user_message_ref": "test:synthetic-decision-not-real-user-approval",
                "approved_at": datetime.now(timezone.utc).isoformat(), "approve_editable_page": True,
                "accept_powerpoint_unverified": True, "page_id": "stable-0", "render_id": receipt["render_id"],
                "review_hash": fingerprint(receipt),
                "checks": {name: {"result": "pass", "evidence_ref": "test:synthetic-observation"} for name in PAGE_CHECKS}}

    def test_real_render_approval_record_and_deck_boundary(self):
        self.prepare()
        first = render_page(self.run, "stable-0", "main")
        self.assertFalse(first["reused"])
        self.assertEqual(first["issues"], [])
        _, output, receipt, _ = inspect_render(self.run, "stable-0")
        self.assertEqual(receipt["basis"]["renderer"]["engine"], "libreoffice-impress")
        self.assertFalse(receipt["basis"]["renderer"]["powerpoint_verified"])
        self.assertIn("LibreOffice", receipt["basis"]["renderer"]["tools"]["soffice"]["version"])
        self.assertTrue((output / "page.pdf").read_bytes().startswith(b"%PDF"))
        class Images(HTMLParser):
            def handle_starttag(parser, tag, attrs):
                if tag == "img":
                    self.assertEqual(set(dict(attrs)), {"src", "alt"})
                    self.assertIn(dict(attrs)["alt"], {"页面参考图", "LibreOffice 对当前 PPTX 的真实渲染"})
        Images().feed((output / "review.html").read_text())
        with patch("ppt_agent_render.export_page", side_effect=AssertionError("must reuse")):
            self.assertTrue(render_page(self.run, "stable-0", "main")["reused"])
        self.assertFalse(validate_page(self.run, "stable-0")["passed"])
        decision = self.decision(receipt)
        for field, replacement, error in (("checks", {}, "observations-required"),
                                          ("review_hash", "changed", "stale-editable-page-decision"),
                                          ("accept_powerpoint_unverified", False, "explicit-editable-page-decision")):
            with self.subTest(field=field), self.assertRaisesRegex(ValueError, error):
                approve_page(self.run, "stable-0", {**decision, field: replacement})
        approved = approve_page(self.run, "stable-0", decision)
        self.assertTrue(approved["passed"])
        self.assertFalse(approved["upstream_revalidated"])
        self.assertFalse(approved["editable_ppt_locked"])
        self.assertEqual(approve_page(self.run, "stable-0", decision), approved)
        result = self.fixture.cli("page", "validate", self.page)
        self.assertEqual(result.returncode, 0, result.stderr + result.stdout)
        saved_result = read_json(self.page / "page_result.json")
        write_json(self.page / "page_result.json", {**saved_result, "preview": "preview.png"})
        refused = self.fixture.cli("run", "record", self.run, "--page", "stable-0", "--agent-id", "main")
        self.assertIn("must-bind-current-render", refused.stderr)
        write_json(self.page / "page_result.json", saved_result)
        result = self.fixture.cli("run", "record", self.run, "--page", "stable-0", "--agent-id", "main")
        self.assertEqual(result.returncode, 0, result.stderr)
        recorded = read_json(self.run / "page_jobs.json")["pages"][0]
        self.assertEqual(recorded["status"], "recorded")
        self.assertIn("render_receipt", recorded["result"]["hashes"])
        self.assertIn("visual_approval_history", recorded["result"]["hashes"])
        next_step = self.fixture.cli("run", "next", self.run, "--json")
        self.assertEqual(json.loads(next_step.stdout)["stage"], "editable_deck_finalize")
        result = self.fixture.cli("run", "finalize", self.run)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("editable-live-upstream-location-required", result.stderr)
        self.assertFalse((self.run / "editable-ppt-lock.json").exists())

    def test_artifact_selection_approval_and_renderer_drift_rejected(self):
        self.prepare()
        render_page(self.run, "stable-0", "main")
        _, output, receipt, _ = inspect_render(self.run, "stable-0")
        for name in ("render.png", "page.pdf", "source.png", "review.html"):
            with self.subTest(file=name):
                file = output / name
                original = file.read_bytes()
                file.write_bytes(original + b"tampered")
                with self.assertRaisesRegex(ValueError, "artifact-changed"):
                    inspect_render(self.run, "stable-0")
                file.write_bytes(original)
        with patch("ppt_agent_render.renderer_config", return_value={"engine": "changed"}):
            with self.assertRaisesRegex(ValueError, "stale-editable-render"):
                inspect_render(self.run, "stable-0")
        selection = read_json(self.page / "render-selection.json")
        write_json(self.page / "render-selection.json", {**selection, "render_id": "../escape"})
        with self.assertRaisesRegex(ValueError, "invalid-editable-render-selection"):
            inspect_render(self.run, "stable-0")
        write_json(self.page / "render-selection.json", selection)
        report = approve_page(self.run, "stable-0", self.decision(receipt))
        history = self.page / "approvals" / (report["approval_sha256"] + ".json")
        write_json(history, {"changed": True})
        with self.assertRaisesRegex(ValueError, "approval-history-changed"):
            validate_page(self.run, "stable-0")

    def test_known_synthetic_inputs_cannot_be_approved(self):
        self.prepare(synthetic_marker=True)
        rendered = render_page(self.run, "stable-0", "main")
        _, output, receipt, _ = inspect_render(self.run, "stable-0")
        with self.assertRaisesRegex(ValueError, "synthetic-editable-page-not-approvable"):
            approve_page(self.run, "stable-0", self.decision(receipt))
        # Optional persistent diagnostic evidence, never a approved sample deck.
        destination = os.environ.get("PPT_AGENT_RENDER_EVIDENCE")
        if destination:
            target = Path(destination)
            self.assertFalse(target.exists())
            shutil.copytree(output, target)
            shutil.copyfile(self.page / "page.pptx", target / "candidate.pptx")
            write_json(target / "test-evidence.json", {"synthetic_inputs": True, "user_approved": False,
                       "purpose": "real-render-smoke-only-source-is-a-synthetic-placeholder", "render_id": rendered["render_id"]})

    def test_forged_font_family_is_rejected_before_reconstruction(self):
        self.prepare(missing_font=True, expected_error="editable-font-family-file-mismatch")
        self.assertFalse((self.run / "pages/stable-0/render-selection.json").exists())

    def test_real_pdf_font_substitution_is_still_a_blocker(self):
        # A renderer can substitute a different installed face despite a valid
        # object plan. Simulate that environment failure using a real Office
        # export of a modified test-only package, not fabricated pdffonts text.
        from build_pptx_from_manifest import write_pptx
        self.prepare()
        def substituted(pptx, config, directory):
            manifest = read_json(self.page / "manifest.json")
            for item in manifest["text_boxes"]:
                item["font"] = item["latin_font"] = "Times New Roman"
            manifest["theme_fonts"] = {"chinese_family": "Times New Roman", "latin_family": "Times New Roman"}
            replacement = Path(directory) / "substituted.pptx"
            write_pptx(manifest, replacement, self.page / "manifest.json")
            return export_page(replacement, config, directory)
        with patch("ppt_agent_render.export_page", side_effect=substituted):
            result = render_page(self.run, "stable-0", "main")
        self.assertIn("rendered-font-substitution-or-missing-font", result["issues"])
        _, _, receipt, _ = inspect_render(self.run, "stable-0")
        self.assertTrue(any("TimesNewRoman" in name for name in receipt["audit"]["fonts"]))
        self.assertEqual(receipt["audit"]["font_evidence"], "poppler-pdffonts-from-rendered-pdf")
        with self.assertRaisesRegex(ValueError, "issues-must-be-resolved"):
            approve_page(self.run, "stable-0", self.decision(receipt))

    def test_font_expectations_include_only_scripts_present_in_native_content(self):
        pair = {"font": "Arial Unicode MS", "latin_font": "Times New Roman"}
        families = lambda manifest: {row["family"] for row in expected_font_usage(manifest)}
        self.assertEqual(families({"text_boxes": [{**pair, "text": "中文字体"}]}), {"Arial Unicode MS"})
        self.assertEqual(families({"text_boxes": [{**pair, "text": "English 72"}]}), {"Times New Roman"})
        self.assertEqual(families({"text_boxes": [{**pair, "text": " \n "}]}), set())
        self.assertEqual(families({"tables": [{**pair, "rows": [["中文", "English 72"]]}]}),
                         {"Arial Unicode MS", "Times New Roman"})
        self.assertEqual(families({"charts": [{**pair, "id": "chart"}],
                                  "pdf_text_regions": [{"id": "chart", "texts": ["0", "10", "English"]}]}),
                         {"Times New Roman"})

    def test_distinct_installed_chinese_latin_fonts_survive_real_office_export(self):
        from ppt_agent_prepare import build_prepared_run
        from PIL import ImageFont
        latin = Path("/System/Library/Fonts/Supplemental/Times New Roman.ttf")
        self.assertEqual(ImageFont.truetype(str(latin), 16).getname()[0], "Times New Roman")
        def paired(target, data):
            page = data["pages"][0]
            self.assertEqual(ImageFont.truetype(page["font"]["path"], 16).getname()[0], "Arial Unicode MS")
            page["font"]["substitution_reason"] = "Synthetic test explicitly selects two installed licensed fonts; not YaHei/SimHei acceptance."
            page["font"]["latin"] = {"family": "Times New Roman", "path": str(latin),
                                     "hash": hashlib.sha256(latin.read_bytes()).hexdigest()}
            title = "中文字体对照 English 72"
            page["page_spec"]["copy"]["title"] = title
            page["render_contract"]["text_layers"][0]["text"] = title
            page["render_contract"]["text_layers"][1]["text"] = "来源：合成测试 [1] English 2026"
            return build_prepared_run(target, data)
        with patch.object(fixtures, "build_prepared_run", side_effect=paired):
            self.prepare(synthetic_marker=True)
        result = render_page(self.run, "stable-0", "main")
        self.assertEqual(result["issues"], [])
        _, _, receipt, _ = inspect_render(self.run, "stable-0")
        actual = {font_key(name) for name in receipt["audit"]["fonts"]}
        self.assertIn("arialunicodems", actual)
        self.assertIn("timesnewromanpsmt", actual)
        self.assertEqual({row["family"] for row in receipt["audit"]["font_expectations"]},
                         {"Arial Unicode MS", "Times New Roman"})
        self.assertFalse(validate_page(self.run, "stable-0")["passed"])

    def test_chinese_content_and_citations_survive_real_pdf_export(self):
        from ppt_agent_prepare import build_prepared_run
        def chinese(target, data):
            page = data["pages"][0]
            title = "可编辑页面：中文、标点与原生文字验证"
            page["page_spec"]["copy"]["title"] = title
            page["render_contract"]["text_layers"][0]["text"] = title
            page["render_contract"]["text_layers"][1]["text"] = "来源：合成测试文献 [1]\n引用保留，不代表用户批准。"
            return build_prepared_run(target, data)
        with patch.object(fixtures, "build_prepared_run", side_effect=chinese):
            self.prepare(synthetic_marker=True)
        result = render_page(self.run, "stable-0", "main")
        self.assertEqual(result["issues"], [])
        self.assertFalse(validate_page(self.run, "stable-0")["passed"])

    def test_structured_diagram_metric_and_table_survive_real_office_export(self):
        from ppt_agent_prepare import build_prepared_run
        objects, scene = fixtures.structured_example()
        def structured(target, data):
            data["pages"][0]["render_contract"].update({"structured_objects": objects, "structured_scene": scene})
            return build_prepared_run(target, data)
        with patch.object(fixtures, "build_prepared_run", side_effect=structured):
            self.prepare(synthetic_marker=True)
        rendered = render_page(self.run, "stable-0", "main")
        self.assertEqual(rendered["issues"], [])
        _, output, receipt, _ = inspect_render(self.run, "stable-0")
        self.assertEqual(receipt["basis"]["renderer"]["engine"], "libreoffice-impress")
        self.assertFalse(validate_page(self.run, "stable-0")["passed"])
        destination = os.environ.get("PPT_AGENT_STRUCTURED_EVIDENCE")
        if destination:
            target = Path(destination)
            self.assertFalse(target.exists())
            shutil.copytree(output, target)
            shutil.copyfile(self.page / "page.pptx", target / "candidate.pptx")
            write_json(target / "evidence.json", {"synthetic_inputs": True, "user_approved": False,
                       "purpose": "shared-scene-real-office-validation", "render_id": rendered["render_id"]})

    def test_real_overflow_is_not_waived_by_observations(self):
        self.prepare(overflow=True)
        result = render_page(self.run, "stable-0", "main")
        self.assertIn("rendered-text-or-wrap-mismatch:title", result["issues"])
        _, _, receipt, _ = inspect_render(self.run, "stable-0")
        with self.assertRaisesRegex(ValueError, "issues-must-be-resolved"):
            approve_page(self.run, "stable-0", self.decision(receipt))

    def test_failed_conversion_or_changed_input_never_publishes(self):
        self.prepare()
        with patch("ppt_agent_render.export_page", side_effect=ValueError("office-render-timeout")):
            with self.assertRaisesRegex(ValueError, "timeout"):
                render_page(self.run, "stable-0", "main")
        self.assertFalse((self.page / "render-selection.json").exists())
        self.assertEqual(list(self.page.glob(".office-rendering-*")), [])
        def mutate(*args):
            result = export_page(*args)
            with (self.page / "page_request.json").open("a") as handle:
                handle.write(" ")
            return result
        with patch("ppt_agent_render.export_page", side_effect=mutate):
            with self.assertRaisesRegex(ValueError, "page-request-changed"):
                render_page(self.run, "stable-0", "main")
        self.assertFalse((self.page / "render-selection.json").exists())
        self.assertFalse((self.page / "renders").exists())

    def test_timeout_and_missing_dependency_fail_closed(self):
        from office_render import renderer_config
        with patch("office_render.shutil.which", return_value=None):
            with self.assertRaisesRegex(ValueError, "office-render-tool-required"):
                renderer_config()
        with self.assertRaisesRegex(ValueError, "office-render-timeout"):
            execute([sys.executable, "-c", "import time; time.sleep(10)"], timeout=0.05)

    def test_4k_export_does_not_relabel_a_1920_source_as_native_4k(self):
        from ppt_agent_raster_provenance import raster_assets
        photo = self.fixture.root / "photo.png"
        Image.new("RGB", (1920, 1080), "#124455").resize((3840, 2160)).save(photo)
        manifest = {"images": [{"id": "photo", "path": "photo.png", "box_px": [0, 0, 3840, 2160]}],
                    "asset_provenance": [{"path": "photo.png", "source_dimensions": {"width": 1920, "height": 1080},
                                          "source_hash": "a" * 64}]}
        lineage = raster_assets(manifest, self.fixture.root, {})[0]
        self.assertEqual(lineage["embedded_dimensions"], {"width": 3840, "height": 2160})
        self.assertEqual(lineage["source_dimensions"], {"width": 1920, "height": 1080})
        self.assertEqual(lineage["sampling"], "upscaled")
        manifest["asset_provenance"] = []
        unknown = raster_assets(manifest, self.fixture.root, {})[0]
        self.assertIsNone(unknown["source_dimensions"])
        self.assertEqual(unknown["sampling"], "original-resolution-unverified")

    def test_cancelled_renderer_reaps_only_its_own_process_group(self):
        import signal
        import subprocess
        import time
        pid_file = self.fixture.root / "renderer-child.pid"
        runtime = fixtures.SKILL / "cli/editppt/runtime"
        child = "import os,time,pathlib,sys;pathlib.Path(sys.argv[1]).write_text(str(os.getpid()));time.sleep(60)"
        worker = "import sys;sys.path.insert(0,sys.argv[1]);from office_render import execute;execute([sys.executable,'-c',sys.argv[2],sys.argv[3]])"
        process = subprocess.Popen([sys.executable, "-B", "-c", worker, str(runtime), child, str(pid_file)],
                                   stdout=subprocess.PIPE, stderr=subprocess.PIPE, start_new_session=True)
        child_pid = None
        try:
            deadline = time.monotonic() + 5
            while not pid_file.exists() and time.monotonic() < deadline:
                time.sleep(.02)
            self.assertTrue(pid_file.exists())
            child_pid = int(pid_file.read_text())
            process.send_signal(signal.SIGINT)
            process.communicate(timeout=5)
            self.assertNotEqual(process.returncode, 0)
            with self.assertRaises(ProcessLookupError):
                os.kill(child_pid, 0)
        finally:
            if process.poll() is None:
                os.killpg(process.pid, signal.SIGKILL)
                process.communicate()
            if child_pid:
                try:
                    os.kill(child_pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass

    def test_office_slot_is_exclusive_and_released_after_process_exit(self):
        import subprocess
        from office_render import office_slot
        lock = self.fixture.root / "office-lock"
        code = "import sys;sys.path.insert(0,sys.argv[1]);from office_render import office_slot\nwith office_slot(timeout=0.05,root=sys.argv[2]):print('acquired')"
        args = [sys.executable, "-B", "-c", code, str(fixtures.SKILL / "cli/editppt/runtime"), str(lock)]
        with office_slot(root=lock):
            denied = subprocess.run(args, capture_output=True, text=True, timeout=5)
            self.assertNotEqual(denied.returncode, 0)
            self.assertIn("office-render-queue-timeout", denied.stderr)
        allowed = subprocess.run(args, capture_output=True, text=True, timeout=5)
        self.assertEqual(allowed.returncode, 0, allowed.stderr)
        self.assertEqual(allowed.stdout.strip(), "acquired")


if __name__ == "__main__":
    unittest.main()
