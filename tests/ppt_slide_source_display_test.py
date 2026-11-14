"""Synthetic source-display contracts exercised through the real native builder."""
import copy
import os
import unittest
import zipfile
from unittest.mock import patch

import ppt_slide_runtime_test as fixtures
from ppt_agent_reconstruct import manifest_for
from ppt_agent_render import render_page, inspect_render
from office_render import execute, tool


class SourceDisplayTests(unittest.TestCase):
    def setUp(self):
        self.fixture = fixtures.RuntimeTests()
        self.fixture.setUp()
        self.addCleanup(self.fixture.doCleanups)

    def prepare(self, mode="hide", evidence_only=False):
        original = fixtures.build_prepared_run

        def build(target, envelope):
            page = envelope["pages"][0]
            contract = page["render_contract"]
            if mode is not None:
                contract["source_display"] = mode
            page["composition_recipe"]["regions"] = [{"region_id": "title"}]
            if mode == "hide":
                contract["text_layers"] = contract["text_layers"][:-1]
                page["_fixture_native_plates"] = page["_fixture_native_plates"][:1]
            contract["source_evidence"] = [{"source_id": "s1", "label": "[1]", "title": "Internal evidence",
                "location": "https://example.test/evidence", "claim_ids": ["c1"], "dataset_ids": ["d1"]}]
            contract["structured_scene"]["texts"] = [{"id": "semantic-source", "role": "source",
                "text": "Source voltage is 12 V; caption explains the measurement",
                "box": {"x": 48, "y": 210, "width": 1100, "height": 40}, "font_size": 18, "color": "#101820"}]
            contract["evidence_scene"] = copy.deepcopy(contract["structured_scene"])
            if evidence_only:
                page["page_spec"]["dataset_ids"] = contract["dataset_ids"] = ["d1"]
                page["page_spec"]["asset_ids"] = contract["asset_ids"] = ["a1"]
                contract["evidence_scene"]["data_bindings"] = [{"object_id": "hidden-source-chart", "kind": "dataset", "dataset_id": "d1"}]
                contract["evidence_scene"]["pictures"] = [{"id": "hidden-source-photo", "asset_id": "a1", "credit": "Internal photo credit"}]
            original(target, envelope)

        with patch.object(fixtures, "build_prepared_run", build):
            self.fixture.prepare_renderable()
        self.fixture.claim()
        return self.fixture.target / "pages/stable-0"

    def test_hidden_sources_do_not_return_in_native_slide_but_notes_keep_evidence(self):
        page = self.prepare(evidence_only=True)
        result = self.fixture.reconstruct()
        self.assertEqual(result.returncode, 0, result.stderr)
        manifest = fixtures.read_json(page / "manifest.json")
        self.assertEqual(manifest["source_display"], "hide")
        self.assertEqual([item["id"] for item in manifest["text_boxes"]], ["title", "semantic-source"])
        self.assertEqual(manifest["images"], [item for item in manifest["images"] if item["id"] == "clean-background"])
        self.assertEqual(manifest["evidence_scene"]["pictures"][0]["credit"], "Internal photo credit")
        with zipfile.ZipFile(page / "page.pptx") as archive:
            slide = archive.read("ppt/slides/slide1.xml").decode()
            notes = archive.read("ppt/notesSlides/notesSlide1.xml").decode()
        self.assertNotIn("Reference &amp;", slide)
        self.assertNotIn("Internal evidence", slide)
        self.assertIn("Source voltage is 12 V", slide)
        self.assertIn("caption explains the measurement", slide)
        self.assertIn("Internal evidence", notes)
        self.assertIn("https://example.test/evidence", notes)
        self.assertIn("d1", notes)

    def test_missing_policy_keeps_citations(self):
        page = self.prepare(mode=None)
        result = self.fixture.reconstruct()
        self.assertEqual(result.returncode, 0, result.stderr)
        manifest = fixtures.read_json(page / "manifest.json")
        self.assertEqual(manifest["source_display"], "show")
        self.assertIn("citations", [item["id"] for item in manifest["text_boxes"]])

    def test_explicit_show_keeps_citations_and_source_evidence(self):
        page = self.prepare(mode="show")
        result = self.fixture.reconstruct()
        self.assertEqual(result.returncode, 0, result.stderr)
        manifest = fixtures.read_json(page / "manifest.json")
        self.assertEqual(manifest["source_display"], "show")
        self.assertIn("citations", [item["id"] for item in manifest["text_boxes"]])
        self.assertEqual(manifest["source_evidence"][0]["source_id"], "s1")

    def test_hidden_contract_requires_exact_region_sequence(self):
        page = self.prepare()
        result = self.fixture.reconstruct()
        self.assertEqual(result.returncode, 0, result.stderr)
        request = fixtures.read_json(page / "page_request.json")
        digest = fixtures.read_json(page / "manifest.json")["page_request_sha256"]
        for regions in ([], [{"region_id": "different"}], [{"region_id": "title"}, {"region_id": "citations"}]):
            with self.subTest(regions=regions):
                changed = copy.deepcopy(request)
                changed["composition_recipe"]["regions"] = regions
                with self.assertRaisesRegex(ValueError, "editable-invalid-content-sequence"):
                    manifest_for(page, changed, digest)
        changed = copy.deepcopy(request)
        changed["composition_recipe"].pop("regions")
        with self.assertRaisesRegex(ValueError, "editable-invalid-content-sequence"):
            manifest_for(page, changed, digest)

    @unittest.skipUnless(os.environ.get("PPT_AGENT_TEST_OFFICE_RENDER") == "1", "Explicit real Office renderer opt-in required")
    def test_real_office_hidden_sources_stay_out_of_pdf_and_semantic_caption_survives(self):
        page = self.prepare(evidence_only=True)
        built = self.fixture.reconstruct()
        self.assertEqual(built.returncode, 0, built.stderr)
        result = render_page(self.fixture.target, "stable-0", "main")
        self.assertEqual(result["issues"], [])
        _, output, receipt, _ = inspect_render(self.fixture.target, "stable-0")
        text = execute([tool(receipt["basis"]["renderer"], "pdftotext"), "-enc", "UTF-8", output / "page.pdf", "-"])
        self.assertIn("Source voltage is 12 V", text)
        self.assertIn("caption explains the measurement", text)
        for hidden in ("Reference &", "Second line", "Internal evidence", "https://example.test/evidence", "Internal photo credit"):
            self.assertNotIn(hidden, text)
        self.assertIn("Internal evidence", fixtures.read_json(page / "manifest.json")["speaker_notes"])
        self.assertFalse(receipt["visual_approved"])

    def test_plan_cannot_resurrect_sources_change_policy_or_drop_internal_evidence(self):
        page = self.prepare()
        file = self.fixture.plan_files["stable-0"]
        original = fixtures.read_json(file)
        changes = [
            (lambda c: c.update(source_display="show"), "semantic-drift:source_display"),
            (lambda c: c.pop("source_display"), "semantic-drift:source_display"),
            (lambda c: c["text_layers"].append({**c["text_layers"][0], "id": "citations", "text": "Resurrected source"}), "exact-text-mismatch"),
            (lambda c: c["structured_scene"]["texts"].append({**c["structured_scene"]["texts"][0], "id": "credit", "text": "Resurrected credit"}), "structured-content-mismatch"),
            (lambda c: c.update(source_evidence=[]), "semantic-drift:source_evidence"),
            (lambda c: c.update(evidence_scene={}), "semantic-drift:evidence_scene"),
        ]
        for change, reason in changes:
            with self.subTest(reason=reason):
                changed = copy.deepcopy(original)
                change(changed["render_contract"])
                fixtures.write_json(file, changed)
                self.assertIn(reason, self.fixture.reconstruct().stderr)
        self.assertFalse((page / "manifest.json").exists())


if __name__ == "__main__":
    unittest.main()
