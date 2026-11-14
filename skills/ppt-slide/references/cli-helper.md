# Plugin-Local CLI

Run with the Python environment that provides Pillow and NumPy:

```text
python3 <skill-root>/cli/editppt/cli.py --help
python3 <skill-root>/cli/editppt/cli.py doctor --json
python3 <skill-root>/cli/editppt/cli.py prepare WORKSPACE RUN_ID --font-file FONT_FILE
python3 <skill-root>/cli/editppt/cli.py run next EDITABLE_RUN --json
```

The public prepare command calls the package-relative Node adapter and revalidates
the Flow 06 full-page-text-v1 model-page lock before publishing. It does not publish a Run
from visual-only images, a forged lock flag, or fixture images.
Node can be selected with PPT_AGENT_NODE; the renderer dependency path is
PPT_AGENT_NODE_MODULES. No global CLI install is required for these commands.

Internal synthetic builder tests exercise the retained workflow, not production
approval:

```text
python3 <skill-root>/scripts/build-page-worker-prompt.py EDITABLE_RUN --page PAGE_ID --out ABSOLUTE_PROMPT
python3 <skill-root>/cli/editppt/cli.py run dispatch EDITABLE_RUN --page PAGE_ID --agent-id WORKER_ID --prompt-file ABSOLUTE_PROMPT
python3 <skill-root>/cli/editppt/cli.py page reconstruct EDITABLE_RUN --page PAGE_ID --agent-id WORKER_ID --plan OBJECT_PLAN_JSON
python3 <skill-root>/cli/editppt/cli.py page render EDITABLE_RUN --page PAGE_ID --agent-id WORKER_ID
python3 <skill-root>/cli/editppt/cli.py page review EDITABLE_RUN --page PAGE_ID
python3 <skill-root>/cli/editppt/cli.py page approve EDITABLE_RUN --page PAGE_ID --decision USER_DECISION_FILE
python3 <skill-root>/cli/editppt/cli.py page validate PAGE_DIR --report validation.json
python3 <skill-root>/cli/editppt/cli.py run record EDITABLE_RUN --page PAGE_ID --agent-id WORKER_ID
python3 <skill-root>/cli/editppt/cli.py run finalize EDITABLE_RUN --font-file FONT_FILE
python3 <skill-root>/cli/editppt/cli.py run review EDITABLE_RUN --font-file FONT_FILE
python3 <skill-root>/cli/editppt/cli.py run approve EDITABLE_RUN --font-file FONT_FILE --decision USER_DECISION_FILE
python3 <skill-root>/cli/editppt/cli.py run validate EDITABLE_RUN --font-file FONT_FILE
```

A single-page Run can add --local to dispatch after claiming ownership.
For multiple pages the lead spawns workers before recording their real IDs.
Numeric page references resolve the ordered page_index; stable page IDs are kept.
A full concurrency limit prevents dispatch. Slow active workers remain active.

Reset a terminal or explicitly cancelled worker with run reset, --page,
--agent-id and --confirm-lost. Never reset a live worker for being slow.
The CLI serializes state mutations and refuses an existing writer marker.
Records require passed: true, no blocking issues, and the original request hash.

Current reconstruction produces a candidate, not an accepted page. `reconstruct`
returns zero when the candidate was built and structurally verified; its JSON still
has `passed:false` and `status:visual-review-required`. `page validate` returns
nonzero until real LibreOffice rendering and explicit page approval pass. Do not
treat that expected exit as an invitation to override the validation file.
`run record` accepts only the current approved page snapshot, including real-render
and approval hashes. `run finalize` validates live upstream and builds a reviewable
whole-deck candidate. Only explicit `run approve` can publish the editable lock.
`run validate` revalidates that lock against live upstream and actual files.
`page build` remains a low-level Manifest builder, not an approval bypass.
See visual-review.md for required observations and renderer limitations.
See deck-lock.md for whole-deck checks, immutable output paths and recovery limits.

Removed surfaces: setup, config, run backend, run hints, image generate/edit/import,
generic image/PDF/scanned-PPT preparation, and remote OCR. Doctor checks local
dependencies and renderer executable availability only; it never reads global
credentials, probes a Provider or calls availability a successful render.

PPTX construction uses the bundled OOXML writer. Pillow preview is diagnostic only;
it does not render the PPTX and does not establish line wrapping or PowerPoint fidelity.
