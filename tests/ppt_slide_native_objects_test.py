"""Actual native OOXML and Office exports from isolated technical fixtures.

Data is synthetic, photos may be an explicit local evidence input. No user
decisions or approvals are created and no production Run is modified.
"""
import hashlib
import copy
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import unittest
from unittest.mock import patch
import zipfile
from xml.etree import ElementTree as ET

from PIL import Image
import ppt_slide_runtime_test as fixtures
from deck_run_state import read_json
from ppt_agent_reconstruct import inspect_candidate, manifest_for
from ppt_agent_prepare import build_prepared_run
from build_pptx_from_manifest import write_deck


NS = {**fixtures.NS, "c": "http://schemas.openxmlformats.org/drawingml/2006/chart",
      "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
      "s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}


class NativeObjectsTests(unittest.TestCase):
    def setUp(self):
        self.fixture = fixtures.RuntimeTests()
        self.fixture.setUp()
        self.addCleanup(self.fixture.doCleanups)
        self.data_dir = self.fixture.root / "native-data"
        self.data_dir.mkdir()
        code = """
import fs from 'node:fs/promises';import path from 'node:path';import crypto from 'node:crypto';
import { createDataSceneFixture } from './tests/fixtures/data-scene.mjs';
import { pageStructuredScene } from './skills/_shared/scripts/page-data-scene.mjs';
import { renderStructuredScene } from './skills/_shared/scripts/structured-scene.mjs';
import { renderFinalLayers } from './skills/ppt-imagegen/scripts/final-compose.mjs';
const c=await createDataSceneFixture(process.argv[1]);
if(process.env.PPT_AGENT_NATIVE_PHOTO){
 const data=await fs.readFile(process.env.PPT_AGENT_NATIVE_PHOTO),hash=crypto.createHash('sha256').update(data).digest('hex');
 const file='materials/snapshots/real-photo-'+hash+'.jpg';await fs.writeFile(path.join(c.ctx.root,file),data);
 c.ctx.pack.inventory[0]={...c.ctx.pack.inventory[0],content_hash:hash,classification:'real-photo-local-test',credit_line:process.env.PPT_AGENT_NATIVE_PHOTO_CREDIT??'本地真实照片'};
 c.ctx.pack.snapshots[0]={...c.ctx.pack.snapshots[0],file,source_hash:hash,snapshot_hash:hash};
}
const {scene,issues}=await pageStructuredScene(c.ctx,c.page,c.system,c.rt);if(issues.length)throw Error(issues.join(','));
const text_layers=[{id:'title',text:'原生对象技术验证（合成数据）',font_size:26,box:{x:40,y:20,width:1180,height:40},overflow:false},
 {id:'body',text:'核对正文、数字与单位：零值和缺失值分别保留；以下仅为工程测试。',font_size:16,box:{x:40,y:61,width:1180,height:18},overflow:false},
 {id:'citations',text:'来源 [s]；数据仅为工程测试',font_size:16,box:{x:48,y:630,width:1184,height:40},overflow:false}];
const recipe={canvas:{width:1280,height:720},regions:text_layers.slice(0,-1).map(layer=>({...layer.box,region_id:layer.id})),dataset_ids:c.page.dataset_ids,asset_ids:c.page.asset_ids,structured_scene:scene,text_layers};
const visual=await c.rt.sharp({create:{width:3840,height:2160,channels:3,background:c.system.colors.paper}}).png().toBuffer();
await fs.writeFile(path.join(c.ctx.root,'visual.png'),visual);
const final=await renderFinalLayers(visual,recipe,c.system,.9,c.rt.sharp,c.rt.font_file,{root:c.ctx.root});
// Engineering-only source fixture: simulate a full model page with text/data.
// Production renderFinalLayers preserves Provider pixels without these overlays.
const fixture=await c.rt.sharp(visual).composite([{input:final.files.plates},{input:final.files.structured},{input:final.files.content}]).png().toBuffer();
await fs.writeFile(path.join(c.ctx.root,'source.png'),fixture);
const preview=await renderStructuredScene(scene,c.rt.sharp,c.system,c.rt.font_file,1,{root:c.ctx.root});
await fs.writeFile(path.join(c.ctx.root,'preview.png'),await c.rt.sharp(Buffer.from(preview.svg)).png().toBuffer());
console.log(JSON.stringify({scene,page:c.page,system:c.system,text_layers}));
"""
        result = subprocess.run(["node", "--input-type=module", "-e", code, str(self.data_dir)],
                                cwd=fixtures.ROOT, capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.data = json.loads(result.stdout)
        self.fixture.source = self.data_dir / "source.png"
        self.fixture.source_hash = hashlib.sha256(self.fixture.source.read_bytes()).hexdigest()
        def prepare(target, envelope):
            page = envelope["pages"][0]
            scene = self.data["scene"]
            page["_fixture_clean_asset"] = {"source": str(self.data_dir / "visual.png"),
                              "hash": hashlib.sha256((self.data_dir / "visual.png").read_bytes()).hexdigest(),
                              "role": "approved-text-free-visual-layer"}
            page["page_spec"].update(self.data["page"])
            page["page_spec"]["speaker"] = {"points": ["这是合成数据的原生对象技术验证。", "零值和缺失值分别保留，不等同于真实作品验收。"], "transition": "继续核查来源。"}
            contract = page["render_contract"]
            contract.update({"structured_objects": self.data["page"]["visual_plan"]["structured_objects"],
                             "structured_scene": scene, "dataset_ids": ["measures"], "asset_ids": ["photo"],
                             "text_layers": self.data["text_layers"],
                             "source_evidence": [{"source_id": "s", "label": "[1] 测试来源", "title": "工程验证来源",
                                 "location": "https://example.invalid/full/evidence?version=1", "claim_ids": ["c"],
                                 "dataset_ids": ["measures"], "asset_ids": ["photo"]}]})
            page["_fixture_native_plates"] = [{"id": f"native-plate-{index}", "box": layer["box"],
                "fill": contract["colors"]["paper"], "opacity": 0.75} for index, layer in enumerate(self.data["text_layers"])]
            page["pictures"] = [{**picture, "source": str(self.data_dir / picture["source_file"])} for picture in scene["pictures"]]
            return build_prepared_run(target, envelope)
        with patch.object(fixtures, "build_prepared_run", side_effect=prepare):
            self.fixture.prepare_renderable()
        self.fixture.claim()
        built = self.fixture.reconstruct()
        self.assertEqual(built.returncode, 0, built.stderr)
        self.page = self.fixture.target / "pages/stable-0"
        self.manifest = read_json(self.page / "manifest.json")

    def test_native_types_values_workbook_notes_and_picture_bytes(self):
        report = inspect_candidate(self.fixture.target, "stable-0")
        self.assertFalse(report["passed"])
        self.assertEqual((report["native_chart_objects"], report["native_table_objects"], report["independent_visual_objects"]), (2, 1, 2))
        with zipfile.ZipFile(self.page / "page.pptx") as package:
            slide = ET.fromstring(package.read("ppt/slides/slide1.xml"))
            self.assertEqual(len(slide.findall(".//c:chart", NS)), 2)
            self.assertEqual(len(slide.findall(".//a:tbl", NS)), 1)
            self.assertEqual(len(slide.findall(".//p:pic", NS)), 2)
            self.assertEqual(len(slide.findall(".//a:tbl/a:tr", NS)), 4)
            self.assertEqual([t.text for t in slide.findall(".//a:tbl//a:t", NS)], ["样本", "距离 (m)", "A", "0", "B", "12", "D", "24"])
            for index, kind in ((1, "lineChart"), (2, "barChart")):
                chart = ET.fromstring(package.read(f"ppt/charts/chart{index}.xml"))
                self.assertIsNotNone(chart.find(".//c:" + kind, NS))
                points = chart.findall(".//c:val/c:numRef/c:numCache/c:pt", NS)
                self.assertEqual([(p.get("idx"), p.find("c:v", NS).text) for p in points], [("0", "0"), ("1", "12"), ("3", "24")])
                with zipfile.ZipFile(io.BytesIO(package.read(f"ppt/embeddings/data{index}.xlsx"))) as workbook:
                    sheet = ET.fromstring(workbook.read("xl/worksheets/sheet1.xml"))
                    self.assertEqual(sheet.find(".//s:c[@r='B2']/s:v", NS).text, "0")
                    self.assertIsNone(sheet.find(".//s:c[@r='B4']", NS))
            self.assertIn("均值 = (0 + 12 + 24) / 3 = 12 m", [t.text for t in slide.findall(".//p:sp//a:t", NS)])
            notes = package.read("ppt/notesSlides/notesSlide1.xml").decode()
            for value in ("合成数据", "来源与证据映射", "https://example.invalid/full/evidence?version=1", "数据集：measures", "素材：photo"):
                self.assertIn(value, notes)
            photo_path = self.page / self.manifest["images"][1]["path"]
            self.assertEqual(package.read("ppt/media/image2.jpg"), photo_path.read_bytes())
        self.assertFalse((self.fixture.target / "editable-ppt-lock.json").exists())
        self.assertFalse((self.page / "visual-approval.json").exists())
        from ppt_agent_object_plan import validate_plan
        request = read_json(self.page / "page_request.json")
        digest = hashlib.sha256((self.page / "page_request.json").read_bytes()).hexdigest()
        for mutate in (
            lambda plan: plan["render_contract"]["structured_scene"]["tables"][0]["rows"][1].__setitem__(1, "999"),
            lambda plan: plan["render_contract"]["structured_scene"]["charts"][0]["series"][0]["values"].__setitem__(1, 999),
        ):
            changed = copy.deepcopy(read_json(self.page / "reconstruction-plan.json"))
            mutate(changed)
            with self.assertRaisesRegex(ValueError, "structured-content-mismatch"):
                validate_plan(changed, request, digest)
        # Each slide in a multi-page native deck references its own chart parts.
        out = self.fixture.root / "unapproved-native-deck.pptx"
        write_deck({"slide": self.manifest["slide"]}, [{"manifest": self.manifest, "manifest_path": self.page / "manifest.json"}] * 2, out, [])
        with zipfile.ZipFile(out) as package:
            self.assertIn("ppt/charts/chart4.xml", package.namelist())
            self.assertIn(b"../charts/chart3.xml", package.read("ppt/slides/_rels/slide2.xml.rels"))
        photo_path.write_bytes(b"changed")
        with self.assertRaisesRegex(ValueError, "picture-hash-mismatch"):
            manifest_for(self.page, read_json(self.page / "page_request.json"), hashlib.sha256((self.page / "page_request.json").read_bytes()).hexdigest())

    @unittest.skipUnless(os.environ.get("PPT_AGENT_TEST_OFFICE_RENDER") == "1", "Explicit real Office test opt-in required")
    def test_real_office_render_and_4k_export_remain_unapproved(self):
        from ppt_agent_render import render_page, inspect_render
        from office_render import raster_pdf
        rendered = render_page(self.fixture.target, "stable-0", "main")
        self.assertEqual(rendered["issues"], [])
        _, output, receipt, _ = inspect_render(self.fixture.target, "stable-0")
        self.assertTrue(receipt["basis"]["synthetic"])
        png = raster_pdf(output / "page.pdf", receipt["basis"]["renderer"], self.data_dir, dimensions=(3840, 2160))
        with Image.open(png) as decoded:
            self.assertEqual(decoded.size, (3840, 2160))
        self.assertNotEqual(hashlib.sha256(png.read_bytes()).hexdigest(), self.fixture.source_hash)
        if os.environ.get("PPT_AGENT_NATIVE_EVIDENCE"):
            evidence = Path(os.environ["PPT_AGENT_NATIVE_EVIDENCE"])
            evidence.mkdir(parents=True, exist_ok=False)
            for source, name in ((self.page / "page.pptx", "native-objects.pptx"), (output / "page.pdf", "native-objects.pdf"),
                                 (png, "native-objects-4k.png"), (output / "render.png", "office-preview.png"),
                                 (self.data_dir / "preview.png", "flow05-preview.png"), (self.fixture.source, "flow06-source.png"),
                                 (self.page / "manifest.json", "manifest.json"), (output / "receipt.json", "office-receipt.json"),
                                 (self.page / "reconstruction-plan.json", "reconstruction-plan.json"),
                                 (output / "source.png", "source.png"), (output / "render.png", "render.png"),
                                 (output / "review.html", "review.html"), (output / "page.pdf", "page.pdf")):
                shutil.copyfile(source, evidence / name)
            (evidence / "speaker-notes.txt").write_text(self.manifest["speaker_notes"], encoding="utf8")
            (evidence / "evidence-scope.json").write_text(json.dumps({"synthetic_inputs": True,
                "provider_requests": 0, "user_approval": False, "powerpoint_verified": False,
                "source": "locally composed engineering fixture representing a full model page",
                "render": "actual LibreOffice PPTX to PDF to Poppler",
                "includes": ["Chinese title", "body", "numbers", "citations", "tables", "native line/bar charts", "formula", "independent picture"]},
                ensure_ascii=False, indent=2), encoding="utf8")
        self.assertFalse((self.page / "visual-approval.json").exists())


if __name__ == "__main__":
    unittest.main()
