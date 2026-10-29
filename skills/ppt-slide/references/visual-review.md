# Real Render And Page Review

The v0.4 renderer is LibreOffice Impress, not Microsoft PowerPoint. It reads the
canonical page.pptx using an isolated temporary profile and exports PDF. Poppler
renders a 1920x1080 PNG at 144 dpi. The existing preview.png remains a Pillow
diagnostic and is never substituted for this evidence. No credentials, network
service, GUI session or user Office profile is required. Dependencies must already
exist on PATH; the plugin does not install them.

## Evidence

Each page gets `renders/<render_id>/` with source.png, page.pdf, render.png,
review.html and receipt.json. The immutable render ID binds prepared-request,
Manifest, PPTX, source and font hashes, upstream snapshot hashes, adapter/validator
code, renderer executables and versions. render-selection.json selects the receipt.
Repeated rendering revalidates and reuses existing evidence without exporting again.
Changed input or damaged evidence is refused; no automatic retry/reopen is implemented.

Validation re-extracts PDF text/font information and rerasterizes the saved PDF,
then compares the PNG hash. It does not repeatedly invoke LibreOffice. This is
local file-backed provenance, not cryptographic attestation against a malicious
process capable of rewriting all local state. Shared libraries and the complete
host font registry are not exhaustively fingerprinted.

PDF checks compare normalized text per approved box, horizontal word extents and
vertical word centers, page count/dimensions and font names. NFKC/whitespace
normalization accommodates glyph ligatures and soft wrapping; exact original copy
is independently checked in the OOXML. Poppler boxes are typographic metrics, not
painted glyph edges. Do not claim these checks prove glyph-edge fit, contrast,
image fidelity, reading order or exact line wrapping. Those require visual review.

## Explicit Page Approval

Read-only HTML compares the source with the real document render. It has no write
endpoint or approval button. `page review` returns render_id and review_hash;
`page approve --decision FILE` accepts a user decision with exactly these fields:

```json
{
  "approved_by": "user",
  "scope": "editable-page",
  "decision": "approve",
  "user_message_ref": "ACTUAL_USER_APPROVAL_REFERENCE",
  "approved_at": "ACTUAL_TIME_WITH_TIMEZONE",
  "approve_editable_page": true,
  "accept_powerpoint_unverified": true,
  "page_id": "CURRENT_PAGE_ID",
  "render_id": "CURRENT_RENDER_ID",
  "review_hash": "CURRENT_REVIEW_HASH",
  "checks": {
    "exact_content": {"result": "pass", "evidence_ref": "ACTUAL_OBSERVATION"},
    "geometry_alignment": {"result": "pass", "evidence_ref": "ACTUAL_OBSERVATION"},
    "typography_wrapping": {"result": "pass", "evidence_ref": "ACTUAL_OBSERVATION"},
    "color_contrast": {"result": "pass", "evidence_ref": "ACTUAL_OBSERVATION"},
    "visual_crop": {"result": "pass", "evidence_ref": "ACTUAL_OBSERVATION"},
    "citations": {"result": "pass", "evidence_ref": "ACTUAL_OBSERVATION"},
    "no_missing_or_flattened_content": {"result": "pass", "evidence_ref": "ACTUAL_OBSERVATION"}
  }
}
```

The template is documentation, not an approval. Never fill observations from
assumptions, treat implementation permission as visual acceptance, or put secrets
in references. Known synthetic inputs cannot be approved. Missing/stale checks,
font substitution or actual overflow cannot be waived by passing observations.

Approval creates approvals/<hash>.json and visual-approval.json, and updates
validation.json and page_result.json with the real preview and evidence paths.
Repeating the same decision validates history and completes interrupted report
publication. A different decision cannot overwrite existing approval. Record
revalidates independently and hashes all render and approval evidence. Changing
only passed:true or substituting the diagnostic preview cannot satisfy recording.

## Completion Boundary

The current approval is `page-snapshot-only`: the exact prepared page is checked,
but the complete live upstream lock chain is not revalidated by this Python step.
The report explicitly says upstream_revalidated:false and powerpoint_verified:false.
Finalization must use the live Node upstream gate described in deck-lock.md;
assembled-deck rendering, whole-deck observations and an explicit user decision
are required before editable-ppt-lock. Never turn recorded pages into a complete
or delivered deck by modifying job state.

Timeouts terminate only the isolated conversion process group. Failed conversion
cleans its staging directory and publishes no selection. A process interruption
between immutable folder publication and selection publication may leave an orphan;
it blocks reuse and requires explicit recovery. Renderer absence is a blocker, not
permission to use Pillow or silently switch engines.
