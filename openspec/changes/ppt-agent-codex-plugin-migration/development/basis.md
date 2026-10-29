# Development Basis

## Requirements And Prototype

- `openspec/specs/ui-design/design.md`
- `openspec/specs/system-architecture/design.md`
- `openspec/specs/frontend-backend-data-flow/design.md`
- `openspec/specs/component-architecture/design.md`
- `openspec/changes/ppt-agent-codex-plugin-migration/requirements.md`
- `openspec/changes/ppt-agent-codex-plugin-migration/acceptance.md`
- `openspec/changes/ppt-agent-codex-plugin-migration/spec-map.json`
- `openspec/changes/ppt-agent-codex-plugin-migration/component-impact-map.json`
- `openspec/changes/ppt-agent-codex-plugin-migration/prototype/handoff.md`
- `openspec/changes/ppt-agent-codex-plugin-migration/prototype/decision.json`
- `openspec/changes/ppt-agent-codex-plugin-migration/prototype/component/component-map.md`

## Handoff And Scope

User approved implementation and the baseline commit. HEAD 06d8d17 tracks all task IDs. Production changes remain governed by scope.json and the eleven serial task packets. Requirements/prototype contracts passed; entry must pass independently.

## Acceptance Baseline

The original six-assertion freeze was created during incomplete requirements discovery, before production implementation. Preserve it in acceptance-freeze-history.json. Rebase to the final 134 assertions only after reconciling legacy delivery A4/A5 with approved Flow 07/08; record this as requirements consolidation, not test weakening. Passing/evidence values remain untouched.

## Boundaries

Yao generates ppt-imagegen and ppt-slide in their plugin-owned targets. All remote release writes remain on 80-server CI. No paid calls, release, local install, archive or additional commit is implied by this entry repair.
