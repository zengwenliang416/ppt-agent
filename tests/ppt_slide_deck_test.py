"""Internal synthetic envelopes, real multi-page Office rendering, fake decisions."""
from copy import deepcopy
from datetime import datetime, timezone
from pathlib import Path
import json
import os
import shutil
import unittest
from unittest.mock import patch

import ppt_slide_runtime_test as fixtures
from ppt_agent_prepare import build_prepared_run
from ppt_agent_render import render_page, inspect_render
from ppt_agent_visual_review import approve_page, PAGE_CHECKS
from ppt_agent_deck import operate, DECK_CHECKS
from deck_run_state import read_json, write_json
from office_render import fingerprint
from PIL import Image


class DeckTests(unittest.TestCase):
    def setUp(self):
        self.fixture = fixtures.RuntimeTests()
        self.fixture.setUp()
        self.addCleanup(self.fixture.doCleanups)
        self.run = self.fixture.target
        def capture(target, data):
            data["provenance"] = {"evidence": "synthetic-internal-only-not-live-upstream"}
            data["upstream_lock_hashes"] = {"final_image_lock": "a" * 64, "layout_lock": "b" * 64, "render_plan": "c" * 64}
            for page in data["pages"]:
                page["selected_version"] = {"evidence": "synthetic-internal-only"}
            self.envelope = deepcopy(data)
            return build_prepared_run(target, data)
        with patch.object(fixtures, "build_prepared_run", side_effect=capture):
            self.fixture.prepare_renderable(2)
        for index in (1, 0):
            id, agent = f"stable-{index}", f"synthetic-{index}"
            self.fixture.claim(id, agent, local=False)
            rebuilt = self.fixture.reconstruct(id, agent)
            self.assertEqual(rebuilt.returncode, 0, rebuilt.stderr)
            render_page(self.run, id, agent)
            receipt = inspect_render(self.run, id)[2]
            decision = {**self.decision_base("editable-page"), "approve_editable_page": True,
                        "page_id": id, "render_id": receipt["render_id"], "review_hash": fingerprint(receipt),
                        "checks": self.checks(PAGE_CHECKS)}
            approve_page(self.run, id, decision)
            result = self.fixture.cli("run", "record", self.run, "--page", id, "--agent-id", agent)
            self.assertEqual(result.returncode, 0, result.stderr)

    def checks(self, names):
        return {name: {"result": "pass", "evidence_ref": "synthetic:test-not-human-acceptance"} for name in names}

    def decision_base(self, scope):
        return {"approved_by": "user", "scope": scope, "decision": "approve",
                "approved_at": datetime.now(timezone.utc).isoformat(), "user_message_ref": "synthetic:test-only",
                "accept_powerpoint_unverified": True}

    def act(self, action, decision=None, envelope=None):
        return operate(self.run, action, {"envelope": envelope or self.envelope, "decision": decision})

    def test_assemble_review_lock_revalidate_recovery_and_tampering(self):
        built = self.act("finalize")
        self.assertEqual(built["issues"], [])
        self.assertFalse(built["editable_ppt_locked"])
        self.assertFalse((self.run / "editable-ppt-lock.json").exists())
        output = Path(built["output"])
        receipt = read_json(output.parent / "receipt.json")
        self.assertEqual(len(receipt["image_exports"]), 2)
        for image_export in receipt["image_exports"]:
            self.assertEqual(image_export["quality"], "PPTX_RENDERED_4K")
            self.assertEqual(image_export["pptx_sha256"], receipt["files"]["deck.editable.pptx"])
            self.assertEqual(image_export["pdf_sha256"], receipt["files"]["deck.pdf"])
            with Image.open(output.parent / image_export["file"]) as decoded:
                self.assertEqual(decoded.size, (3840, 2160))
            self.assertNotEqual(image_export["output_sha256"], receipt["files"]["pages/" + image_export["page_id"] + "/source.png"])
        evidence = os.environ.get("PPT_AGENT_STRUCTURED_EVIDENCE")
        if evidence:
            target = Path(evidence + "-4k")
            self.assertFalse(target.exists())
            shutil.copytree(output.parent, target)
            write_json(target / "evidence.json", {"synthetic_inputs": True, "user_approved": False,
                       "purpose": "editable-pptx-office-pdf-direct-4k-raster-validation",
                       "deck_id": built["deck_id"], "dimensions": [3840, 2160]})
        before = output.read_bytes()
        with patch("ppt_agent_deck.export_page", side_effect=AssertionError("must reuse")):
            self.assertEqual(self.act("finalize")["deck_id"], built["deck_id"])
        self.assertEqual(output.read_bytes(), before)
        with self.assertRaisesRegex(ValueError, "user-approval-required"):
            self.act("validate")
        approval = {**self.decision_base("editable-deck"), "approve_editable_deck": True,
                    "deck_id": built["deck_id"], "deck_hash": built["deck_hash"], "review_hash": built["review_hash"],
                    "checks": self.checks(DECK_CHECKS)}
        with self.assertRaisesRegex(ValueError, "observations-required"):
            self.act("approve", {**approval, "checks": {}})
        with self.assertRaisesRegex(ValueError, "stale-editable-deck-decision"):
            self.act("approve", {**approval, "deck_hash": "bad"})
        locked = self.act("approve", approval)
        self.assertTrue(locked["editable_ppt_locked"])
        self.assertTrue(self.act("validate")["valid"])
        self.assertEqual(read_json(self.run / "page_jobs.json")["run_status"], "complete")
        # Simulate interrupted status publication after the immutable lock.
        state = read_json(self.run / "run_state.json")
        state.update({"status": "editable_deck_review", "editable_ppt_locked": False})
        write_json(self.run / "run_state.json", state)
        self.assertEqual(self.act("approve", approval)["lock_hash"], locked["lock_hash"])
        self.assertTrue(read_json(self.run / "run_state.json")["editable_ppt_locked"])
        for file in ("deck.editable.pptx", "deck.pdf", "pages/stable-0/render.png", "pages/stable-0/render-4k.png", "review.html"):
            artifact = output.parent / file
            original = artifact.read_bytes()
            artifact.write_bytes(original + b"changed")
            with self.assertRaisesRegex(ValueError, "artifact-changed"):
                self.act("validate")
            artifact.write_bytes(original)
        lock = read_json(self.run / "editable-ppt-lock.json")
        history = self.run / "approvals" / (fingerprint(lock) + ".json")
        write_json(history, {"changed": True})
        with self.assertRaisesRegex(ValueError, "lock-history-changed"):
            self.act("validate")

    def test_live_content_order_notes_and_record_drift_rejected_before_build(self):
        changed = deepcopy(self.envelope)
        changed["pages"][0]["page_spec"]["copy"]["title"] = "changed upstream"
        with self.assertRaisesRegex(ValueError, "does-not-match-live-upstream"):
            self.act("finalize", envelope=changed)
        changed = deepcopy(self.envelope)
        changed["pages"].reverse()
        with self.assertRaisesRegex(ValueError, "upstream-or-order-changed"):
            self.act("finalize", envelope=changed)
        notes_file = self.run / "notes_manifest.json"
        original = notes_file.read_bytes()
        notes = read_json(notes_file)
        notes["notes"][0]["text"] = "changed notes"
        write_json(notes_file, notes)
        with self.assertRaisesRegex(ValueError, "notes-changed"):
            self.act("finalize")
        notes_file.write_bytes(original)
        jobs = read_json(self.run / "page_jobs.json")
        del jobs["pages"][0]["result"]["hashes"]["render_receipt"]
        write_json(self.run / "page_jobs.json", jobs)
        with self.assertRaisesRegex(ValueError, "record-incomplete"):
            self.act("finalize")
        self.assertFalse((self.run / "final/deck-selection.json").exists())


if __name__ == "__main__":
    unittest.main()
