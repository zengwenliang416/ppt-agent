# Whole-Deck Gate

All public deck operations go through `scripts/editable-deck.mjs`, under the
shared Run writer. The adapter reconstructs the current envelope using Flow 06
pixel/approval validation, then invokes the internal Python deck engine under the
editppt writer. It validates live upstream again after the operation, using a new
layout read pass. No exported receipt flag or fixture option bypasses this gate.

```text
python3 <skill-root>/cli/editppt/cli.py run finalize EDITABLE_RUN --font-file FONT_FILE
python3 <skill-root>/cli/editppt/cli.py run review EDITABLE_RUN --font-file FONT_FILE
python3 <skill-root>/cli/editppt/cli.py run approve EDITABLE_RUN --font-file FONT_FILE --decision USER_DECISION_FILE
python3 <skill-root>/cli/editppt/cli.py run validate EDITABLE_RUN --font-file FONT_FILE
```

EDITABLE_RUN must be WORKSPACE/openspec/changes/RUN_ID/editable-ppt. The public
adapter does not accept arbitrary image/PPTX folders. PPT_AGENT_PYTHON,
PPT_AGENT_NODE and PPT_AGENT_NODE_MODULES select the already installed runtimes.

## Finalize Is Candidate Assembly

`finalize` requires every page to be recorded/accepted with complete current
evidence. It reconstructs expected page_request fields from the live envelope and
compares exact content, page order/identity, source, visual asset, font, geometry,
speaker guidance and upstream hashes. It revalidates page approval and every
recorded output hash; manually edited state cannot stand in for these artifacts.

It builds a deck only from ordered canonical page Manifests and exact structured
notes. It does not concatenate opaque page PPTX files or run arbitrary page code.
LibreOffice reads the assembled deck, exports PDF, and Poppler renders each page.
Every page's actual pixels must equal its previously approved single-page render.
Differences create a blocking Issue, not an automatic correction or waiver.

Artifacts are immutable under `final/versions/<deck_id>/`:

- deck.editable.pptx and deck.pdf
- pages/<page_id>/source.png and render.png
- review.html, validation.json and receipt.json

final/deck-selection.json selects the current receipt. Repeat finalize revalidates
and reuses it. Candidate validation keeps passed:false pending user approval.
The version binds all runtime Python/adapter source hashes, renderer binaries and
versions, Skill/plugin/CLI metadata, upstream hashes and every page artifact.
Changing implementation, fonts, tool configuration, content or provenance requires
fresh reconstruction/review, not a silent upgrade of an old lock.

## Whole-Deck Decision

`review` returns required_checks. The decision contains exactly:

- approved_by: "user", scope: "editable-deck", decision: "approve"
- user_message_ref and approved_at (actual timestamp with timezone)
- approve_editable_deck: true and accept_powerpoint_unverified: true
- deck_id, deck_hash and review_hash returned by the current review
- checks, with one {result:"pass", evidence_ref: actual observation} for each of
  page_order, exact_content_and_notes, visual_continuity, typography_wrapping,
  visual_assets, object_editability and zero_issues

Do not manufacture observations or treat permission to develop as approval of a
deck. A known synthetic input cannot be approved via the public preparation gate.
Whitebox tests use explicitly synthetic envelopes/decisions and are not real
upstream or user approval evidence. LibreOffice output remains distinct from
Microsoft PowerPoint playback; accepting that limitation must be explicit.

## Lock And Recovery

Explicit approval publishes final/validations/<hash>.json, approvals/<hash>.json
and editable-ppt-lock.json, then marks pages accepted and the Run complete. The
lock contains the exact immutable output/validation paths, hashes, full basis,
native/bitmap counts, font/asset provenance, renderer/source versions, zero Issues
and the user decision. final/run_summary.json is derivative, never lock authority.
This is Flow 07 completion, not release, external publication or Flow 08 delivery.

Repeating an identical valid decision revalidates immutable history and completes
interrupted status publication. A different decision cannot overwrite a lock.
Interrupted candidate-folder publication can leave an orphan that blocks reuse;
explicit reopen/repair is not yet implemented. Never delete a stale lock or orphan
silently to restart. Invalidate and diagnose changed dependencies first.

`validate` rebuilds the expected package and compares every uncompressed ZIP part,
including notes, relations and media. It rechecks PDF text/fonts, rerenders saved
PDF pages, compares page pixels and all evidence/approval hashes, and then the
Node gate validates current upstream again. Cooperating writers are serialized;
malicious external processes can still modify files outside the protocol. If the
post-operation upstream check fails, no success is returned; persisted artifacts
must be treated as stale and revalidated, not automatically delivered.

Read-only review HTML is immutable and intentionally says candidate even after
approval; `run validate` is the current state authority. Browser screenshots and
HTML existence cannot approve the deck. Do not substitute Pillow previews or
silently switch rendering engines when dependencies are unavailable.
