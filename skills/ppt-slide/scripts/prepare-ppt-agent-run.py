#!/usr/bin/env python3
"""Compatibility entrypoint; lock validation lives in the package's Node adapter."""
import argparse
import os
import subprocess
import sys
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workspace")
    parser.add_argument("run_id")
    parser.add_argument("--font-file", required=True)
    args = parser.parse_args()
    env = dict(os.environ, PPT_AGENT_PYTHON=sys.executable)
    command = [
        env.get("PPT_AGENT_NODE", "node"),
        str(Path(__file__).with_suffix(".mjs")),
        args.workspace, args.run_id, args.font_file,
    ]
    try:
        return subprocess.run(command, env=env).returncode
    except OSError:
        print('{"error":"editable-node-runtime-required"}', file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
