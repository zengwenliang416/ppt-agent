"""Font-policy / OOXML tests; no installed Microsoft font or model fidelity claim."""
import hashlib
import os
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "skills/ppt-slide/cli/editppt/runtime"))
from build_pptx_from_manifest import text_box_xml, write_pptx
from ppt_agent_object_plan import validate_font, validate_typography_font
from native_data_objects import table_xml

NS = {"a": "http://schemas.openxmlformats.org/drawingml/2006/main"}


class TypographyTests(unittest.TestCase):
    def test_actual_font_file_cannot_be_relabelled(self):
        file = Path(os.environ.get("PPT_AGENT_TEST_FONT", "/System/Library/Fonts/Supplemental/Arial Unicode.ttf"))
        font = {"family": "Arial Unicode MS", "path": str(file), "hash": hashlib.sha256(file.read_bytes()).hexdigest()}
        self.assertEqual(validate_font(font), font)
        with self.assertRaisesRegex(ValueError, "family-file-mismatch"):
            validate_font({**font, "family": "Microsoft YaHei"})
        policy = {"chinese_family": "Microsoft YaHei", "latin_family": "SimHei"}
        with self.assertRaisesRegex(ValueError, "explicit-font-substitution-required"):
            validate_typography_font(font, policy)
        validate_typography_font({**font, "substitution_reason": "测试明确选择本机 Arial Unicode MS"}, policy)

    def test_text_and_theme_write_both_scripts(self):
        text = {"text": "中文 English 72", "left": 1, "top": 1, "width": 6, "height": 1,
                "font": "Microsoft YaHei", "latin_font": "SimHei", "font_size": 24}
        with tempfile.TemporaryDirectory(prefix="ppt-typography-ooxml-") as directory:
            file = Path(directory) / "test.pptx"
            write_pptx({"text_boxes": [text], "images": [], "shapes": [],
                        "theme_fonts": {"chinese_family": "Microsoft YaHei", "latin_family": "SimHei"}},
                       file, Path(directory) / "manifest.json")
            with zipfile.ZipFile(file) as archive:
                for member in ("ppt/slides/slide1.xml", "ppt/theme/theme1.xml"):
                    tree = ET.fromstring(archive.read(member))
                    self.assertEqual({node.attrib["typeface"] for node in tree.findall(".//a:latin", NS)}, {"SimHei"})
                    self.assertEqual({node.attrib["typeface"] for node in tree.findall(".//a:ea", NS)}, {"Microsoft YaHei"})
                self.assertFalse(any("font" in name.lower() and name.endswith((".ttf", ".odttf")) for name in archive.namelist()))

    def test_native_table_preserves_script_assignment(self):
        item = {"id": "table", "font": "Microsoft YaHei", "latin_font": "SimHei", "font_size": 18,
                "column_widths": [2], "rows": [["中文 English"]], "row_heights": [1],
                "cell_margin": 0.1, "stroke": "#000000", "color": "#000000",
                "header_fill": "#FFFFFF", "fill": "#FFFFFF", "left": 0, "top": 0, "width": 2, "height": 1}
        xml = table_xml(1, item)
        self.assertIn('<a:latin typeface="SimHei"/>', xml)
        self.assertIn('<a:ea typeface="Microsoft YaHei"/>', xml)


if __name__ == "__main__":
    unittest.main()
