#!/usr/bin/env python3
from pathlib import Path

from PIL import Image

from deck_run_state import now_iso, read_json, rel_to_run, save_deck, set_run_status, sha256_file, write_json
from deck_run_state import DEFAULT_MAX_CONCURRENT_PAGES


WIDE_SLIDE = {"width": 13.333, "height": 7.5, "size_mode": "wide"}
PX_PER_INCH = 96
ASPECT_16_9 = 16 / 9
ASPECT_TOLERANCE = 0.03


def source_size(path):
    with Image.open(path) as image:
        return image.size


def is_close_to_wide(width_px, height_px):
    if not width_px or not height_px:
        return False
    return abs((width_px / height_px) / ASPECT_16_9 - 1) <= ASPECT_TOLERANCE


def source_size_slide(width_px, height_px):
    return {
        "width": width_px / PX_PER_INCH,
        "height": height_px / PX_PER_INCH,
        "size_mode": "source",
        "px_per_inch": PX_PER_INCH,
    }


def slide_for_source(width_px, height_px):
    if is_close_to_wide(width_px, height_px):
        return dict(WIDE_SLIDE)
    return source_size_slide(width_px, height_px)


def fit_content_box(width_px, height_px, slide):
    slide_width = float(slide["width"])
    slide_height = float(slide["height"])
    source_aspect = width_px / height_px
    slide_aspect = slide_width / slide_height
    if source_aspect >= slide_aspect:
        width = slide_width
        height = width / source_aspect
        left = 0
        top = (slide_height - height) / 2
    else:
        height = slide_height
        width = height * source_aspect
        left = (slide_width - width) / 2
        top = 0
    return {"left": left, "top": top, "width": width, "height": height, "fit": "contain"}


def page_source_size(run_dir, page):
    source = (run_dir / page["source_image"]).resolve()
    width_px, height_px = source_size(source)
    return source, width_px, height_px


def deck_slide_layout(run_dir, deck):
    first_page = deck.get("pages", [{}])[0]
    _source, width_px, height_px = page_source_size(run_dir, first_page)
    return slide_for_source(width_px, height_px)


def page_request(run_dir, deck, page):
    page_dir = (run_dir / page["page_dir"]).resolve()
    source, width_px, height_px = page_source_size(run_dir, page)
    slide = dict(deck["slide"])
    page_id = page["page_id"]
    return {
        "schema_version": 1,
        "run_id": deck["run_id"],
        "page_id": page_id,
        "page_index": page["page_index"],
        "page_dir": str(page_dir),
        "source_image": str(source),
        "source_size_px": {"width": width_px, "height": height_px},
        "slide": slide,
        "content_box": fit_content_box(width_px, height_px, slide),
        "max_concurrent_pages": deck["max_concurrent_pages"],
        "allowed_write_scope": str(page_dir),
        "forbidden_paths": [
            str(run_dir / "deck_manifest.json"),
            str(run_dir / "page_jobs.json"),
            str(run_dir / "notes_manifest.json"),
            str(run_dir / "final"),
            str(run_dir / "input"),
        ],
        "required_outputs": {
            "manifest": str(page_dir / "manifest.json"),
            "imagegen_jobs": str(page_dir / "imagegen-jobs.json"),
            "page_pptx": str(page_dir / "page.pptx"),
            "preview": str(page_dir / "preview.png"),
            "contact_sheet": str(page_dir / "split_assets_contact.png"),
            "validation": str(page_dir / "validation.json"),
            "page_result": str(page_dir / "page_result.json"),
        },
    }


def write_page_jobs(run_dir, deck):
    jobs = {
        "schema_version": 1,
        "run_id": deck["run_id"],
        "run_status": "inputs_prepared",
        "max_concurrent_pages": deck["max_concurrent_pages"],
        "created_at": now_iso(),
        "updated_at": now_iso(),
        "pages": [],
    }
    for page in deck["pages"]:
        page_dir = run_dir / page["page_dir"]
        request_path = page_dir / "page_request.json"
        request = page_request(run_dir, deck, page)
        write_json(request_path, request)
        write_json(
            page_dir / "imagegen-jobs.json",
            {"schema_version": 1, "run_id": deck["run_id"], "page_id": page["page_id"], "jobs": []},
        )
        jobs["pages"].append(
            {
                "page_id": page["page_id"],
                "page_index": page["page_index"],
                "status": "pending",
                "page_dir": page["page_dir"],
                "source": page["source_image"],
                "page_request": rel_to_run(run_dir, request_path),
                "manifest": page["manifest"],
                "validation": page["validation"],
                "dispatch": None,
                "result": None,
                "accepted": False,
            }
        )
    write_json(run_dir / "page_jobs.json", jobs)
