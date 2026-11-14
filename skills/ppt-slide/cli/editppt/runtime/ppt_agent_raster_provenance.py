"""Resolution lineage for PDF rasters made from the editable deck itself."""
import math

from PIL import Image

from deck_run_state import sha256_file
from ppt_agent_reconstruct import local_path, require


def _dimensions(value):
    if isinstance(value, dict):
        width, height = value.get("width"), value.get("height")
        if type(width) is int and type(height) is int and width > 0 and height > 0:
            return {"width": width, "height": height}
    return None


def raster_assets(manifest, folder, request):
    """Report original and embedded pixels separately; embedded 4K proves no ancestry."""
    result = []
    for image in manifest.get("images", []):
        path = local_path(folder, image["path"])
        with Image.open(path) as decoded:
            decoded.load()
            embedded = {"width": decoded.width, "height": decoded.height}
        provenance = next((p for p in manifest.get("asset_provenance", []) if p.get("path") == image["path"]), {})
        original = _dimensions(provenance.get("source_dimensions"))
        original_hash = provenance.get("source_hash") or provenance.get("original_hash")
        if original == embedded:
            original_hash = original_hash or provenance.get("sha256")
        if image["id"] == "approved-visual":
            selected = request.get("selected_version", {})
            original = _dimensions(selected.get("native_dimensions")) or original
            original_hash = selected.get("native_image_hash") or original_hash
        display = {"width": math.ceil(image["box_px"][2]), "height": math.ceil(image["box_px"][3])}
        # Unknown original pixels stay unknown even when the embedded image is 4K.
        sampling = ("original-resolution-unverified" if not original else
                    "upscaled" if original["width"] < display["width"] or original["height"] < display["height"]
                    else "downsampled-or-one-to-one")
        result.append({"id": image["id"], "embedded_sha256": sha256_file(path),
                       "embedded_dimensions": embedded, "source_dimensions": original,
                       "source_sha256": original_hash, "display_dimensions": display,
                       "sampling": sampling})
    return result


def raster_provenance(pptx_hash, pdf_hash, png_hash, page_index, config, assets):
    require(config["export_dimensions"] == [3840, 2160], "office-export-4k-required")
    return {"schema_version": 1, "quality": "PPTX_RENDERED_4K",
            "lineage": "editable-pptx-to-office-pdf-to-poppler-png",
            "dimensions": {"width": 3840, "height": 2160}, "page_index": page_index,
            "pptx_sha256": pptx_hash, "pdf_sha256": pdf_hash, "output_sha256": png_hash,
            "converter": "LibreOffice Impress", "converter_version": config["tools"]["soffice"]["version"],
            "rasterizer": "Poppler pdftoppm", "rasterizer_version": config["tools"]["pdftoppm"]["version"],
            "raster_policy": config["raster_policy"], "raster_assets": assets,
            "resolution_note": "4K is the PDF raster size, not a claim that embedded photos or visual layers originated at 4K.",
            "powerpoint_verified": False}
