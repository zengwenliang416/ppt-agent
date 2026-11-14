"""Isolated LibreOffice/Poppler rendering; never a simulated slide preview."""
import hashlib
import fcntl
import tempfile
import time
import stat
from contextlib import contextmanager
import json
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import struct
import unicodedata
from collections import Counter
from xml.etree import ElementTree as ET

from PIL import Image

from deck_run_state import sha256_file
from ppt_agent_reconstruct import require


def fingerprint(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False,
                                     separators=(",", ":"), allow_nan=False).encode()).hexdigest()


def execute(argv, timeout=120):
    process = subprocess.Popen([str(arg) for arg in argv], stdout=subprocess.PIPE,
                               stderr=subprocess.PIPE, start_new_session=True)
    try:
        stdout, stderr = process.communicate(timeout=timeout)
    except subprocess.TimeoutExpired:
        # Only terminate the process group started for this isolated conversion.
        try:
            os.killpg(process.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        process.communicate()
        raise ValueError("office-render-timeout") from None
    except BaseException:
        # Cancellation of the Python worker must not leave its separately
        # sessioned Office child alive after the conversion slot is released.
        try:
            os.killpg(process.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        process.communicate()
        raise
    require(process.returncode == 0, "office-render-command-failed")
    return (stdout + stderr).decode("utf-8", errors="replace")


def renderer_config():
    tools = {}
    for name in ("soffice", "pdftoppm", "pdftotext", "pdffonts", "pdfinfo"):
        found = shutil.which(name)
        require(found is not None, "office-render-tool-required:" + name)
        binary = Path(found).resolve()
        version = execute([binary, "--version" if name == "soffice" else "-v"], timeout=20).strip()
        require(("LibreOffice" if name == "soffice" else name) in version, "office-render-unsupported-tool")
        tools[name] = {"path": str(binary), "sha256": sha256_file(binary), "version": version[:1000]}
    core = Path(tools["soffice"]["path"]).with_name("soffice.bin")
    if core.is_file():
        tools["soffice"]["core_sha256"] = sha256_file(core)
    return {"engine": "libreoffice-impress", "powerpoint_verified": False,
            "dpi": 144, "preview_dimensions": [1920, 1080], "export_dimensions": [3840, 2160],
            "raster_policy": "poppler-direct-pdf-raster-at-exact-pixel-dimensions",
            "tools": tools, "adapter_sha256": sha256_file(__file__)}


def tool(config, name):
    return config["tools"][name]["path"]


def compact(text):
    return re.sub(r"\s+", "", unicodedata.normalize("NFKC", text))


def font_key(text):
    # PDF subset prefixes are transport metadata. Keep non-Latin family names
    # rather than collapsing every Chinese name into the same empty key.
    text = re.sub(r"^[A-Z]{6}\+", "", text)
    text = {"微软雅黑": "Microsoft YaHei", "黑体": "SimHei"}.get(text, text)
    return "".join(char for char in text.casefold() if char.isalnum())


def font_file_aliases(file):
    """Name-table aliases of the selected file's first face, not PDF evidence.

    The object-plan validator already checks the family/file/hash. PDF exporters
    commonly emit a PostScript name (TimesNewRomanPSMT) instead of its UI family.
    Read those names from the same actual file instead of guessing suffixes.
    """
    data = Path(file).read_bytes()
    def number(offset, size=2):
        require(offset >= 0 and offset + size <= len(data), "office-font-metadata-invalid")
        return struct.unpack_from(">H" if size == 2 else ">I", data, offset)[0]
    offset = number(12, 4) if data[:4] == b"ttcf" else 0
    names = set()
    for index in range(number(offset + 4)):
        table = offset + 12 + index * 16
        if data[table:table + 4] != b"name":
            continue
        start = number(table + 8, 4)
        strings = start + number(start + 4)
        for record in range(number(start + 2)):
            entry = start + 6 + record * 12
            if number(entry + 6) not in (1, 4, 6, 16):
                continue
            platform, length, position = number(entry), number(entry + 8), strings + number(entry + 10)
            require(position >= 0 and position + length <= len(data), "office-font-metadata-invalid")
            if platform not in (0, 1, 3):
                continue
            name = data[position:position + length].decode("mac_roman" if platform == 1 else "utf-16-be")
            if name.strip():
                names.add(font_key(name))
    require(names, "office-font-metadata-required")
    return names


def text_scripts(text):
    scripts = set()
    for char in str(text):
        if char.isspace() or unicodedata.category(char).startswith("C"):
            continue
        # DrawingML ea covers Chinese/Japanese/Korean and their full-width
        # punctuation. English, ASCII digits and punctuation use the Latin face.
        scripts.add("chinese" if unicodedata.east_asian_width(char) in {"W", "F"} else "latin")
    return scripts


def expected_font_usage(manifest):
    """Expected families for text that is actually present, by script.

    This does not assert a PDF glyph used that family. analyze_pdf compares the
    separate observed pdffonts inventory and states its page-level limitation.
    """
    usage, aliases_by_file = {}, {}
    def add(item, text):
        for script in text_scripts(text):
            family = item.get("latin_font", item["font"]) if script == "latin" else item["font"]
            file = item.get("latin_preview_font", item.get("preview_font")) if script == "latin" else item.get("preview_font")
            aliases = {font_key(family)}
            if file:
                if file not in aliases_by_file:
                    aliases_by_file[file] = font_file_aliases(file)
                aliases.update(aliases_by_file[file])
            key = (family, tuple(sorted(aliases)))
            value = usage.setdefault(key, {"family": family, "aliases": sorted(aliases), "scripts": set()})
            value["scripts"].add(script)

    for item in manifest.get("text_boxes", []):
        if item.get("paragraphs"):
            for paragraph in item["paragraphs"]:
                if isinstance(paragraph, str):
                    add(item, paragraph)
                else:
                    for run in paragraph.get("runs", [{"text": paragraph.get("text", "")} ]):
                        add({**item, **run}, run.get("text", ""))
        elif item.get("runs"):
            for run in item["runs"]:
                add({**item, **run}, run.get("text", ""))
        else:
            add(item, item.get("text", ""))
    for item in manifest.get("tables", []):
        for row in item.get("rows", []):
            for cell in row:
                add(item, cell)
    object_text = {item["id"]: item["texts"] for item in manifest.get("pdf_text_regions", [])}
    for item in manifest.get("charts", []):
        # These are the exact visible labels/ticks already used by the semantic
        # PDF audit; unused series names and hidden labels must not add fonts.
        if item["id"] in object_text:
            values = object_text[item["id"]]
        else:
            axis = item["category_axis"]
            values = [axis["labels"][i] for i in axis.get("tick_indices", range(len(axis["labels"])))]
            values += [format(value, ".12g") for value in item["value_axis"]["tick_values"]]
        for value in values:
            add(item, value)
    return [{**value, "scripts": sorted(value["scripts"])} for value in usage.values()]


def analyze_pdf(pdf, manifest, config, directory, page_index=1, page_count=1):
    info = execute([tool(config, "pdfinfo"), pdf])
    pages = re.search(r"^Pages:\s+(\d+)", info, re.M)
    require(pages is not None and int(pages[1]) == page_count and 1 <= page_index <= page_count,
            "office-render-page-count-mismatch")
    bbox_path = Path(directory) / "text.html"
    execute([tool(config, "pdftotext"), "-f", str(page_index), "-l", str(page_index), "-bbox-layout", "-enc", "UTF-8", pdf, bbox_path])
    tree = ET.parse(bbox_path)
    pdf_page = next((node for node in tree.iter() if node.tag.endswith("}page")), None)
    require(pdf_page is not None, "office-render-pdf-text-required")
    width, height = float(pdf_page.attrib["width"]), float(pdf_page.attrib["height"])
    require(abs(width - manifest["slide"]["width"] * 72) <= 0.2 and
            abs(height - manifest["slide"]["height"] * 72) <= 0.2, "office-render-page-size-mismatch")
    words = [{"text": "".join(node.itertext()), "box": [float(node.attrib[k]) for k in ("xMin", "yMin", "xMax", "yMax")]}
             for node in pdf_page.iter() if node.tag.endswith("}word")]
    content = manifest["content_box"]
    regions = []
    for item in manifest["text_boxes"]:
        x, y, w, h = item["box_px"]
        left = (content["left"] + x / 3840 * content["width"]) * 72
        top = (content["top"] + y / 2160 * content["height"]) * 72
        regions.append({"id": item["id"], "text": item["text"],
                        "box": [left, top, left + w / 3840 * content["width"] * 72,
                                top + h / 2160 * content["height"] * 72]})
    issues, assigned = [], set()
    for region in regions:
        x, y, right, bottom = region["box"]
        # Poppler reports the font's typographic ascent/descent, not painted ink.
        # Use vertical centers for region assignment; glyph-edge fit is a required
        # human observation, not an automated claim from these metric boxes.
        indices = [i for i, word in enumerate(words) if x - 1 <= word["box"][0] and
                   y <= (word["box"][1] + word["box"][3]) / 2 <= bottom and word["box"][2] <= right + 1]
        if compact("".join(words[i]["text"] for i in indices)) != compact(region["text"]):
            issues.append("rendered-text-or-wrap-mismatch:" + region["id"])
        assigned.update(indices)
    # Native chart/table text belongs to its semantic object, not to separately
    # duplicated text boxes. These regions originate in the shared scene.
    object_regions = manifest.get("pdf_text_regions", [])
    for region in object_regions:
        x, y, w, h = region["box_px"]
        left = (content["left"] + x / 3840 * content["width"]) * 72
        top = (content["top"] + y / 2160 * content["height"]) * 72
        right, bottom = left + w / 3840 * content["width"] * 72, top + h / 2160 * content["height"] * 72
        indices = [i for i, word in enumerate(words) if left - 1 <= word["box"][0] and
                   top <= (word["box"][1] + word["box"][3]) / 2 <= bottom and word["box"][2] <= right + 1]
        actual = compact("".join(words[i]["text"] for i in indices))
        required = [compact(value) for value in region["texts"] if str(value).strip()]
        # Cell/label order in PDF extraction differs across Office versions.
        # Check every required string and multiplicity within this object.
        numeric_words = [compact(words[i]["text"]) for i in indices]
        def count_value(value):
            if re.fullmatch(r"[-+−]?\d+(?:[.,]\d+)*(?:%|‰)?", value):
                return numeric_words.count(value)
            return actual.count(value)
        if any(count_value(value) < count for value, count in Counter(required).items()):
            issues.append("rendered-native-object-text-mismatch:" + region["id"])
        assigned.update(indices)
    if len(assigned) != len(words):
        issues.append("rendered-text-outside-approved-boxes")
    listing = execute([tool(config, "pdffonts"), "-f", str(page_index), "-l", str(page_index), pdf])
    lines = listing.splitlines()
    separator = next((i for i, line in enumerate(lines) if line.startswith("---")), None)
    require(separator is not None, "office-render-font-inspection-failed")
    fonts = [line.split()[0] for line in lines[separator + 1:] if line.strip()]
    expectations = expected_font_usage(manifest)
    observed = {font_key(name) for name in fonts}
    allowed = set().union(*(set(item["aliases"]) for item in expectations))
    if not observed.issubset(allowed) or any(not observed.intersection(item["aliases"]) for item in expectations):
        issues.append("rendered-font-substitution-or-missing-font")
    return {"page_count": 1, "size_points": [width, height], "fonts": fonts,
            "font_expectations": expectations, "font_evidence": "poppler-pdffonts-from-rendered-pdf",
            "font_policy": "page-font-inventory-vs-used-script-families-not-per-glyph-assignment",
            "word_count": len(words), "text_box_count": len(regions), "native_object_region_count": len(object_regions), "issues": issues,
            "text_policy": "per-approved-box-nfkc-whitespace-insensitive-no-ocr",
            "geometry_policy": "horizontal-word-extents-and-vertical-centers-glyph-edges-require-human-review",
            "horizontal_tolerance_points": 1}


def raster_pdf(pdf, config, directory, page_index=1, dimensions=None):
    dimensions = tuple(dimensions or config["preview_dimensions"])
    require(all(type(value) is int for value in dimensions) and dimensions in ((1920, 1080), (3840, 2160)),
            "office-render-unsupported-dimensions")
    require(type(page_index) is int and page_index >= 1, "office-render-invalid-page-index")
    prefix = Path(directory) / ("render-" + str(dimensions[0]) + "x" + str(dimensions[1]))
    # Rasterize the PDF at target resolution. Never resize a lower-resolution PNG.
    execute([tool(config, "pdftoppm"), "-f", str(page_index), "-l", str(page_index), "-singlefile",
             "-scale-to-x", str(dimensions[0]), "-scale-to-y", str(dimensions[1]), "-png", pdf, prefix])
    png = prefix.with_suffix(".png")
    with Image.open(png) as image:
        image.load()
        require(image.format == "PNG" and image.size == dimensions, "office-render-dimensions-mismatch")
    return png


@contextmanager
def office_slot(timeout=120, root=None):
    """One isolated LibreOffice conversion per OS user; no persistent ownership.

    Kernel locks are released on close/process exit, including a killed worker.
    Independent Runs retain their own profiles and files while sharing this slot.
    """
    root = Path(root) if root is not None else Path(tempfile.gettempdir()) / ("ppt-agent-office-" + str(os.getuid()))
    root.mkdir(mode=0o700, exist_ok=True)
    info = root.lstat()
    require(stat.S_ISDIR(info.st_mode) and info.st_uid == os.getuid() and
            stat.S_IMODE(info.st_mode) == 0o700, "unsafe-office-lock-directory")
    descriptor = os.open(root / "conversion.lock", os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    try:
        info = os.fstat(descriptor)
        require(stat.S_ISREG(info.st_mode) and info.st_uid == os.getuid() and
                stat.S_IMODE(info.st_mode) == 0o600, "unsafe-office-lock-file")
        deadline = time.monotonic() + timeout
        while True:
            try:
                fcntl.flock(descriptor, fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except BlockingIOError:
                require(time.monotonic() < deadline, "office-render-queue-timeout")
                time.sleep(min(0.05, max(0, deadline - time.monotonic())))
        yield
    finally:
        os.close(descriptor)


def export_page(pptx, config, directory):
    directory = Path(directory)
    source = directory / "input.pptx"
    shutil.copyfile(pptx, source)
    profile = directory / "profile"
    with office_slot():
        execute([tool(config, "soffice"), "-env:UserInstallation=" + profile.as_uri(), "--headless",
                 "--nologo", "--nodefault", "--nolockcheck", "--norestore", "--convert-to",
                 "pdf:impress_pdf_Export", "--outdir", directory, source])
    pdf = directory / "input.pdf"
    require(pdf.is_file() and pdf.stat().st_size > 0, "office-render-pdf-not-produced")
    return pdf
