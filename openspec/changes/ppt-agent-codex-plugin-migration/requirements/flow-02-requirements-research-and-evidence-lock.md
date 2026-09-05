# Flow 02 Decision: Requirements Research And Evidence Lock

## Status

- Decision state: confirmed
- Confirmed by: user
- Confirmed at: 2026-08-28
- Parent change: `ppt-agent-codex-plugin-migration`
- Scope: second plugin workflow only

This record confirms the requirements-definition and complete-research flow.
It does not approve the remaining plugin workflows, complete prototype
handoff, development baseline, or implementation start.

## Purpose And Boundary

Flow 02 converts the evidence-backed request intake from Flow 01 into an
approved PPT brief and a complete, claim-level research corpus.

It includes complete topic research rather than only lightweight background
research. A later material flow may consume this corpus or fill explicit
gaps, but it may not repeat the same general research without a named
invalidation or missing-evidence reason.

The flow starts from `request.json`, `context-inventory.json`, `route.json`,
and `workflow-state.json`. It ends only when both `research-lock.json` and
`requirements-lock.json` record explicit user approval and their hashes match
the current artifacts.

## Two-Pass Clarification

The flow uses two clarification passes:

1. Before research, ask only the minimum questions needed to bound purpose,
   audience, use context, time range, source policy, and confidentiality.
2. After research, ask only questions exposed by evidence conflicts, scope
   tradeoffs, narrative choices, or unresolved critical gaps.

Questions are asked one at a time. The workflow must not repeat facts already
established by Flow 01, workspace evidence, previous user answers, or current
research artifacts.

Each brief field records its origin as `user_explicit`, `workspace_fact`,
`external_evidence`, or `model_suggestion`. A model suggestion is never
represented as user approval.

## Research Plan And Conditional Approval

The initial clarification produces `brief-draft.json` and
`research-plan.json`.

The plan defines:

- research questions and independent tracks;
- time and freshness boundaries;
- source priority and excluded sources;
- claim criticality rules;
- query, source, time, retry, and concurrency budgets;
- completion and escalation rules.

Plan approval is conditional rather than mandatory for every run. A normal,
bounded public-web task may start automatically after the minimum brief is
confirmed.

The workflow stops for plan approval when scope is unusually broad, directions
conflict, expected duration is material, paid or authenticated sources are
requested, private or sensitive information may be involved, or the user has
imposed a strict source policy.

The decision and its reason are durable state. The workflow may not silently
use an authenticated, private, paid, or sensitive source.

## Complete Research

Research covers the subject areas required by the approved plan, including:

- domain background and terminology;
- key facts, dates, and quantitative data;
- trends and competing interpretations;
- representative cases;
- audience expectations and misconceptions;
- visual explanation opportunities;
- known risks, disagreements, and missing evidence.

Research tracks write isolated artifacts. The lead workflow merges them
serially after validation so concurrent workers never append to the same
authority file.

## Source Policy

Sources are used in this order:

1. user-provided and workspace materials;
2. official, primary, regulatory, academic, or first-party sources;
3. high-quality media and industry sources for context and independent
   cross-checking;
4. community, video, and social sources only when audience opinion, examples,
   adoption signals, or lived experience are relevant.

Community or social content cannot independently establish a high-risk fact.
Authenticated, private, cookie-backed, or paid sources require conditional
approval and their credentials or private contents are never persisted.

Source artifacts retain necessary metadata, hashes, and short evidence
extracts. The workflow does not copy complete copyrighted sources by default.

## Claim-Level Provenance

Every important factual statement receives a stable `claim_id`.

Each claim records:

- normalized statement;
- criticality;
- status;
- supporting and contradicting source ids;
- publication, effective, and retrieval dates when available;
- fact cutoff or freshness policy;
- confidence and limitations;
- allowed downstream usage;
- evidence excerpt or location pointer.

Claim status is one of `verified`, `partially_verified`, `conflicted`,
`insufficient`, or `stale`.

Later outline, page-content, chart, and speaker-note artifacts reference
`claim_id` rather than copying unsupported factual statements.

## Risk-Based Verification

Verification depth follows claim risk:

- Critical numerical, date, market, policy, regulatory, or time-sensitive
  claims prefer an authoritative primary source plus an independent
  corroborating source.
- Important cases and trends require at least one high-quality source and
  opposing evidence when credible disagreement exists.
- Contextual background may use one reliable source.

Finding a source does not automatically make a claim verified. Conflicting
sources remain visible and the workflow does not silently choose a side.

## Coverage Gate And Research Budget

Research ends through a coverage gate plus bounded budgets, not a fixed source
count or subjective declaration that the model has searched enough.

Completion requires:

- every research question has a `verified`, `conflicted`, or `insufficient`
  outcome;
- all critical claims satisfy risk-based verification;
- source diversity and freshness meet the plan;
- no unresolved critical gap remains;
- coverage and budget results are recorded.

If budgets are exhausted before the gate passes, the workflow stops and asks
the user to narrow scope, add budget, accept a named non-critical gap, or stop.

## Gap And Conflict Gate

Evidence gaps are classified by impact:

- A `critical_gap` blocks final approval when it affects a core conclusion,
  mandatory content, or required data.
- A non-critical gap may continue only after the user explicitly accepts the
  limitation, affected scope, and safer replacement wording.
- A `conflicted_claim` preserves the competing positions and sources.

Accepted gaps remain visible to every downstream phase and may not be converted
into unqualified facts.

## Final Review And Dual Lock

Flow 02 produces one local research review surface containing:

- final PPT brief;
- research coverage;
- critical claims;
- source distribution and freshness;
- conflicts;
- evidence gaps;
- recommended narrative choices.

One review interaction records two independent approvals:

- `research-lock.json` locks the research plan, sources, claims, conflicts,
  gaps, coverage, and their hashes.
- `requirements-lock.json` locks the presentation purpose, audience, use
  context, key messages, scope, constraints, page/time budget, source policy,
  and the approved research-lock hash.

The existence of `requirements.md` is not an approval gate. Resume requires
both approval fields and matching hashes.

## Style Exploration Ordering

When the user has not explicitly established a PPT style, the Flow 01
`ppt-imagegen` style-preview workflow starts only after the Flow 02 research
and requirements locks are approved.

This keeps style selection early relative to outline, layout, and final
rendering while preventing audience, purpose, or narrative changes from
invalidating an already approved style.

## Resume And Invalidation

Research tracks resume from validated state. Query hashes, canonical source
identifiers, normalized URLs, and content hashes prevent duplicate collection.

- Purpose, audience, or core-message changes invalidate the research plan,
  both locks, and affected downstream artifacts.
- Fact cutoff or source-policy changes invalidate affected tracks and claims.
- Page-count or duration changes invalidate the outline and later page work
  while preserving still-valid research evidence.
- Tone changes invalidate affected narrative and page artifacts but do not
  automatically invalidate factual evidence.
- Non-semantic wording corrections do not invalidate the research corpus.

No stale lock may be used to skip clarification or research.

## Owned Artifacts

- `brief-draft.json`
- `research-plan.json`
- `research-state.json`
- `research/tracks/<track-id>.json`
- `research/sources.jsonl`
- `research/claims.jsonl`
- `research/conflicts.jsonl`
- `research-gaps.json`
- `research-coverage.json`
- `research-report.md`
- `research-review.html`
- `research-lock.json`
- `requirements.md`
- `requirements-lock.json`

## Skill Ownership

- The lead `ppt` skill owns user questions, conditional plan approval, final
  review, approval writes, and workflow transitions.
- `ppt-research` owns plan decomposition, source retrieval, evidence
  extraction, claim normalization, verification, conflict analysis, coverage,
  and research synthesis.
- `ppt-research` may not decide user intent, approve a plan, approve a brief,
  write approval fields, or hide evidence gaps.
- The bundled research adapter may use public provider capabilities available
  to Codex, but it may not require a separately installed user research skill.

## Deferred To Later Flows

- Converting approved research into the material package consumed by outline
  planning
- Outline and page-content planning
- The user's downstream `ppt-slide` processing method
- Review and repair beyond the approved image workflow
- Delivery, PPTX/HTML output, installation, and release behavior
