# Full-Deck Low-Quality Layout

The supported path reuses the three approved calibration compositions and expands
only the remaining pages. It retains the calibrated pipeline, reference renderer,
reference font, palette and page order. Every new model request generates the
complete page including text; local text/citation layers are reference-only.
Datasets, charts and assets need complete explicit bindings and permitted
reference use. Unsupported content stays blocked. This is not highest-quality
output, editable PPT construction or permission to spend.

## Prepare And Generate

```sh
node <imagegen-skill>/scripts/layout-full-plan.mjs prepare WORKSPACE RUN_ID FONT_FILE
node <imagegen-skill>/scripts/layout-full-plan.mjs validate WORKSPACE RUN_ID FONT_FILE
```

Use the same explicit font and trusted PPT_AGENT_NODE_MODULES as calibration.
Preparation revalidates the calibration lock, records the complete ordered page
set, binds the current calibration approval and prepares only remaining content.
It returns plan_hash, remaining_page_ids and reused_calibration_page_ids. No
credentials or Provider requests are needed. Preparation is not visual completion.

For each remaining page, use the existing layout-visual plan/execute/inspect and
layout-compose compose/validate commands with `deck_plan_hash` added to the visual
input (inside visual_input for composition). It must match the current plan_hash.
Calibration page IDs cannot use this scope. Without deck_plan_hash, the original
calibration path remains closed after calibration approval.

Show each exact job's complete prompt, reference-image scope/hashes, endpoint,
low-quality profile, full-page pipeline, cost declaration and hash. Obtain the user's single-request authorization as in provider-execution.md.
Do not infer batch spending permission from calibration or ordinary continuation.
The current implementation is serial per Run, not a concurrent batch executor.
Successful jobs are validated and reused; dispatched/unknown/failed attempts never
automatically resend. Changing attempt_id creates a separately authorized attempt.
There is no local reading-plate or glyph-overlay repair in this path. A changed
model image requires a new exact request and subsequent content review.

State is separated from calibration:

- full-deck/state.json points at the current plan and preparation manifest.
- full-deck/plans/<plan_hash>/preparation.json binds calibration and ordered pages.
- full-deck/plans/<plan_hash>/content/ retains deterministic remaining-page layers.
- full-deck/plans/<plan_hash>/composition-state.json selects remaining-page previews.
- visual-jobs/<job_hash>/ and compositions/<composition_hash>/ retain every attempt.

Reopening/reapproving calibration changes the full plan hash. Old full-deck jobs,
selections and reviews cannot enter the new plan; artifacts remain available for
audit. The current policy is conservative and does not reuse remaining-page output
across changed calibration approvals. Never clear a live writer lock to resume.

## Review And Select

```sh
node <imagegen-skill>/scripts/layout-full-review.mjs review WORKSPACE RUN_ID FONT_FILE
node <imagegen-skill>/scripts/layout-full-review.mjs inspect WORKSPACE RUN_ID FONT_FILE
node <imagegen-skill>/scripts/layout-full-review.mjs record WORKSPACE RUN_ID OPERATION_JSON FONT_FILE
```

Review writes imagegen/layout/layout-review.html and JSON, showing the entire
ordered deck, reused calibration pages, new pages, gaps, checks and annotations.
The static gallery is evidence; expose the same content in the persistent
workbench for observations, annotations and explicit submission. Apply actual
user records through the supported material/CLI path. Rebuild after changes;
browser/file existence is never approval.

Record uses the same seven checks and review-page/add-issue/resolve-issue schema
as layout-calibration.md, but the current full-deck snapshot_hash is required.
Review records live under the plan's review/ directory, isolated from calibration.
All pages, including reused calibration pages, need current whole-deck observations.
The user selects the current version by reviewing its exact composition hash.
To select a retained remaining-page version, compose its original visual input and
settings again: valid existing artifacts are reused without a new Provider call.
Calibration versions cannot be changed here; reopen calibration first.

One read-only validation pass reuses already-validated full-plan dependencies
under the Run writer, rather than re-rendering calibration for every page. The
pass is not global or persisted. Provider execution always starts a fresh input
validation before dispatch and another after response, so transport-time changes
cannot be hidden by a prior snapshot.

Issues can target a page or deck. Suggestions do not block. Issues require a new
target version and explicit recheck; another change makes the resolution stale.
Technical, fixture, provenance and unimplemented-layer blockers cannot be waived.
No automatic repair or hidden retries are implemented by this path.

## Whole-Deck Approval

The lead owns the final user decision and invokes:

```sh
node <ppt-skill>/scripts/approve-layout.mjs approve WORKSPACE RUN_ID DECISION_JSON FONT_FILE
node <ppt-skill>/scripts/approve-layout.mjs validate WORKSPACE RUN_ID FONT_FILE
```

DECISION_JSON wraps `decision`: scope=layout, decision=approve, approved_by=user,
approved_at, user_message_ref, approve_layout=true, displayed snapshot_hash,
selected_versions mapping every page ID to its current composition hash, and
deck_checks. Each deck check must explicitly pass with a nonempty evidence_ref:
style_continuity, density_balance, narrative_rhythm and material_repetition.
Use actual observations, never invented metrics or user records. Failed deck
checks should be recorded as blocking deck Issues before repair.

Approval reconstructs all current inputs, checks, selection, pixel layers and
history. It requires all pages present, current observations and zero Issues.
It writes immutable manifests/<manifest_hash>.json, layout-preview-manifest.json
and layout-lock.json. Identical decisions are idempotent, but cannot overwrite a
damaged manifest. The lock binds upstream locks, calibration, ordered versions,
review basis, exact user decision and validator source.

After locking, inspection/validation remain available; preparation, composition,
review writes and visual generation are closed. Layout-lock amendments/reopening
are not implemented yet. Do not delete the lock as a workaround. Checkpoint asks
for validate-layout-lock with the current font/runtime instead of trusting file
existence. Success routes to Flow 06 highest-quality full-page calibration;
layout approval does not itself authorize final calls. Old visual-layer locks
cannot silently satisfy the full-page pipeline contract.

## Evidence And Limits

tests/full-deck.test.mjs uses file-backed fixture input_files, intercepted HTTPS
fetch and synthetic decisions. It never calls a real gateway or proves actual
image quality, price, exact text/numbers/citations, style continuity or user
approval. Automatic image repair and lock revisions require their own supported
paths; do not infer them from these engineering tests.
