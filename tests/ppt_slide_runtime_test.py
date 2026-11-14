"""Synthetic inputs with real OOXML builds; no Provider or native-render claims."""
import hashlib
import copy
import json
import os
import subprocess
import sys
import tempfile
import unittest
import zipfile
from xml.etree import ElementTree as ET
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SKILL = ROOT / "skills/ppt-slide"
sys.path.insert(0, str(SKILL / "cli/editppt/runtime"))
from ppt_agent_prepare import build_prepared_run
from deck_run_state import find_page, read_json, write_json
from ppt_agent_reconstruct import inspect_candidate
from build_pptx_from_manifest import page_entries_from_deck_manifest, write_deck

NS = {"a": "http://schemas.openxmlformats.org/drawingml/2006/main",
      "p": "http://schemas.openxmlformats.org/presentationml/2006/main"}


def structured_example():
    objects = [
        {"id": "read", "type": "flow-node", "label": "读取源代码", "x": 80, "y": 210, "width": 240, "height": 90},
        {"id": "plan", "type": "architecture-node", "label": "生成迁移方案", "x": 440, "y": 210, "width": 300, "height": 90},
        {"id": "edge", "type": "connector", "from": "read", "to": "plan"},
        {"id": "metric", "type": "metric", "label": "处理状态", "value": "待人工核验", "x": 820, "y": 200, "width": 360, "height": 140},
        {"id": "table", "type": "table", "label": "交付检查", "columns": ["输入", "结果"],
         "rows": [["页面方案", "可编辑对象"], ["原文与引用", "逐项保留"]], "x": 80, "y": 370, "width": 660, "height": 180},
    ]
    system = {"colors": {"paper": "#faf5e9", "ink": "#101820", "accent": "#c35c43"},
              "font_sizes": {"title": 40, "body": 26, "source": 16}}
    code = "import {structuredScene} from './skills/_shared/scripts/structured-scene.mjs';let s='';for await(const b of process.stdin)s+=b;const d=JSON.parse(s);console.log(JSON.stringify(structuredScene(d.objects,d.system)));"
    result = subprocess.run(["node", "--input-type=module", "-e", code], cwd=ROOT,
                            input=json.dumps({"objects": objects, "system": system}), capture_output=True, text=True, check=True)
    return objects, json.loads(result.stdout)


class RuntimeTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="ppt-slide-runtime-")
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name).resolve()
        self.source = self.root / "synthetic.png"
        Image.new("RGB", (3840, 2160), "#faf5e9").save(self.source)
        self.source_hash = hashlib.sha256(self.source.read_bytes()).hexdigest()
        self.target = self.root / "editable-ppt"

    def envelope(self, count=1):
        return {
            "run_id": "synthetic", "upstream_lock_hashes": {"fixture": "not-an-approval"},
            "provenance": {"fixture": True, "evidence": "internal-builder-only"},
            "pages": [
                {"page_id": f"stable-{index}", "source": str(self.source),
                 "source_hash": self.source_hash, "page_spec": {
                     "copy": {"title": "Synthetic approved-content shape"},
                     "speaker": {"points": ["First", "Second"], "transition": "Next", "seconds": 30}},
                 "composition_recipe": {"canvas": {"width": 1280, "height": 720}},
                 "selected_version": {"fixture": True}}
                for index in range(count)
            ],
        }

    def cli(self, *args):
        return subprocess.run(
            [sys.executable, "-B", str(SKILL / "cli/editppt/cli.py"), *map(str, args)],
            capture_output=True, text=True, timeout=20,
        )

    def prepare(self, count=1):
        build_prepared_run(self.target, self.envelope(count))
        return read_json(self.target / "page_jobs.json")

    def prepare_renderable(self, count=1):
        envelope = self.envelope(count)
        visual = self.root / "visual.png"
        Image.new("RGB", (3840, 2160), "#124455").save(visual)
        font = Path(os.environ.get("PPT_AGENT_TEST_FONT", "/System/Library/Fonts/Supplemental/Arial Unicode.ttf"))
        for page in envelope["pages"]:
            title = "Synthetic " + page["page_id"]
            page["page_spec"]["copy"]["title"] = title
            page["pipeline_contract"] = "full-page-text-v1"
            page["_fixture_clean_asset"] = {"source": str(visual), "hash": hashlib.sha256(visual.read_bytes()).hexdigest()}
            page["font"] = {"family": "Arial Unicode MS", "path": str(font),
                            "hash": hashlib.sha256(font.read_bytes()).hexdigest()}
            boxes = [{"x": 48, "y": 48, "width": 1184, "height": 120},
                     {"x": 48, "y": 612, "width": 1184, "height": 60}]
            page["_fixture_native_plates"] = [{"id": f"native-plate-{index}", "box": box,
                "fill": "#faf5e9", "opacity": 0.75} for index, box in enumerate(boxes)]
            page["render_contract"] = {
                "schema_version": 1, "canvas": {"width": 1280, "height": 720},
                "dataset_ids": [], "asset_ids": [],
                "structured_objects": [],
                "structured_scene": {"schema_version": 1, "canvas": {"width": 1280, "height": 720}, "shapes": [], "texts": []},
                "colors": {"paper": "#faf5e9", "ink": "#101820"},
                "text_layers": [{"id": "title", "text": title, "box": boxes[0], "font_size": 40},
                                {"id": "citations", "text": "Reference & <source>\nSecond line", "box": boxes[1], "font_size": 16}],
            }
        build_prepared_run(self.target, envelope)
        self.plan_files = {}
        for page in envelope["pages"]:
            request = self.target / "pages" / page["page_id"] / "page_request.json"
            clean = page["_fixture_clean_asset"]
            plan = {"schema_version": 1, "pipeline_contract": "full-page-text-v1",
                    "page_request_sha256": hashlib.sha256(request.read_bytes()).hexdigest(),
                    "source_image_hash": page["source_hash"], "font_decision": page["font"],
                    "render_contract": copy.deepcopy(page["render_contract"]),
                    "native_plates": copy.deepcopy(page["_fixture_native_plates"]),
                    "observations": {"model_visual_inventory": "Synthetic reference; independent clean background and native objects.",
                                     "geometry_and_typography": "Synthetic measured object plan; no actual model fidelity claim.",
                                     "font_substitutions": "Synthetic font; no substitution in this fixture."},
                    "independent_visuals": [{"id": "clean-background", "path": str(Path(clean["source"]).relative_to(self.root)),
                        "sha256": clean["hash"], "role": "text-free-background", "dimensions": {"width": 3840, "height": 2160},
                        "box": {"x": 0, "y": 0, "width": 1280, "height": 720},
                        "provenance": {"method": "independent-original-asset", "reference_image_hash": page["source_hash"],
                                       "source_hash": clean["hash"], "evidence_ref": "test:synthetic-clean-asset",
                                       "text_free_observation": "Synthetic independent solid background; contains no text."}}]}
            file = self.root / (page["page_id"] + "-object-plan.json")
            write_json(file, plan)
            self.plan_files[page["page_id"]] = file

    def claim(self, page="stable-0", owner="main", local=True):
        args = ["run", "dispatch", self.target, "--page", page, "--agent-id", owner,
                "--prompt-file", self.prompt(page)]
        result = self.cli(*args, *(["--local"] if local else []))
        self.assertEqual(result.returncode, 0, result.stderr)

    def reconstruct(self, page="stable-0", owner="main"):
        plan = getattr(self, "plan_files", {}).get(page)
        return self.cli("page", "reconstruct", self.target, "--page", page, "--agent-id", owner,
                        *(["--plan", plan] if plan else []))

    def prompt(self, page):
        prompt = self.target / "pages" / page / "worker-prompt.md"
        result = subprocess.run([
            sys.executable, "-B", str(SKILL / "scripts/build-page-worker-prompt.py"),
            str(self.target), "--page", page, "--out", str(prompt),
        ], capture_output=True, text=True, timeout=20)
        self.assertEqual(result.returncode, 0, result.stderr)
        return prompt

    def test_structured_geometry_values_and_native_connected_arrows(self):
        from unittest.mock import patch
        objects, scene = structured_example()
        original = build_prepared_run
        def prepare(target, data):
            data["pages"][0]["render_contract"].update({"structured_objects": objects, "structured_scene": scene})
            return original(target, data)
        with patch(__name__ + ".build_prepared_run", side_effect=prepare):
            self.prepare_renderable()
        self.claim()
        result = self.reconstruct()
        self.assertEqual(result.returncode, 0, result.stderr)
        manifest = read_json(self.target / "pages/stable-0/manifest.json")
        label = next(t for t in manifest["text_boxes"] if t["id"] == "read-label")
        self.assertEqual(label["box_px"], [276, 666, 648, 198])
        edge = next(s for s in manifest["shapes"] if s["id"] == "edge")
        self.assertEqual(edge["points_px"], [960, 765, 1320, 765])
        self.assertAlmostEqual(label["font_size"], 26 * 7.5 * 72 / 720)
        with zipfile.ZipFile(self.target / "pages/stable-0/page.pptx") as archive:
            slide = ET.fromstring(archive.read("ppt/slides/slide1.xml"))
        connector = slide.find(".//p:cxnSp", NS)
        self.assertIsNotNone(connector)
        self.assertEqual(connector.find(".//a:tailEnd", NS).get("type"), "triangle")
        endpoint_ids = {connector.find(".//a:stCxn", NS).get("id"), connector.find(".//a:endCxn", NS).get("id")}
        shape_ids = {s.get("id") for s in slide.findall(".//p:sp/p:nvSpPr/p:cNvPr", NS)}
        self.assertTrue(endpoint_ids.issubset(shape_ids))
        texts = [t.text for t in slide.findall(".//a:t", NS)]
        for value in ["读取源代码", "生成迁移方案", "待人工核验", "交付检查", "逐项保留"]:
            self.assertIn(value, texts)
        self.assertEqual(len(slide.findall(".//p:pic", NS)), 1)

    def test_single_page_claim_wait_record_rejection_and_reset(self):
        jobs = self.prepare()
        self.assertEqual(jobs["pages"][0]["status"], "pending")
        result = self.cli("run", "next", self.target, "--json")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(result.stdout)["stage"], "rebuild_page_locally")
        request = read_json(self.target / "pages/stable-0/page_request.json")
        self.assertEqual(request["source_size_px"], {"width": 3840, "height": 2160})
        self.assertNotIn(".editable-preparing-", json.dumps(request))
        self.assertEqual(request["source_image"], str(self.target / "pages/stable-0/source.png"))
        self.assertEqual((self.target / "pages/stable-0/source.png").read_bytes(), self.source.read_bytes())
        self.assertEqual(read_json(self.target / "notes_manifest.json")["notes"][0]["text"], "First\nSecond\nNext")
        prompt = self.prompt("stable-0")
        result = self.cli("run", "dispatch", self.target, "--page", "stable-0", "--agent-id", "main", "--prompt-file", prompt, "--local")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(self.cli("run", "next", self.target, "--json").stdout)["stage"], "wait")
        page = self.target / "pages/stable-0"
        write_json(page / "validation.json", {"passed": True, "issues": ["missing-exact-text"]})
        write_json(page / "page_result.json", {})
        result = self.cli("run", "record", self.target, "--page", "stable-0", "--agent-id", "main")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("blocking-editability", result.stderr)
        self.assertNotEqual(self.cli("run", "reset", self.target, "--page", "stable-0").returncode, 0)
        result = self.cli("run", "reset", self.target, "--page", "stable-0", "--agent-id", "main", "--confirm-lost")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(read_json(self.target / "page_jobs.json")["pages"][0]["status"], "pending")

    def test_multiple_pages_keep_identity_and_enforce_concurrency(self):
        jobs = self.prepare(7)
        self.assertEqual(find_page(jobs, "2")["page_id"], "stable-1")
        result = self.cli("run", "next", self.target, "--json")
        payload = json.loads(result.stdout)
        self.assertEqual(payload["stage"], "dispatch_pages")
        self.assertEqual(len(payload["suggested_pages"]), 6)
        prompt = self.prompt("stable-0")
        self.assertNotEqual(self.cli("run", "dispatch", self.target, "--page", "stable-0", "--agent-id", "main", "--prompt-file", prompt, "--local").returncode, 0)
        for index in range(6):
            result = self.cli("run", "dispatch", self.target, "--page", f"stable-{index}",
                              "--agent-id", f"synthetic-{index}", "--prompt-file", self.prompt(f"stable-{index}"))
            self.assertEqual(result.returncode, 0, result.stderr)
        result = self.cli("run", "dispatch", self.target, "--page", "stable-6",
                          "--agent-id", "synthetic-6", "--prompt-file", self.prompt("stable-6"))
        self.assertIn("no-dispatch-slots", result.stderr)
        self.assertNotEqual(self.cli("run", "finalize", self.target).returncode, 0)

    def test_copy_failure_does_not_publish_or_replace_run(self):
        envelope = self.envelope(2)
        envelope["pages"][1]["source_hash"] = "bad"
        with self.assertRaisesRegex(ValueError, "hash-mismatch"):
            build_prepared_run(self.target, envelope)
        self.assertFalse(self.target.exists())
        self.assertEqual(list(self.root.glob(".editable-preparing-*")), [])
        self.prepare()
        before = (self.target / "deck_manifest.json").read_bytes()
        with self.assertRaisesRegex(ValueError, "already-exists"):
            build_prepared_run(self.target, self.envelope())
        self.assertEqual((self.target / "deck_manifest.json").read_bytes(), before)

    def test_invalid_pixels_and_symlink_input_are_rejected(self):
        self.source.write_bytes(b"not-a-png")
        env = self.envelope()
        env["pages"][0]["source_hash"] = hashlib.sha256(self.source.read_bytes()).hexdigest()
        with self.assertRaises(Exception):
            build_prepared_run(self.target, env)
        self.assertFalse(self.target.exists())
        alias = self.root / "alias.png"
        alias.symlink_to(self.source)
        env["pages"][0]["source"] = str(alias)
        with self.assertRaisesRegex(ValueError, "hash-mismatch"):
            build_prepared_run(self.target, env)

    def test_native_candidate_objects_notes_and_pending_visual_gate(self):
        self.prepare_renderable()
        self.assertIn("editable-dispatch-required", self.reconstruct().stderr)
        self.claim()
        self.assertIn("editable-active-owner-required", self.reconstruct(owner="other").stderr)
        result = self.reconstruct()
        self.assertEqual(result.returncode, 0, result.stderr)
        report = json.loads(result.stdout)
        self.assertTrue(report["structural_passed"])
        self.assertFalse(report["passed"])
        page = self.target / "pages/stable-0"
        manifest = read_json(page / "manifest.json")
        self.assertFalse(manifest["fit_text"])
        self.assertEqual(manifest["text_boxes"][0]["box_px"], [144, 144, 3552, 360])
        self.assertAlmostEqual(manifest["text_boxes"][0]["font_size"], 30, places=2)
        with zipfile.ZipFile(page / "page.pptx") as archive:
            root = ET.fromstring(archive.read("ppt/slides/slide1.xml"))
            self.assertEqual(len(root.findall(".//p:pic", NS)), 1)
            texts = [s for s in root.findall(".//p:sp", NS) if s.findall(".//a:t", NS)]
            self.assertEqual(len(texts), 2)
            self.assertEqual(texts[0].find(".//a:rPr", NS).get("sz"), "3000")
            self.assertEqual(texts[0].find(".//a:off", NS).get("x"), "457189")
            self.assertIsNotNone(texts[0].find(".//a:noAutofit", NS))
            self.assertEqual(root.find(".//a:alpha", NS).get("val"), "75000")
            self.assertEqual([n.text for n in root.findall(".//a:t", NS)],
                             ["Synthetic stable-0", "Reference & <source>", "Second line"])
            self.assertEqual(archive.read("ppt/media/image1.png"), (page / manifest["images"][0]["path"]).read_bytes())
            self.assertNotEqual(archive.read("ppt/media/image1.png"), (page / "source.png").read_bytes())
            notes = ET.fromstring(archive.read("ppt/notesSlides/notesSlide1.xml"))
            self.assertEqual([n.text for n in notes.findall(".//a:t", NS)], ["First", "Second", "Next"])
        before = (page / "page.pptx").read_bytes()
        self.assertIn("editable-candidate-already-exists", self.reconstruct().stderr)
        self.assertEqual((page / "page.pptx").read_bytes(), before)
        validate = self.cli("page", "validate", page)
        self.assertNotEqual(validate.returncode, 0)
        self.assertTrue(json.loads(validate.stdout)["structural_passed"])
        self.assertNotEqual(self.cli("run", "record", self.target, "--page", "stable-0", "--agent-id", "main").returncode, 0)
        # A forged top-level success flag still cannot pass the independent validator.
        write_json(page / "validation.json", {"passed": True, "issues": []})
        recorded = self.cli("run", "record", self.target, "--page", "stable-0", "--agent-id", "main")
        self.assertNotEqual(recorded.returncode, 0)
        self.assertIn("native-render-and-visual-review-required", recorded.stderr)
        self.assertEqual(read_json(self.target / "page_jobs.json")["pages"][0]["status"], "dispatched")

    def test_manifest_package_and_asset_tampering_rejected(self):
        self.prepare_renderable()
        self.claim()
        self.assertEqual(self.reconstruct().returncode, 0)
        page = self.target / "pages/stable-0"
        manifest = read_json(page / "manifest.json")
        changed = {**manifest, "fit_text": True}
        write_json(page / "manifest.json", changed)
        with self.assertRaisesRegex(ValueError, "manifest-does-not-match"):
            inspect_candidate(self.target, "stable-0")
        write_json(page / "manifest.json", manifest)
        original = (page / "page.pptx").read_bytes()
        with zipfile.ZipFile(page / "page.pptx") as archive:
            parts = {name: archive.read(name) for name in archive.namelist()}
        parts["ppt/slides/slide1.xml"] = parts["ppt/slides/slide1.xml"].replace(b'sz="3000"', b'sz="2000"')
        with zipfile.ZipFile(page / "page.pptx", "w") as archive:
            for name, data in parts.items():
                archive.writestr(name, data)
        with self.assertRaisesRegex(ValueError, "package-content-mismatch"):
            inspect_candidate(self.target, "stable-0")
        (page / "page.pptx").write_bytes(original)
        (page / manifest["images"][0]["path"]).write_bytes((page / "source.png").read_bytes())
        with self.assertRaisesRegex(ValueError, "visual-hash-mismatch"):
            inspect_candidate(self.target, "stable-0")

    def test_request_changes_and_unsupported_contract_fail_without_outputs(self):
        self.prepare_renderable()
        page = self.target / "pages/stable-0"
        request_path = page / "page_request.json"
        original = request_path.read_bytes()
        request = read_json(request_path)
        request["structured_content"]["copy"]["title"] = "Altered"
        write_json(request_path, request)
        result = self.cli("run", "dispatch", self.target, "--page", "stable-0", "--agent-id", "main",
                          "--prompt-file", self.prompt("stable-0"), "--local")
        self.assertIn("page-request-changed-after-prepare", result.stderr)
        request_path.write_bytes(original)
        self.claim()
        request_path.write_bytes(original + b" ")
        self.assertIn("page-request-changed-after-prepare", self.reconstruct().stderr)
        self.assertFalse((page / "manifest.json").exists())

        request_path.write_bytes(original)
        # Unsupported inputs exercise the adapter directly, without forging dispatch.
        from ppt_agent_reconstruct import manifest_for
        from ppt_agent_object_plan import import_plan
        request = read_json(request_path)
        digest = hashlib.sha256(request_path.read_bytes()).hexdigest()
        import_plan(page, request, digest, self.plan_files["stable-0"])
        request["render_contract"]["dataset_ids"] = ["unsupported"]
        with self.assertRaisesRegex(ValueError, "semantic-drift:dataset_ids"):
            manifest_for(page, request, digest)
        request["render_contract"]["dataset_ids"] = []
        plan = read_json(page / "reconstruction-plan.json")
        plan["font_decision"]["hash"] = "changed"
        write_json(page / "reconstruction-plan.json", plan)
        with self.assertRaisesRegex(ValueError, "font-hash-mismatch"):
            manifest_for(page, request, digest)
        self.assertFalse((page / "manifest.json").exists())

    def test_full_model_page_requires_measured_plan_and_can_rebuild_without_any_raster(self):
        self.prepare_renderable()
        self.claim()
        page = self.target / "pages/stable-0"
        request = read_json(page / "page_request.json")
        self.assertEqual(request["model_image_role"], "visual-reference-only")
        self.assertEqual(request["approved_assets"], [])
        self.assertNotIn("plates", request["render_contract"])
        self.assertNotIn("plate_opacity", request["render_contract"])
        missing = self.cli("page", "reconstruct", self.target, "--page", "stable-0", "--agent-id", "main")
        self.assertIn("editable-object-reconstruction-plan-required", missing.stderr)
        self.assertFalse((page / "manifest.json").exists())
        plan = read_json(self.plan_files["stable-0"])
        plan["independent_visuals"] = []
        plan["native_plates"] = []
        plan["render_contract"]["text_layers"][0].update({"font_size": 48,
            "box": {"x": 100, "y": 80, "width": 1080, "height": 120}})
        write_json(self.plan_files["stable-0"], plan)
        rebuilt = self.reconstruct()
        self.assertEqual(rebuilt.returncode, 0, rebuilt.stderr)
        manifest = read_json(page / "manifest.json")
        self.assertEqual(manifest["text_boxes"][0]["box_px"], [300, 240, 3240, 360])
        self.assertEqual(manifest["text_boxes"][0]["font_size"], 36)
        self.assertEqual(manifest["images"], [])
        self.assertEqual(manifest["shapes"], [])
        self.assertTrue(manifest["background_strategy"]["model_page_is_reference_only"])
        with zipfile.ZipFile(page / "page.pptx") as archive:
            self.assertFalse(any(name.startswith("ppt/media/") for name in archive.namelist()))
        self.assertFalse(json.loads(rebuilt.stdout)["passed"])

    def test_object_plan_cannot_change_approved_copy_or_embed_reencoded_model_page(self):
        self.prepare_renderable()
        self.claim()
        plan_file = self.plan_files["stable-0"]
        plan = read_json(plan_file)
        for field in ("plates", "plate_opacity"):
            changed = copy.deepcopy(plan)
            changed["render_contract"][field] = [] if field == "plates" else 0.75
            write_json(plan_file, changed)
            self.assertIn("editable-object-plan-legacy-plates-forbidden", self.reconstruct().stderr)
        changed = copy.deepcopy(plan)
        changed.pop("native_plates")
        write_json(plan_file, changed)
        self.assertIn("editable-explicit-native-plates-required", self.reconstruct().stderr)
        changed = copy.deepcopy(plan)
        changed["native_plates"][0]["opacity"] = 2
        write_json(plan_file, changed)
        self.assertIn("editable-native-plate-style-invalid", self.reconstruct().stderr)
        changed = copy.deepcopy(plan)
        changed["render_contract"]["text_layers"][0]["text"] = "Unapproved 999"
        write_json(plan_file, changed)
        self.assertIn("editable-object-plan-exact-text-mismatch", self.reconstruct().stderr)
        changed = copy.deepcopy(plan)
        changed["source_image_hash"] = "b" * 64
        write_json(plan_file, changed)
        self.assertIn("editable-object-plan-stale-reference", self.reconstruct().stderr)
        reencoded = self.root / "reencoded.png"
        with Image.open(self.source) as original:
            original.save(reencoded, compress_level=1)
        self.assertNotEqual(hashlib.sha256(reencoded.read_bytes()).hexdigest(), self.source_hash)
        changed = copy.deepcopy(plan)
        changed["independent_visuals"][0].update({"path": "reencoded.png", "sha256": hashlib.sha256(reencoded.read_bytes()).hexdigest()})
        write_json(plan_file, changed)
        self.assertIn("editable-full-page-raster-forbidden", self.reconstruct().stderr)
        self.assertFalse((self.target / "pages/stable-0/manifest.json").exists())

    def test_legacy_prepared_run_cannot_start_new_reconstruction(self):
        self.prepare()
        self.claim()
        result = self.reconstruct()
        self.assertIn("editable-legacy-run-read-only-reprepare-required", result.stderr)
        self.assertFalse((self.target / "pages/stable-0/manifest.json").exists())

    def test_multi_page_manifests_rebuild_in_deck_order_without_final_acceptance(self):
        self.prepare_renderable(2)
        for index in (1, 0):
            page_id = f"stable-{index}"
            self.claim(page_id, f"synthetic-worker-{index}", local=False)
            result = self.reconstruct(page_id, f"synthetic-worker-{index}")
            self.assertEqual(result.returncode, 0, result.stderr)
        deck, entries, notes = page_entries_from_deck_manifest(self.target / "deck_manifest.json")
        out = self.root / "synthetic-unapproved.pptx"
        write_deck(deck, entries, out, notes)
        with zipfile.ZipFile(out) as archive:
            for index in (1, 2):
                root = ET.fromstring(archive.read(f"ppt/slides/slide{index}.xml"))
                self.assertEqual(root.find(".//a:t", NS).text, f"Synthetic stable-{index - 1}")
                self.assertIn(f"ppt/notesSlides/notesSlide{index}.xml", archive.namelist())
        self.assertNotEqual(self.cli("run", "finalize", self.target).returncode, 0)
        self.assertFalse((self.target / "editable-ppt-lock.json").exists())


if __name__ == "__main__":
    unittest.main()
