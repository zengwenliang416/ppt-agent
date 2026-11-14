# Layout Calibration Review

This is the Flow 05 low-quality three-page gate, not the full-deck layout lock,
final-quality calibration, paid authorization or editable PPT delivery. The lead
records actual user observations and decisions, never invented approvals. Hashes
detect local provenance drift, not independent identity or cryptographic trust.

## Review And Observations

Use the same explicit font and trusted renderer configuration as composition:

```sh
node <imagegen-skill>/scripts/layout-calibration.mjs review WORKSPACE RUN_ID FONT_FILE
node <imagegen-skill>/scripts/layout-calibration.mjs inspect WORKSPACE RUN_ID FONT_FILE
node <imagegen-skill>/scripts/layout-calibration.mjs record WORKSPACE RUN_ID OPERATION_JSON FONT_FILE
```

`review` writes imagegen/layout/smoke/calibration-review.html and companion JSON.
It is a static evidence snapshot; the persistent workbench is the user
interaction surface. Show the exact three model pages and snapshot_hash there,
collect the user's real observations and explicit submissions, then apply the
records through the supported material/CLI path. Regenerate after changes.
`inspect` recomputes without publishing files or calls.

Every operation has schema_version=1, actor=user, actual timestamp,
user_message_ref, reason, type, target_id, value and before_hash matching the
current snapshot_hash. These bounded JSON inputs must not contain credentials.

- `review-page`: target_id is a present page; value has composition_hash and checks.
  All seven checks need result=pass or fail and a nonempty evidence_ref identifying
  the actual observation: style_match, glyph_coverage, exact_text_numbers_citations,
  visual_safe_regions, copy_and_citations, readability_contrast, geometry_and_hierarchy.
- `add-issue`: target_id is a present page or deck; value has a unique issue_id,
  kind=issue or suggestion, category, observation, desired_outcome and regions.
  Use at most 16 normalized {x,y,width,height} boxes inside [0,1], with positive
  dimensions, or [] for nonspatial feedback. Categories: position, spacing,
  hierarchy, text, data, asset, visual, color, style, rhythm, repetition, composition.
- `resolve-issue`: target_id is the issue ID; value has target_hash and evidence_ref.
  The hash must match the current composition (selection_hash for deck feedback),
  different from the original problem version. Recheck the actual repair.

Observations bind composition and policy hashes. New images/policies make them
stale; fail cannot become pass on the same composition. Suggestions remain visible
and nonblocking. Issues block until resolved; another target change reopens them.
Exact text, numbers, units, table cells and citations must be checked against
approved semantic content; model output is not the content authority. Typos,
omissions and changed values become Issues and require a new image version, not
a local glyph overlay or an edit to the source. Style/font coverage and
contrast/layout also require actual human observations. Missing pages, fixtures, corrupt bytes, stale dependencies,
size mismatch and unimplemented data/asset layers are non-waivable blockers.
Passing observations or rewriting manifest issue lists cannot override them.

## Lead-Owned Approval

```sh
node <ppt-skill>/scripts/approve-layout-calibration.mjs approve WORKSPACE RUN_ID DECISION_JSON FONT_FILE
node <ppt-skill>/scripts/approve-layout-calibration.mjs validate WORKSPACE RUN_ID FONT_FILE
node <ppt-skill>/scripts/approve-layout-calibration.mjs reopen WORKSPACE RUN_ID DECISION_JSON
```

Approve input wraps `decision`: scope=layout-calibration, decision=approve,
approved_by=user, approved_at, user_message_ref, approve_calibration=true and the
displayed snapshot_hash. Exactly three current nonfixture compositions, passing
observations and no blockers are required. Identical decisions are idempotent.
The smoke manifest/approval bind full-page pipeline mode, preparation, model-page
compositions, manifests, pixels,
checks, state, policy, generation and validator code. Validation reconstructs
all evidence including the immutable manifests/<manifest_hash>.json history;
old approved manifests remain available after reopening and reapproval. It checks
dependencies under one Run writer. Inspect remains available after approval;
calibration mutations require explicit reopening.

Success returns layout_calibration_approved, layout_approved=false and
full_deck_execution_implemented=true. Continue with full-deck-layout.md; each new
visual request still needs separate authorization. Checkpoint without font/runtime
requests validate-layout-calibration. Lock existence is not whole-deck authorization.

Reopen input wraps a user decision with scope=layout-calibration-reopen and
before_lock_hash matching the active approval. Later layout/final-image/editable-
PPT/delivery locks block reopening because their invalidation is not implemented.
Stale upstream can still be reopened for repair, but never approved unvalidated.
Reopen archives the old lock, writes a new epoch, then clears active approval.
An interruption after epoch writing invalidates the old approval; retry the same
reopen against that retained lock. Never delete a possibly live writer marker.
The epoch changes snapshot_hash and rejects old approval replay. Unchanged page
observations within the same pipeline remain reusable; changed pages or a changed
pipeline require fresh review. Old visual-layer/no-text checks cannot approve
full-page-text-v1. History stays intact.
Neither reopen nor calibration approval sends or authorizes any Provider request.

## Evidence Boundary

tests/calibration.test.mjs uses file-backed fixture input_files, loopback mocks or
intercepted HTTPS fetch with synthetic user records. Real-mode branch tests make
no external connections and prove no real Provider quality, price or acceptance.
Append --fixture for loopback artifacts; those can never be approved. Browser
interaction, real calibration and full-deck expansion remain missing evidence.
