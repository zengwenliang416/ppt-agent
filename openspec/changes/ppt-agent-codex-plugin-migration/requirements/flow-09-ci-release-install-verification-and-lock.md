# Flow 09 Decision: CI Release, Install Verification, And Lock

## Status

- Decision state: confirmed
- Confirmed by: user
- Confirmed at: 2026-08-30
- Parent change: `ppt-agent-codex-plugin-migration`
- Scope: ninth plugin workflow only

This record confirms the governed release workflow after implementation and
verification are complete. It does not authorize an immediate server
connection, commit, push, tag, GitHub Release, marketplace update, install,
credential use, rollback, archive, or deployment.

## Purpose And Boundary

Flow 09 turns one verified repository commit into an auditable Codex plugin
Release Candidate, proves the installed plugin in both the 80-server CI
environment and a new macOS Codex task, promotes the approved candidate to a
formal GitHub Release and stable repository marketplace channel, and writes a
final `release-lock.json`.

It owns:

- release request normalization;
- semantic version and RC policy;
- the 80-server CI release state machine;
- reproducible plugin packaging and supply-chain evidence;
- two explicit user approval gates;
- Git tag, GitHub Prerelease, and GitHub Release creation by CI;
- repository marketplace RC and stable channel management;
- clean-environment server and macOS Codex installation verification;
- a real Provider-backed fixed-deck Canary for every RC;
- clean migration guidance from the Claude `1.x` plugin to Codex `2.x`;
- emergency stable-channel rollback and forward Patch recovery;
- immutable release records and final release locking.

It does not:

- release from an uncommitted or dirty local worktree;
- let the local Codex task create remote tags or Releases;
- publish directly from an ordinary `main` merge;
- publish to a public hosted plugin marketplace;
- deploy a hosted service;
- bundle credentials;
- mutate or delete an immutable released tag or Release;
- keep active Claude and Codex runtime contracts in parallel;
- archive or close the SpecNav change unless a later workflow confirms that
  boundary.

## Official Codex Distribution Evidence

The design is based on the current official Codex plugin documentation:

- `https://developers.openai.com/codex/plugins`
- `https://developers.openai.com/codex/plugins/build`
- `https://developers.openai.com/codex/plugins/marketplace`
- `https://developers.openai.com/codex/plugins/spec`

The release workflow MUST verify the current official contract again during
implementation and before each release. Documentation drift is a blocking
Issue rather than a guessed compatibility adjustment.

## Release Identity And Version Policy

The first formal Codex-only plugin release is `v2.0.0`.

The release uses strict SemVer:

- incompatible runtime or public contract changes increment Major;
- backward-compatible capabilities increment Minor;
- backward-compatible fixes increment Patch.

Every version, including Patch versions, MUST first publish one or more
`vX.Y.Z-rc.N` candidates.

The same version number MUST appear consistently in:

- `.codex-plugin/plugin.json`;
- `.agents/plugins/marketplace.json`;
- package metadata and generated registry indexes;
- `release-request.json`;
- RC and final Manifests;
- Git tag and GitHub Release;
- install and release receipts;
- documentation and Changelog.

No tag or version number may be reused.

## Release Authority

The 80-server CI service is the only actor allowed to:

- create RC and formal Git tags;
- create or update GitHub Prereleases and Releases;
- upload release attachments;
- update RC or stable marketplace refs;
- perform an emergency stable-channel rollback;
- write CI-signed release and rollback receipts.

The local Codex task may:

- prepare and validate `release-request.json`;
- present candidate evidence;
- coordinate user approvals;
- run the macOS installation and Canary verification after explicit approval;
- write local receipt inputs;
- never perform the remote release actions itself.

CI credentials MUST use the server secret store, least privilege, redacted
logs, short-lived access where supported, and explicit repository scope.
Credentials, tokens, authorization headers, private keys, and secret values
MUST NOT enter repository files, artifacts, reports, prompts, or release
attachments.

## Unique Release Trigger

An ordinary `main` merge MUST NOT create an RC.

The only release entrypoint is a versioned `release-request.json` committed to
the repository. It records:

- schema version and request id;
- target version and RC number;
- exact source commit SHA;
- expected clean-tree and branch state;
- required SpecNav, OpenSpec, Codex, Yao, static, unit, red-team, E2E, sensory,
  packaging, install, and Canary gates;
- fixed Canary fixture version;
- Provider configuration class without credentials;
- call, cost, repair-reserve, duration, and concurrency budgets;
- RC and stable refs;
- expected last-known-good version;
- artifact profile;
- required approvers;
- request author, time, reason, and Changelog reference.

Changing the request after candidate creation invalidates the candidate and
requires a new request id and RC number.

## CI Candidate Build

The 80-server CI runner MUST:

1. fetch the exact requested commit;
2. prove the checkout is clean and the commit is reachable from the allowed
   release source;
3. validate every version field and release-request Hash;
4. run Foundation, Requirements, Prototype, Development, Verification, and
   Operations contracts required by the final SpecNav workflow;
5. run OpenSpec strict validation;
6. run official Codex plugin and Skill validation;
7. run both Yao Governed Skill release gates;
8. run static, unit, red-team, deterministic E2E, sensory, path-resolution,
   package/install, upgrade, drift, and clean-migration tests;
9. build the release archive in a clean isolated environment;
10. create the complete release evidence package;
11. write `release-candidate-manifest.json`;
12. stop at `rc_ready_for_approval`.

No failed, skipped, warning-accepted, missing, stale, or Hash-mismatched
mandatory gate may produce an approvable candidate.

## Complete Verifiable Release Package

Every RC and formal GitHub Release includes:

- the plugin archive;
- `SHA256SUMS`;
- `release-manifest.json`;
- an SBOM;
- source commit, builder, operating system, runtime, dependency, and tool
  provenance;
- SpecNav and OpenSpec results;
- Codex plugin and Skill validation;
- Yao governance, trust, eval, drift, package/install, and Review Studio
  evidence;
- static, unit, red-team, E2E, sensory, and clean-install reports;
- fixed-deck Canary manifest and validation summary;
- macOS Codex installation receipt when available for that stage;
- Changelog and migration guide;
- known limitations and rollback target.

GitHub-generated source archives are not substitutes for the plugin archive or
release Manifest.

## First Approval Gate: Publish RC

Before publishing the RC, the lead workflow presents:

- target version and RC number;
- exact source commit;
- package Hash;
- complete gate results;
- missing or unavailable evidence;
- Provider call and cost budget;
- Canary fixture version;
- known risks;
- stable rollback target;
- proposed Git tags, refs, and external writes.

Explicit user approval writes `rc-publication-approval.json`.

Only then may the 80-server CI:

- create the immutable RC tag;
- create the GitHub Prerelease;
- upload the complete verifiable package;
- advance the isolated RC marketplace ref;
- write `rc-publication-receipt.json`.

## Fixed Full-Deck Release Canary

Every RC MUST run a complete real Provider-backed PPT workflow. Offline
fixtures remain mandatory but cannot replace this Canary.

The Canary uses:

- a fixed public and non-sensitive topic;
- versioned source materials and datasets;
- fixed requirements, page specifications, and coverage expectations;
- representative style selection;
- low-quality layout calibration and whole-deck layout locking;
- highest-quality three-page calibration and full-deck generation;
- native and standard-4K provenance;
- object-level editable PPT reconstruction;
- standard-professional final delivery;
- every Flow 01 through Flow 08 lock.

The Canary MUST cover at least:

- a cover;
- a section or transition page;
- a text-and-visual page;
- a data-backed chart or table;
- a complex layout;
- an image-heavy page;
- speaker notes;
- one page using an independent bitmap object;
- final PPTX, HTML, validation summaries, and delivery lock.

Each RC records real calls, model and Profile, observed dimensions, Provider
responses, costs, retries, repairs, elapsed time, output Hashes, Issues,
Suggestions, and final locks without persisting credentials.

Budget, timeout, pricing, Provider, model, Profile, or contract drift is a
blocking Issue. CI MUST NOT silently switch models, reduce quality, replace the
real Canary with mocks, or reuse an older Canary receipt.

## Dual Installation Verification

RC promotion requires both environments.

### 80-Server CI

The server verifies:

- archive and checksum integrity;
- installation from the exact RC repository ref;
- package-relative execution outside the source checkout;
- plugin and Skill discovery;
- headless deterministic workflow fixtures;
- uninstall, reinstall, and targeted upgrade behavior;
- no dependency on user-global Skills or caller cwd.

### macOS Codex

After RC publication approval, a clean macOS verification session:

- adds or refreshes the repository marketplace at the exact RC ref;
- installs the plugin;
- opens a new Codex task;
- verifies natural-language PPT routing to the `ppt` Skill;
- verifies bundled Skill discovery;
- runs package-relative commands outside the repository;
- runs the complete fixed real Canary;
- verifies uninstall and clean reinstall;
- writes `macos-install-receipt.json` and the Canary receipt.

The macOS receipt MUST bind the plugin archive Hash, RC tag, marketplace ref,
Codex version, platform, install paths, discovered Skills, commands, new-task
identity, Canary locks, outputs, and result.

## Second Approval Gate: Promote Formal Release

Formal promotion requires:

- current `rc-publication-approval.json`;
- CI candidate and publication receipts;
- passing 80-server install receipt;
- passing macOS new-task install receipt;
- complete passing fixed-deck Canary;
- zero blocking Issues;
- no changed RC inputs;
- a valid promotion diff.

The promotion diff may change only:

- RC version fields to the final SemVer;
- allowlisted version indexes;
- Changelog release headings and dates;
- generated release metadata that is deterministically derived from those
  fields.

Skill logic, scripts, prompts, templates, assets, tests, schemas, dependencies,
and runtime behavior MUST remain Hash-identical. Any non-allowlisted change
requires `rc.N+1`.

Explicit user approval writes `formal-release-approval.json`.

## Formal Release And Stable Channel

After the second approval, the 80-server CI:

1. validates the metadata-only promotion diff;
2. reruns every mandatory gate;
3. creates the immutable formal tag;
4. creates the GitHub Release;
5. uploads the complete verifiable package;
6. installs from the exact formal tag in a clean environment;
7. verifies package, discovery, routing, and a bounded post-release smoke;
8. advances `release/stable` only after the formal-tag installation passes;
9. installs from `release/stable` and verifies it resolves to the exact formal
   package Hash;
10. writes `formal-release-receipt.json` and
    `stable-channel-receipt.json`.

`main`, the RC ref, and `release/stable` have separate responsibilities.
Unreleased `main` commits and RC commits MUST NOT enter the stable channel.

## Clean Migration From Claude 1.x

Codex `2.x` uses clean installation rather than an in-place compatibility
layer.

The migration guide MUST:

- identify and disable or uninstall the active Claude `1.x` plugin entrypoints;
- remove active Claude commands and runtime discovery from the new package;
- install the Codex repository marketplace and plugin;
- require a new Codex task after installation;
- detect and report conflicting active installations;
- preserve historical Run directories without rewriting them;
- resume a historical Run only when it satisfies the current lock contracts;
- never auto-edit user configuration, credentials, or historical artifacts.

Long-term parallel Claude and Codex runtime support is forbidden.

## Emergency Rollback

Tags, GitHub Releases, Manifests, checksums, and receipts are immutable
historical evidence and MUST NOT be deleted, overwritten, or reused.

For a blocking released defect:

1. create `rollback-request.json` with affected version, evidence, impact,
   target last-known-good version, and recovery plan;
2. require explicit emergency user approval;
3. have 80-server CI verify the target package and receipts;
4. move `release/stable` back to the last-known-good release;
5. verify installation from the rolled-back stable ref;
6. write `rollback-receipt.json`;
7. create a new Patch release request and complete the full RC workflow to
   move forward again.

Deleting a bad tag or Release, republishing the same version, or hiding its
evidence is forbidden.

## Failure, Resume, And Invalidation

Every attempt records:

- request and attempt id;
- stage;
- source commit and input Hashes;
- exact failed gate, environment, file, external write, or install step;
- completed immutable outputs;
- retryability;
- rollback target;
- next action.

Resume reruns only safe, incomplete, failed, stale, or invalidated steps while
revalidating all immutable upstream evidence.

Invalidation rules include:

- source commit, version, RC number, request, package, dependency, tool,
  marketplace schema, plugin schema, Skill, test, Canary fixture, Provider,
  model, Profile, budget, or required-gate change invalidates the candidate;
- package Hash change invalidates every install and approval receipt;
- macOS or server install failure blocks formal promotion;
- non-allowlisted RC-to-final diff requires a new RC;
- formal Release or stable-ref mismatch blocks release locking;
- rollback or stable-ref movement invalidates the prior stable receipt but
  preserves the immutable formal release evidence.

## Flow 09 State

```text
release_request_draft
  -> release_request_validated
  -> ci_candidate_building
  -> rc_ready_for_approval
  -> rc_publication_approved
  -> rc_published
  -> ci_install_verified
  -> macos_install_verification
  -> full_canary_verified
  -> formal_release_ready_for_approval
  -> formal_release_approved
  -> formal_release_published
  -> formal_tag_install_verified
  -> stable_channel_promoted
  -> stable_install_verified
  -> release_review
  -> release_locked
```

## Flow 09 Artifacts

```text
openspec/changes/ppt-agent-codex-plugin-migration/release/
  release-request.json
  release-attempts.jsonl
  release-candidate-manifest.json
  rc-publication-approval.json
  rc-publication-receipt.json
  ci-install-receipt.json
  macos-install-receipt.json
  canary/
    fixture-manifest.json
    canary-run-manifest.json
    validation-summary.json
    locks-manifest.json
  formal-release-approval.json
  formal-release-receipt.json
  stable-channel-receipt.json
  rollback-request.json
  rollback-approval.json
  rollback-receipt.json
  release-lock.json
```

## Release Lock

`release-lock.json` is written only after:

- the formal tag and GitHub Release exist and match the approved commit;
- every attachment and checksum matches the final Manifest;
- both installation environments pass;
- the real fixed-deck Canary passes;
- `release/stable` resolves to the exact formal package;
- all blocking Issues are zero;
- the second explicit user approval remains current.

The lock binds:

- release request and approvals;
- source commit, version, RC, tags, Release id, URLs, and refs;
- package, attachment, checksum, SBOM, Manifest, and report Hashes;
- CI environment and tool versions;
- 80-server and macOS install receipts;
- Canary fixture, calls, costs, outputs, locks, and validation Hashes;
- stable-channel resolution;
- last-known-good and rollback state;
- zero-Issue state;
- user acceptance and time.

Before this lock, the system MUST NOT claim the plugin release is complete.

## Remaining Boundary

Flow 09 does not decide whether a separate archive, post-release monitoring,
deprecation, change closure, or long-term maintenance workflow follows
`release-lock.json`. Those remain pending later discussion.
