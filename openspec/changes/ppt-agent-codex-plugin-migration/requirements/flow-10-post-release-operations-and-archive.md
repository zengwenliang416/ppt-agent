# Flow 10: Post-Release Operations And SpecNav Archive

## Goal

After a formal Codex plugin release, observe the exact released package,
handle discovered problems through an approved incident plan, establish stable
maintenance status, and close the SpecNav change with a traceable archive lock.

## Entry Conditions

- `release-lock.json` exists and validates for the formal release.
- The formal tag, GitHub Release, and `release/stable` resolve to the same
  verified package Hash.
- The 80-server and macOS installation receipts are present.
- The complete real Provider-backed Flow 01 through Flow 08 Canary receipt is
  present.
- The release has no unresolved publication-blocking approval.

## Observation

- Create `post-release-observation.json` bound to the formal version, immutable
  tag, exact source SHA, package Hash, `release-lock.json`, and a versioned
  global stability-threshold policy.
- Run the fixed public non-sensitive standard Deck through Flow 01 through
  Flow 08 as controlled Canary batches.
- Require at least 24 hours between batches and require three consecutive
  complete passing batches before the observation can become stable.
- Record every batch's inputs, Provider, model, Profile, dimensions, calls,
  cost, retries, repairs, outputs, Issues, locks, duration, and receipt Hash.
- A failed or incomplete batch resets the consecutive-pass counter to zero.
- Missing evidence, skipped checks, or insufficient sample data cannot be
  counted as passing.

## Feedback And Issue Handling

- Support both a local, user-reviewed `issue-report.json` feedback package and
  a GitHub Issue template.
- The local feedback package must be redacted before submission and must not
  include PPT source content, images, Provider credentials, or complete local
  logs by default.
- Both feedback paths normalize into `issue-register.json` with version,
  commit, Run ID, Flow, environment, reproduction steps, evidence, severity,
  owner, and state.
- Classify issues as blocking, severe, normal, or suggestion.
- Blocking or severe issues create an `action-required` incident and prevent
  new stable promotion, but do not automatically pause stable, roll back, or
  publish a Patch RC.
- The incident uses one versioned `incident-action-plan.json` that can approve
  stable pause, rollback target, Patch RC creation, affected-flow rechecks,
  and stable restoration conditions together.
- Human approval is required for the incident plan. CI may execute only the
  actions explicitly listed in the approved plan.
- Any material change to an approved plan creates a revision and requires a
  new approval.

## Stability And Maintenance

- Use one global, versioned stability-threshold policy across release types.
- The policy covers install/uninstall/reinstall, request routing,
  `ppt-imagegen`, `ppt-slide` editability, delivery packaging, Provider error,
  timeout and retry limits, and unresolved blocking or severe issues.
- After an approved fix, rollback, or Patch RC, restart the three-batch
  observation counter and invalidate dependent stability evidence.
- When all thresholds are met, all three batches pass, evidence is complete,
  stable resolves to the verified package, and no blocking or severe issue is
  unresolved, mark the version `maintained`.
- Write `maintenance-policy.json` and, when needed, `migration-notes.md` for
  support scope, known limitations, Patch policy, deprecation, or migration.
- Preserve all released evidence immutably; later changes use a new SpecNav
  change.

## Archive And Closure

- Before archive, verify that every issue is closed, transferred to a later
  change, or explicitly marked as non-blocking; no incident may remain
  `action-required`.
- Verify observation records, threshold policy, Canary receipts, feedback
  redaction, approval revisions, stable resolution, and all lock Hashes.
- Write `archive-lock.json` binding the change ID, final version, stable ref,
  observation completion, issue transfers, lock and receipt Hashes, successor
  maintenance changes, approvals, and archive time.
- Mark this SpecNav change `archived` only after `archive-lock.json` validates.
- New bugs, features, Provider changes, Skill changes, and migrations must
  start a new SpecNav change and cannot rewrite archived release facts.

## Failure And Resume Rules

- Preserve valid observation batches and issue history across partial failure.
- Resume only missing, failed, stale, or invalidated checks whose bound inputs
  remain unchanged.
- Invalidate dependent stability, maintenance, and archive approvals when the
  release, package, threshold policy, Canary fixture, Provider contract,
  receipt, issue disposition, stable ref, or lock Hash changes.
- Reject false completion based only on elapsed time, file existence, issue
  closure text, or a successful command without a matching receipt.

## Required Artifacts

- `post-release-observation.json`
- `issue-register.json`
- `incident-action-plan.json` and approval revisions when applicable
- `maintenance-policy.json`
- `migration-notes.md` when applicable
- `archive-lock.json`
