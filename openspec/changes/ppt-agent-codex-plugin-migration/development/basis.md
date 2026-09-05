# Development Basis: ppt-agent-codex-plugin-migration

## Requirements Reference

- `openspec/changes/ppt-agent-codex-plugin-migration/requirements.md`
- `openspec/changes/ppt-agent-codex-plugin-migration/acceptance.md`
- `openspec/changes/ppt-agent-codex-plugin-migration/spec-map.json`
- `openspec/changes/ppt-agent-codex-plugin-migration/component-impact-map.json`

## Prototype Reference

- `openspec/changes/ppt-agent-codex-plugin-migration/prototype/handoff.md`
- `openspec/changes/ppt-agent-codex-plugin-migration/prototype/decision.json`

## Handoff Reference

Development is allowed only after the prototype handoff and decision are valid.

## Component Architecture Constraint

Implementation must preserve high cohesion and low coupling. Any duplicated UI,
state, validation, formatting, or domain behavior that meets the extraction rule
must become a shared component, hook, utility, or service.
