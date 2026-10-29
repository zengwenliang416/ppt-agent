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
import unicodedata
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
        os.killpg(process.pid, signal.SIGKILL)
        process.communicate()
        raise ValueError("office-render-timeout") from None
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
            "dpi": 144, "tools": tools, "adapter_sha256": sha256_file(__file__)}


def tool(config, name):
    return config["tools"][name]["path"]


def compact(text):
    return re.sub(r"\s+", "", unicodedata.normalize("NFKC", text))


def font_key(text):
    return re.sub(r"[^a-z0-9]", "", re.sub(r"^[A-Z]{6}\+", "", text).lower())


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
    if len(assigned) != len(words):
        issues.append("rendered-text-outside-approved-boxes")
    listing = execute([tool(config, "pdffonts"), "-f", str(page_index), "-l", str(page_index), pdf])
    lines = listing.splitlines()
    separator = next((i for i, line in enumerate(lines) if line.startswith("---")), None)
    require(separator is not None, "office-render-font-inspection-failed")
    fonts = [line.split()[0] for line in lines[separator + 1:] if line.strip()]
    expected_fonts = {font_key(item["font"]) for item in manifest["text_boxes"] if item["text"].strip()}
    if {font_key(name) for name in fonts} != expected_fonts:
        issues.append("rendered-font-substitution-or-missing-font")
    return {"page_count": 1, "size_points": [width, height], "fonts": fonts,
            "word_count": len(words), "text_box_count": len(regions), "issues": issues,
            "text_policy": "per-approved-box-nfkc-whitespace-insensitive-no-ocr",
            "geometry_policy": "horizontal-word-extents-and-vertical-centers-glyph-edges-require-human-review",
            "horizontal_tolerance_points": 1}


def raster_pdf(pdf, config, directory, page_index=1):
    prefix = Path(directory) / "render"
    execute([tool(config, "pdftoppm"), "-f", str(page_index), "-l", str(page_index), "-singlefile", "-r",
             str(config["dpi"]), "-png", pdf, prefix])
    png = prefix.with_suffix(".png")
    with Image.open(png) as image:
        image.load()
        require(image.format == "PNG" and image.size == (1920, 1080), "office-render-dimensions-mismatch")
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
