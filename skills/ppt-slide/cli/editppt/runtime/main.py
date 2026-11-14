#!/usr/bin/env python3
"""PPT Agent-local editppt surface; no image backend or global config."""
from __future__ import annotations

import argparse
import importlib.util
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

from deck_run_state import (
    dispatch_slots_available, dispatchable_pages, find_page, load_deck,
    load_jobs, load_run_state, page_dir_for, run_dir_from_target,
    run_writer,
)

RUNTIME_DIR = Path(__file__).resolve().parent
SKILL_ROOT = RUNTIME_DIR.parents[2]


def cli_prog():
    return "editppt"


def print_json(payload):
    print(json.dumps(payload, ensure_ascii=False, indent=2))
    return 0


def run_script(script_name, argv):
    return subprocess.run([sys.executable, str(RUNTIME_DIR / script_name), *map(str, argv)]).returncode


def cmd_prepare(args):
    return subprocess.run([
        sys.executable, str(SKILL_ROOT / "scripts" / "prepare-ppt-agent-run.py"),
        args.workspace, args.run_id, "--font-file", args.font_file,
    ]).returncode


def cmd_doctor(args):
    dependencies = {name: importlib.util.find_spec(name) is not None for name in ("PIL", "numpy")}
    office_tools = {name: shutil.which(name) for name in ("soffice", "pdftoppm", "pdftotext", "pdffonts", "pdfinfo")}
    payload = {"python": sys.executable, "dependencies": dependencies,
               "image_generation": "ppt-imagegen-owned", "network_enabled": False,
               "global_config_read": False, "pptx_renderer_verified": False,
               "office_render_tools": office_tools, "office_render_available": all(office_tools.values()),
               "renderer_engine": "libreoffice-impress", "powerpoint_verified": False}
    print_json(payload)
    return 0 if all(dependencies.values()) and all(office_tools.values()) else 1


def cmd_status(args: argparse.Namespace) -> int:
    argv = [args.run]
    if args.json:
        argv.append("--json")
    return run_script("page_job_status.py", argv)


def cmd_next(args: argparse.Namespace) -> int:
    run_dir = run_dir_from_target(args.run)
    deck = load_deck(run_dir)
    jobs = load_jobs(run_dir)
    state = load_run_state(run_dir)
    backend = deck.get("image_backend")
    dispatchable = [page.get("page_id") for page in dispatchable_pages(jobs)]
    slots = dispatch_slots_available(jobs)
    pages = jobs.get("pages", [])

    if backend != {"backend_id": "ppt-agent-approved-assets", "network_enabled": False}:
        payload = {
            "run_dir": str(run_dir),
            "stage": "blocked",
            "next_command": "return-to-ppt-agent-prepare",
            "reason": "approved-asset-policy-required",
            "agent_focus": "Prepare locked inputs with the PPT Agent adapter.",
        }
        return print_json(payload) if args.json else _print_next_text(payload)

    if dispatchable and slots > 0:
        selected = dispatchable[:slots]
        first_page = find_page(jobs, selected[0])
        prompt_out = page_dir_for(run_dir, first_page) / "worker-prompt.md"
        if len(pages) == 1 and selected == [first_page.get("page_id")]:
            payload = {
                "run_dir": str(run_dir),
                "stage": "rebuild_page_locally",
                "dispatch_slots_available": slots,
                "dispatchable_pages": dispatchable,
                "suggested_pages": selected,
                "prompt_file": str(prompt_out),
                "next_command": f"{cli_prog()} run dispatch {run_dir} --page {selected[0]} --agent-id main --prompt-file {prompt_out} --local",
                "agent_focus": "Build the page prompt, claim local execution with dispatch --local, rebuild the page yourself using that prompt, then record the result.",
            }
            return print_json(payload) if args.json else _print_next_text(payload)
        payload = {
            "run_dir": str(run_dir),
            "stage": "dispatch_pages",
            "dispatch_slots_available": slots,
            "dispatchable_pages": dispatchable,
            "suggested_pages": selected,
            "prompt_file": str(prompt_out),
            "next_command": f"{cli_prog()} run dispatch {run_dir} --page {selected[0]} --agent-id <worker-id> --prompt-file {prompt_out}",
            "agent_focus": "Build the page prompt, spawn the worker, then record dispatch.",
        }
        return print_json(payload) if args.json else _print_next_text(payload)

    unfinished = [
        f"{page.get('page_id')}:{page.get('status')}"
        for page in pages
        if page.get("status") not in {"recorded", "accepted"}
    ]
    if unfinished:
        payload = {
            "run_dir": str(run_dir),
            "stage": "wait",
            "active_or_unfinished_pages": unfinished,
            "next_command": f"{cli_prog()} run status {run_dir}",
            "agent_focus": "Wait for dispatched workers, then record completed page results. Do not reset slow active workers; use `run reset` only after failure, terminal state, cancellation, or lost-worker verification.",
        }
        return print_json(payload) if args.json else _print_next_text(payload)

    if deck.get("input_type") == "ppt-agent-locked":
        stage = "validate" if (run_dir / "editable-ppt-lock.json").exists() else "review" if (run_dir / "final/deck-selection.json").exists() else "finalize"
        payload = {
            "run_dir": str(run_dir), "stage": "editable_deck_" + stage,
            "next_command": f"{cli_prog()} run {stage} {run_dir} --font-file FONT_FILE",
            "agent_focus": "Revalidate live upstream and the assembled deck. Only explicit whole-deck approval can create the editable lock.",
        }
        return print_json(payload) if args.json else _print_next_text(payload)

    payload = {
        "run_dir": str(run_dir),
        "stage": "finalize",
        "run_status": state.get("status"),
        "next_command": f"{cli_prog()} run finalize {run_dir}",
        "agent_focus": "All pages are recorded. Build and validate the final PPTX.",
    }
    return print_json(payload) if args.json else _print_next_text(payload)


def _print_next_text(payload: dict) -> int:
    print(f"stage={payload.get('stage')}")
    print(f"run_dir={payload.get('run_dir')}")
    if payload.get("reason"):
        print(f"reason={payload['reason']}")
    if payload.get("dispatchable_pages"):
        print(f"dispatchable_pages={', '.join(payload['dispatchable_pages'])}")
    if payload.get("suggested_pages"):
        print(f"suggested_pages={', '.join(payload['suggested_pages'])}")
    if payload.get("prompt_file"):
        print(f"prompt_file={payload['prompt_file']}")
    if payload.get("page_dir"):
        print(f"page_dir={payload['page_dir']}")
    if payload.get("active_or_unfinished_pages"):
        print(f"active_or_unfinished_pages={', '.join(payload['active_or_unfinished_pages'])}")
    print(f"next_command={payload.get('next_command')}")
    print(f"agent_focus={payload.get('agent_focus')}")
    return 0


def cmd_dispatch(args: argparse.Namespace) -> int:
    argv = [args.run, "--page", args.page, "--agent-id", args.agent_id, "--prompt-file", args.prompt_file]
    if args.agent_nickname:
        argv.extend(["--agent-nickname", args.agent_nickname])
    if args.local:
        argv.append("--local")
    return run_script("record_page_dispatch.py", argv)


def cmd_record(args: argparse.Namespace) -> int:
    return run_script(
        "record_page_result.py",
        [args.run, "--page", args.page, "--agent-id", args.agent_id, "--page-result", args.page_result],
    )


def cmd_reset(args: argparse.Namespace) -> int:
    argv = [args.run, "--page", args.page]
    if args.agent_id:
        argv.extend(["--agent-id", args.agent_id])
    if args.confirm_lost:
        argv.append("--confirm-lost")
    return run_script("reset_page_job.py", argv)


def cmd_page_build(args: argparse.Namespace) -> int:
    page_dir = Path(args.page_dir).expanduser().resolve()
    return run_script(
        "build_pptx_from_manifest.py",
        [
            str(page_dir / args.manifest),
            "--out",
            str(page_dir / args.out),
            "--preview",
            str(page_dir / args.preview),
        ],
    )


def cmd_page_reconstruct(args):
    from ppt_agent_reconstruct import reconstruct
    return print_json(reconstruct(run_dir_from_target(args.run), args.page, args.agent_id, args.plan))


def cmd_page_render(args):
    from ppt_agent_render import render_page
    return print_json(render_page(run_dir_from_target(args.run), args.page, args.agent_id))


def cmd_page_review(args):
    from ppt_agent_render import inspect_render
    from office_render import fingerprint
    from ppt_agent_visual_review import PAGE_CHECKS
    _, output, receipt, _ = inspect_render(run_dir_from_target(args.run), args.page)
    return print_json({"review": str(output / "review.html"), "render_id": receipt["render_id"],
                       "review_hash": fingerprint(receipt), "issues": receipt["audit"]["issues"],
                       "required_checks": PAGE_CHECKS, "powerpoint_verified": False})


def cmd_page_approve(args):
    from ppt_agent_visual_review import approve_page
    from deck_run_state import read_json
    return print_json(approve_page(run_dir_from_target(args.run), args.page, read_json(args.decision)))


def cmd_page_validate(args: argparse.Namespace) -> int:
    page_dir = Path(args.page_dir).expanduser().resolve()
    argv = [str(page_dir / args.pptx), "--manifest", str(page_dir / args.manifest)]
    if args.report:
        argv.extend(["--report", str(page_dir / args.report)])
    return run_script("validate_pptx.py", argv)


def cmd_finalize(args: argparse.Namespace) -> int:
    from ppt_agent_deck_cli import command
    return command(run_dir_from_target(args.run), args.run_command, args.font_file, getattr(args, "decision", None))



def build_parser():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    doctor = commands.add_parser("doctor", help="Check local dependencies without reading credentials.")
    doctor.add_argument("--json", action="store_true")
    doctor.set_defaults(func=cmd_doctor)
    prepare = commands.add_parser("prepare", help="Prepare only from a locked PPT Agent Run.")
    prepare.add_argument("workspace")
    prepare.add_argument("run_id")
    prepare.add_argument("--font-file", required=True)
    prepare.set_defaults(func=cmd_prepare)

    run = commands.add_parser("run").add_subparsers(dest="run_command", required=True)
    for name, func in (("next", cmd_next), ("status", cmd_status), ("dispatch", cmd_dispatch),
                       ("record", cmd_record), ("reset", cmd_reset), ("finalize", cmd_finalize),
                       ("review", cmd_finalize), ("approve", cmd_finalize), ("validate", cmd_finalize)):
        sub = run.add_parser(name)
        sub.add_argument("run")
        sub.set_defaults(func=func)
        if name in ("next", "status"):
            sub.add_argument("--json", action="store_true")
        if name in ("dispatch", "record", "reset"):
            sub.add_argument("--page", required=True)
            sub.add_argument("--agent-id", required=name != "reset")
        if name == "dispatch":
            sub.add_argument("--prompt-file", required=True)
            sub.add_argument("--agent-nickname")
            sub.add_argument("--local", action="store_true")
        if name == "record":
            sub.add_argument("--page-result", default="page_result.json")
        if name == "reset":
            sub.add_argument("--confirm-lost", action="store_true")
        if name in ("finalize", "review", "approve", "validate"):
            sub.add_argument("--font-file")
        if name == "approve":
            sub.add_argument("--decision", required=True)

    page = commands.add_parser("page").add_subparsers(dest="page_command", required=True)
    reconstruct = page.add_parser("reconstruct", help="Build a locked-input candidate; visual acceptance remains pending.")
    reconstruct.add_argument("run")
    reconstruct.add_argument("--page", required=True)
    reconstruct.add_argument("--agent-id", required=True)
    reconstruct.add_argument("--plan", help="Hash-bound object plan measured from the full model page; imports local clean assets.")
    reconstruct.set_defaults(func=cmd_page_reconstruct)
    for name, func in (("render", cmd_page_render), ("review", cmd_page_review), ("approve", cmd_page_approve)):
        sub = page.add_parser(name)
        sub.add_argument("run")
        sub.add_argument("--page", required=True)
        if name == "render":
            sub.add_argument("--agent-id", required=True)
        if name == "approve":
            sub.add_argument("--decision", required=True)
        sub.set_defaults(func=func)
    for name, func in (("build", cmd_page_build), ("validate", cmd_page_validate)):
        sub = page.add_parser(name)
        sub.add_argument("page_dir")
        sub.add_argument("--manifest", default="manifest.json")
        if name == "build":
            sub.add_argument("--out", default="page.pptx")
            sub.add_argument("--preview", default="preview.png")
        else:
            sub.add_argument("--pptx", default="page.pptx")
            sub.add_argument("--report")
        sub.set_defaults(func=func)
    return parser


def main():
    args = build_parser().parse_args()
    if args.command == "run" and args.run_command in {"dispatch", "record", "reset"}:
        with run_writer(run_dir_from_target(args.run)):
            return args.func(args)
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
