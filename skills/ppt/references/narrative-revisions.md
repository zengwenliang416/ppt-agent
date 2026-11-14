# Approved Narrative Revisions

The lead owns revision authorization. A revision decision permits the reviewed
mutation and invalidation, not automatic approval of the revised deck.
Use `scripts/amend-narrative.mjs` from the lead Skill. All examples/test approvals
are synthetic; never reuse them as user authorization.

## Request And Review

Input JSON contains a request with schema_version=1, kind=narrative or page,
and operation. Operation uses the existing typed narrative/page operation
contract, including its current before_hash, actor=user, timestamp and reason.

- kind=narrative requires a valid narrative lock and supports the eight structure
  operations in the content Skill's narrative contract. It invalidates both Flow
  04 locks and removes the active page-spec document from use.
- A `set-page-designs` narrative operation can submit one complete set of
  page-specific visual plans for one impact review. It cannot change page
  identities, conclusions, order or upstream inputs. Its confirmation reopens
  the narrative and page-spec approvals; neither is automatically approved.
- kind=page requires a valid whole-deck page-spec lock. It uses edit-copy,
  edit-speaker, set-layout or set-review-status, keeps the narrative lock, and
  invalidates only the whole-deck page-spec lock. The changed page becomes
  needs-change; unaffected page objects remain byte-equivalent.

Run `preview WORKSPACE RUN_ID INPUT_JSON`. This writes revision-review.json and
revision-review.html with the exact proposed after-state, reason, invalidated
locks, changed/reusable/review-required/new/removed page IDs and review_hash.
It does not mutate the active plan, page specs or approvals. Build the same
`workbench/index.html` and open the narrative/pages node's controlled-revision
view. It shows the exact current/candidate differences, complete page designs
and data bindings, changed/reusable pages, retained items, invalidated locks and
`review_hash`. The separate preview HTML is internal evidence only, not another
user review entry. Superseded proposals are retained under revision-proposals/.

Saving a design edit on an approved narrative/page in the workbench prepares
the same official proposal; it does not overwrite the approved page. The user
must explicitly submit the revision confirmation in this workbench view.
Draft checkboxes are not approval. Offline capture-material/apply-material and
the service's durable material-operation endpoint share identity, snapshot,
proposal-hash validation and receipts. Old snapshots, replaced proposals,
cross-Run input and conflicting identities are refused. An uncertain dispatch
cannot be retried under a new submission ID; reconcile its original transaction.

Then add decision to the input and run `apply WORKSPACE RUN_ID INPUT_JSON`:

```json
{
  "scope": "narrative-revision",
  "decision": "approve",
  "approved_by": "user",
  "approved_at": "<actual decision timestamp>",
  "user_message_ref": "<actual user decision reference>",
  "review_hash": "<displayed review hash>"
}
```

Apply recomputes the proposal under the writer lock. Changed input, upstream
locks, current artifacts or a stale decision must fail rather than broaden
the user's authorization. This CLI records a local decision; it is not an
independent authentication system.

## Active Artifacts And Recovery

Public artifact paths remain unchanged under narrative/. Revoked locks and
superseded active page specs are explicitly JSON null, not successful locks.
The full source documents, old approvals, target documents, request, impact and
decision remain in a content-hashed revisions/<hash>.json record. Records link
to previous revisions. Do not manually delete a lock to reopen editing.

revision-state.json is a pending/complete transaction checkpoint. It is written
pending before canonical replacements and complete only after all replacements.
Validators, review rendering, mutations and resume reject pending revisions.
Each individual file replacement is atomic; this is a journaled multi-file
update, not a filesystem-wide atomic transaction.

On an interrupted write, run `recover WORKSPACE RUN_ID`. Recovery uses the already
recorded decision and only accepts files matching either that transaction's
source or target. Changed candidates, upstream material, unrelated file edits
or corrupt authorization records block recovery without overwriting them.
Then run the normal checkpoint/lock validators. Recovering an already complete
transaction is a no-op, not proof that later edits are valid.

A force-killed process may leave the shared `.research-write-lock` directory.
The current recovery command does not guess ownership or automatically remove
this lock. Reconcile the abandoned writer separately before recovery; never
remove a possibly live writer's lock. Fault-injection tests cover write errors
whose finally block releases the writer, plus partially applied journal replay.

## Targeted Page Reuse

After a narrative revision, explicitly approve the new narrative through the
normal fishbone/lead approval path. Run `reuse-preview WORKSPACE RUN_ID` to
recalculate reusable pages against the current approved plan, not a stale
impact report. Reuse requires unchanged upstream inputs, ready source pages,
matching page semantics/section and matching predecessor/successor context.
Candidate, framework or deck core-message changes require re-review of all pages.

Run `reuse-pages WORKSPACE RUN_ID INPUT_JSON` with reuse_hash and replacements.
Replacements must contain exactly the full page specs for every review-required
or new page. The runtime fills reusable pages from the retained source; the
caller cannot replace those pages through this command. New/revised specs enter
needs-change even when the caller submits ready. After reviewing them, use the
normal page operations to set readiness and obtain fresh whole-deck approval.
Alternatively, regenerate the complete page-spec document through the existing
pages command after the new narrative lock.

Page-only revisions carry a generation hash. Returning a title to its old text
does not restore an old document hash or make an old approval valid. Narrative
history must descend from the current authorized revision; restoring obsolete
canonical files cannot revive the superseded approval generation.

## Boundaries

This path does not amend purpose/audience, requirements budgets, material
permissions or style. Route those changes to their own upstream workflow.
The workbench exposes locked design edits and official CLI proposals through
one controlled-revision subview. Confirmation authorizes only the displayed
mutation and invalidation. Normal narrative/page reapproval remains separate.

Runs with layout, final-image, editable-PPT or delivery locks are blocked with
downstream-revision-not-supported until those consumers implement targeted
invalidation. No downstream file is deleted or regenerated here, no paid API
is called, and structural validation does not establish semantic factual truth.
