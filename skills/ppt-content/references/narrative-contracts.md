# Narrative And Page Specifications

The CLI accepts `plan|pages|edit-narrative|edit-page|validate WORKSPACE RUN_ID INPUT_JSON`.
Validation has no input JSON. Test and demo records are synthetic.

## Narrative Input

Input contains candidates (1-3), selected_candidate_id, and alternatives_reason
when more than one candidate is supplied. A candidate has candidate_id,
framework (pyramid/scqa/pas/teaching/chronological/launch), rationale,
core_message, sections (section_id/title) and ordered pages. Each page binds
page_id, section_id, role, conclusion, seconds and allowed module_ids.
Roles include setup/tension/proof/climax/resolution/action.

Stable IDs are independent of display order. Missing must-use modules,
duplicate conclusions, invalid section progression, page/time overflow and
missing narrative roles block approval.

## Pre-Approval Structure Editing

`edit-narrative` accepts schema_version=1, actor=user, timestamp, reason,
before_hash (the current plan hash), type, optional page_id and value.
All operations validate upstream locks and the complete proposed narrative
inside the Run writer lock. Invalid proposals leave the current plan intact.
An already approved narrative, existing page specs or page-spec lock returns
`narrative-revision-required`; this command does not revoke approvals.

| Type | Target And Value |
| --- | --- |
| select-candidate | value is an original candidate_id other than the current one |
| reorder-pages | value is an exact permutation of all active page IDs |
| reorder-sections | value is an exact permutation of all section IDs; complete page blocks move together |
| add-page | value contains after_page_id (null for start) and the complete new page |
| remove-page | page_id names the page; remaining must-use coverage and narrative roles must still pass |
| edit-narrative-page | page_id names the page; value is its complete replacement with the same ID |
| merge-pages | value contains adjacent, ordered page_ids and an explicit replacement page retaining the first ID |
| split-page | page_id names the source; value is an array of explicit replacement pages retaining the source ID first |

Merge/split preserve the source module union and section, and cannot reduce
total speaking time. New page IDs cannot reuse active or retired IDs. Page
budget changes require the requirements amendment path; no operation grants
additional budget. Module references remain confined to the frozen pack.
Structural validation does not prove that a rewritten conclusion is factual.

Original candidates and the initial recommendation remain immutable. The
current plan's candidate_id identifies the adopted working narrative. Switching
back to a different candidate restores that candidate's original proposal, not
its previous edited working copy; the displaced copy remains in history.

Each accepted operation retains the old plan, typed operation, complete after
proposal, before/after hashes and changed page IDs. The canonical plan is the
atomic commit point and references its operation receipt and ID registry.
Resume, rendering and approval validate the history chain back to the initial
candidate. Diagnostics are a derived report bound to plan_hash, not authority.

The HTML compares original candidate framework, rationale, message, page/time
budget, climax position, page sequence and module coverage. Live controls expose
candidate selection, page movement/deletion, conclusion/role/time editing and
section collapse. Addition, merge/split, complete section reorder and module
reassignment currently use the typed CLI/API operations above. Selection and
deletion require in-page confirmation; cancelling writes nothing. All structure
controls disappear after narrative approval; offline HTML is always read-only.

## Page Specifications

Input contains pages in exactly the locked narrative order. Each has page_id,
copy (title/conclusion plus optional subtitle/body/caption/action), review
status, claim_ids, conflicting_claim_ids, dataset_ids, asset_ids, quantitative,
speaker (points/transition/seconds), density, visual_weight and layout.

Layout grammar is stack/split/comparison/evidence-led/visual-led. Its regions
form a bounded tree: region_id, role, positive relative weight, content_refs
or group children. Pixel coordinates and font shrinking are not supported.
Every text field must have a semantic region.

Current copy capacity is a conservative 600-character guard, not calibrated
font measurement. Numerical values and semantic truth require the content
role's source checking; the script validates references and does not prove
natural-language assertions.

## Review Operations

The current allowlist is edit-copy, edit-speaker, set-layout and set-review-status.
Operations contain schema_version=1, actor=user, timestamp, reason, page_id,
before_hash and value. Validation occurs before canonical file replacement;
prior versions and the exact operation are retained. Stale operations fail.
The UI currently exposes title editing, section/risk filters, zoom and details.
Other allowlisted operations are available through the CLI.

Narrative and page-spec approvals belong to the lead or an explicit local-review
button. CLI decisions bind scope=narrative or page-specs, approved_by=user,
decision=approve, approved_at, user_message_ref and the displayed plan_hash or
page_specs_hash. This is local decision recording, not independent authentication.

## Current Limits

Once narrative or page-spec locks exist, route to the lead's amend-narrative.mjs
preview/apply workflow and narrative-revisions.md contract. This supports explicit
Flow 04 revision authorization, journaled lock invalidation and conservative page
reuse after fresh narrative approval. It does not automatically propagate edits
through existing downstream image/layout/delivery locks.
Full graphical add/merge/split and locked-revision controls, style-specific text capacity,
value-level data binding and full material assignment editing remain pending.
The generated fishbone is a semantic planning surface, not a final slide.

## Local Service

serve-review binds 127.0.0.1 on an ephemeral port. The URL fragment carries an
in-memory token; a public shell contains no Run data. Token-protected view and
operation routes check Host and Origin; no generic filesystem route exists.
POST bodies are capped, operations are validated, and approval/timeout stops
the session. An offline review snapshot contains no service token or write API.
