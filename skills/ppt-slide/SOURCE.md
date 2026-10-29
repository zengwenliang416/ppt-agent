# Source Notice

- repository: `https://github.com/ningzimu/image-to-editable-ppt-skill`
- pinned_commit: `fb869763127fd31ba7288d905671ffc4ea542f60`
- migration_target: `/Volumes/zwl/open_sources/ppt-agent/skills/ppt-slide`
- migration_date: `2026-09-19`; adaptation update: `2026-09-23`
- license: MIT

The migration keeps the upstream `editppt` state machine, page Manifest contract,
page-level validation, deterministic PPTX assembly, notes handling, and reset/resume
semantics. It adds the PPT Agent lock-bound preparation adapter and removes the public
generic image/PDF/scanned-PPT route, direct Codex OAuth/config reads, and independent
image-generation backend. Image generation belongs to `ppt-imagegen`.

Machine-readable provenance is in source-provenance.json. As of 2026-09-23,
public preparation invokes the Flow 06 v2 composed-slide validator before the
state builder. The local candidate adapter adds locked native text/plate/visual
mapping, fixed physical font sizing, single-page notes and plate fill opacity.
v0.5 adds the live-upstream deck adapter, immutable whole-deck review/approval/lock,
and compares assembled-deck rendering against approved page rendering. Real business
acceptance, native Microsoft PowerPoint rendering and release acceptance remain incomplete.
