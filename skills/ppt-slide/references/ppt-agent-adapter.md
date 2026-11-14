# PPT Agent Adapter

Public entry: scripts/prepare-ppt-agent-run.py WORKSPACE RUN_ID --font-file FONT_FILE.
This invokes prepare-ppt-agent-run.mjs; it never accepts arbitrary image folders.
The Node gate uses the existing Run writer and upstream layout validator, checks
the current render plan, exact page order and selected final files.

Current boundary: only full-page-text-v1 model-page locks are accepted. The validator
checks selected model pixels, exact approved content, calibration configuration and
explicit page/deck observations. Legacy visual-layer/local-text locks, stale images,
fixtures and incomplete approvals are rejected without migration.

cli/editppt/runtime/ppt_agent_prepare.py is the internal builder invoked by the
Node gate after validation. Its synthetic tests prove compatibility with the upstream
write_page_jobs schema, run next, local/worker dispatch, failed record and reset.
It preserves stable IDs, exact PNG bytes, structured content, notes, geometry,
upstream hashes and selected-version references. Requests point to the final
directory, not the temporary staging location. A failed copy cleans its own staging
directory; an existing Run is refused, never overwritten or blindly reused.
source.png is the complete model-generated page, including text, and remains a
visual reference only. It is never copied into the approved asset list.
page_request.json preserves exact semantic content and the fixed-font layout seed.
Those font/geometry values are not evidence of the model's final appearance.

The assistant inspects the model page and creates the object reconstruction plan
in object-reconstruction.md. The user reviews the resulting visual comparison in
the persistent workbench; the user is not asked to carry JSON or fill technical
fields. The plan binds the source and request hashes, preserves exact text, chart
and table values, and records measured geometry, font choices/substitutions and
independent text-free assets. Native objects and independent assets are rebuilt
from this explicit plan. A full-page raster or its same-pixel re-encoding is
rejected as an independent asset. Missing assets remain blocked until prepared.

Reconstruction scales plan boxes by 3 to source pixels and font size by
content_box.height * 72 / 720 to PowerPoint points, with all autofit disabled.
Imported plans and assets retain immutable version history. The current candidate,
PPTX/Office render and later approvals bind the selected object-plan hash.

The builder is not an alternate public preparation route and has no fixture CLI.
There is
only one page_jobs.json and one per-page manifest.json authority. No second ledger
or handoff-manifest lifecycle is added.

The page reconstruct command creates actual native text/shape/chart/table objects,
explicit independent visual images when present, and notes. Preparation and dispatch request hashes, source,
font and asset hashes are rechecked. A page-local writer and a shared publication
writer prevent cooperating commands from publishing under a stale claim. Existing
candidates are never overwritten. An interrupted multi-file publication may leave
partial candidate files; these block reuse and need explicit recovery, not success.

The structural inspector compares the canonical Manifest and uncompressed PPTX
members against a fresh build. The Pillow preview is diagnostic, not an Office
render. v0.4 adds isolated LibreOffice PDF export, Poppler images/text/font checks
and read-only comparison HTML. Pending candidates keep passed:false. A complete
explicit user decision, exact current evidence and unchanged immutable history can
validate a page snapshot and allow record. A forged saved report alone cannot.

The v0.5 deck adapter reuses the same envelope constructor under the Node shared
writer, before and after each operation. Internal Python compares prepared requests
with that current envelope, validates complete recorded page evidence, rebuilds and
renders the assembled deck, then requires an explicit whole-deck decision to lock.
See deck-lock.md. Page snapshots alone do not assert current upstream validity or
PowerPoint playback. Real business-Run/human acceptance and PowerPoint playback
remain unverified even when synthetic integration tests pass.
