"""Route public deck operations through the live Node validation gate."""
import os
from pathlib import Path
import subprocess
import sys


def command(run, action, font_file=None, decision=None):
    target = Path(run).expanduser().resolve()
    if (target.name != "editable-ppt" or target.parent.parent.name != "changes" or
            target.parent.parent.parent.name != "openspec"):
        raise ValueError("editable-live-upstream-location-required")
    if not font_file:
        raise ValueError("editable-font-file-required")
    script = Path(__file__).resolve().parents[3] / "scripts/editable-deck.mjs"
    argv = [os.environ.get("PPT_AGENT_NODE", "node"), str(script), str(target.parents[3]),
            target.parent.name, action, str(Path(font_file).expanduser().resolve())]
    if decision:
        argv.append(str(Path(decision).expanduser().resolve()))
    return subprocess.run(argv, env=dict(os.environ, PPT_AGENT_PYTHON=sys.executable)).returncode
