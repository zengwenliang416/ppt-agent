# Research Contract

The examples used in tests are synthetic, never actual retrieval evidence.

## Input

`prepare` accepts `{brief, plan}`. Brief is `{fields: {name: {value, origin,
evidence_ref}}}`. Origins: user_explicit, workspace_fact, external_evidence,
model_suggestion. Pre-research requires purpose, audience, use_context,
time_range, source_policy and confidentiality. Final review additionally
requires key_messages, scope, page_budget and duration_minutes.

Missing or model-suggested intake fields are collected in `brief-form.html`,
not one chat question at a time. `brief-form` writes that page. `apply-brief`
accepts the saved `ppt-brief-response.json`: schema_version 1, stage brief,
decision provide-fields, approvals_written false, and the review_hash of the
brief basis shown to the user. It records only those open fields as
user_explicit on `brief-draft.json`. It does not write a research plan or any
approval lock. A response bound to an older brief is rejected.

The plan has questions (id/question/critical), tracks (id/question_ids),
fact_cutoff, budgets (queries/sources/seconds/retries/concurrency), source_policy
(allowed_tiers/max_age_days), and explicit boolean risks:
broad_scope, conflicting_directions, long_running, paid, authenticated,
private, sensitive, strict_sources.

`budgets.seconds` is the assistant's estimate of research effort, not a hard
deadline. Exceeding it produces `research-time-estimate-exceeded` in coverage
warnings; it never makes an otherwise valid corpus unreviewable. Actual usage
is retained exactly. It does not change request, source, retry, concurrency,
Provider-cost or user-approval constraints.

Only a separately explicit user time requirement may create
`time_limit: {seconds: <positive integer>, origin: "user_explicit",
user_message_ref: <actual user requirement reference>}` in the research plan.
Approving a plan containing an assistant estimate is not that requirement.
A user time limit is bound into plan approvals and track request hashes;
exceeding it adds `research-time-limit-exceeded` to blocking issues. An assistant
must not invent the source, remove the limit, or lower measured usage to pass.
Inspect progress before starting additional research and preserve completed
evidence when a hard limit is reached. These validators check recorded usage;
they do not kill an in-flight browser request or measure elapsed time themselves.

`aggregate` accepts `{tracks: [...]}`. Each track contains track_id, sources,
claims, gaps, outcomes and actual usage. See tests/research.test.mjs in the
source repository for a runnable synthetic fixture.

Sources have source_id, tier, access, publisher, independence_key, location,
evidence_ref, content_hash, retrieved_at and published_at/effective_at. Claims
have claim_id, statement, criticality, status, supporting, contradicting,
evidence_ref, limitations and allowed_usage. Gap records include gap_id,
question_id, severity, description and safer_wording. Set gap `category` to
`sources`, `data`, `uncertainty`, `assets`, `scope`, or `other` based on its actual
subject; unspecified items remain in other, without guessing from prose. Outcomes bind question_id,
status and claim_ids. Actual usage records queries, seconds, retries and
peak_concurrency. Missing facts are not invented to satisfy the schema.

## User Decisions

Only the lead captures approval. Plan decisions bind scope=research-plan,
approved_by=user, decision=approve, user_message_ref, approved_at and plan_hash.
Final decisions use scope=research-and-requirements and independently set
approve_research=true and approve_requirements=true, binding the displayed
research_hash, requirements_hash and accepted_gap_ids. The CLI is a local
recording tool, not an authentication mechanism. A fabricated user_message_ref
does not constitute authorization.

When the initial Brief did not specify `key_messages`, research may supply them
in a separate final Brief passed to `build-research-review.mjs`, preserving the
initial brief-draft and approved plan. This added field must use origin
model_suggestion or external_evidence, an evidence_ref, and a nonempty unique
claim_ids list referring to current verified claims. It remains pending human
review and is bound into requirements_hash. Existing initial key_messages and
the other planning fields cannot be silently replaced through this path.
Never add this field directly to the already planned brief-draft: doing so
changes the original planning basis. Preparing the final review does not write
research or requirements approval locks.

The canvas presents category summaries with expandable complete details. Only
identical limitation wording is merged for display; all original IDs remain.
One unchecked-by-default batch confirmation accepts the current complete set,
while research and requirements remain separate confirmations. The submitted
accepted_gap_ids still must exactly match every current required ID, and the
content/research hash rejects stale decisions. Batch acceptance never waives a
blocking critical gap. Changed content resets the UI confirmations; changed,
added and removed limitations are highlighted when reopening within the session.

## Resume And Limits

Lock verification recomputes coverage from track evidence and validates the
canonical ledgers, final Brief and both hashes. A partial dual lock cannot
resume downstream. Changed planning semantics require a new plan; the runtime
rejects replacement of an existing different plan rather than erasing history.

`progress` reports missing, unverified, needs-repair or reusable tracks and
their request hashes. `save-track` accepts `{track, request_hash}`, records a
result receipt and treats identical resubmission as reuse. `aggregate-saved`
requires a matching receipt for every track and checks the combined budget.
Changing an existing track result is rejected until an explicit revision
workflow is implemented. No usage is silently reset.

Coverage reports separate `warnings` from blocking `issues`, with a `time`
summary containing estimated/used seconds, the explicit user limit (or null),
and both exceedance flags. Aggregation retains prior coverage and state under
research/history/evaluations before updating the current derived result. To
re-evaluate a completed, unlocked corpus under the estimate policy, run
`aggregate-saved`; it reuses matching track receipts, original source evidence,
plan approvals and usage. This neither approves the results nor reruns retrieval.

Source IDs deduplicate identical records. Canonical URLs strip fragments and
known tracking parameters, sort meaningful query parameters, and prevent the
same document from being counted twice as independent corroboration. This does
not establish actual publisher independence or deduplicate unseen web queries.

## Risk-Based Verification Assessment

Unclassified critical claims require an authoritative primary source and
independent corroboration. Do not invent a second source or change criticality
to pass this check. Criticality describes importance to the presentation;
verification risk describes the consequences of treating the claim as true.
The plan may set `source_policy.critical_verification=independent_required` to
require corroboration for every critical claim; `risk_based` allows the bounded
routes below. `risks.strict_sources` controls plan approval, not an implicit
two-source requirement.

For standard-risk historical records and attributed findings, the lead may
record a separate assessment using `research.mjs assess WORKSPACE RUN_ID INPUT`.
This is research work, not approval. The input is:

```json
{
  "schema_version": 1,
  "plan_hash": "hash of current plan",
  "track_hashes": {"track-id": "hash of current immutable track"},
  "claims": [{
    "claim_id": "claim-id", "kind": "primary_record", "risk": "standard",
    "source_ids": ["primary-source-id"], "rationale": "Why this evidence route fits",
    "attribution": "According to the dated primary record",
    "limitations": ["No independent measurement has been verified"],
    "allowed_usage": ["Only as an attributed historical observation"]
  }],
  "questions": []
}
```

`kind` is `primary_record`, `derived_calculation`, `attributed_report`, or
`independent`; `risk` is `standard` or `high`. High-risk medical, safety,
financial, legal/regulatory and unqualified causal conclusions still require
independent corroboration. An attributed report establishes what the source
reports, not that its causal interpretation is certain. Preserve its uncertainty.

`derived_calculation` additionally requires `method` and `artifacts` with
`role` (`data`, `method`, `result`), Run-relative `file`, and byte `sha256`.
All three roles are required; an original data file must match the hash of a
supporting source. The lead actually reruns the calculation and reviews the
result before recording the assessment. The runtime checks file hashes and
bindings, not the semantics of arbitrary calculation code, and never executes
submitted code automatically. Changed files invalidate review and locks.

Each critical claim using a bounded primary-source route adds a named
`verification-<claim_id>` limitation. It must be explicitly accepted in the
research review; its restrictions are projected into the canonical claim's
limitations/allowed_usage for downstream consumption. Core claims still need
verified status, primary evidence, and no contradictions.

A critical question may include important/contextual claims without making
them critical. A noncritical conflict within it requires an explicit `questions`
entry: `question_id`, affected noncritical `claim_ids`, matching noncritical
`gap_ids`, and an impact `rationale`. All linked core claims must remain verified;
an insufficient core answer, critical conflict or critical gap cannot be waived.
The original conflicted outcome and source positions remain visible.

Assessments bind the current plan and all track hashes. Prior assessments and
evaluation results are archived by hash. Re-run `aggregate-saved` after `assess`;
the original tracks, sources, usage and plan approval are retained. `readiness`
and the checkpoint recompute live evidence and report blocked, aggregation
required, or awaiting review. Nothing in this path grants user approval.

The lead's `amend-requirements.mjs preview|apply` supports page count, duration,
tone and wording fields. Preview returns affected downstream artifacts and exact
before/after fingerprints; apply requires a user requirements-amendment decision.
The old requirements lock is retained by hash and the research lock remains
byte-identical. Purpose, audience, scope and other semantic changes return
research-replan-required without modifying the approved Run.
