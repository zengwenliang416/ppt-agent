# Material Pack Contract

All commands accept workspace and Run ID; preview/build also read an input JSON.
The input has assets, modules, datasets and optional explicit_review/decision.

## Assets

Each asset provides asset_id, workspace-relative path, source, owner, license
(authorized/open/unknown), license_basis, sensitivity (public/private/sensitive/
unknown), priority (must-use/recommended/reserve/forbidden), reason and four
explicit boolean permissions: local_analysis, provider_reference, final_embed,
external_publish. Rights statements are declarations, not proof of ownership.

Only files permitted for local analysis are read. The current reader caps each
file at 16 MiB, rejects symlinks and traversal, and records missing or unavailable
files instead of dropping them. Larger files require a future explicit streaming
or inspection path. Selected assets require usable public snapshots and final
embed permission; unknown/private inputs are blocked from automatic copying.

## Modules

Each module contains module_id, message, priority, reason, audience_relevance,
intended_use (matching Claim.allowed_usage), claim_ids, conflicting_claim_ids,
dataset_ids, asset_ids, covers, conflicts, limitations, estimated_seconds,
estimated_pages, density, visual_complexity and visual_forms. Quantitative
modules set quantitative=true and require a dataset. No page_index, slide_number,
section_order or final layout may be assigned here.

Must-use coverage comes from the approved Brief's must_use list and explicitly
required inventory assets. Active modules are must-use and recommended; reserve
and forbidden entries remain in the full inventory without snapshots.

## Data

Each dataset has dataset_id, version, definition, units, time_range, fact_cutoff,
missing_policy (reject/keep-null), claim_ids, source_ids, verification
(status=source-verified/evidence_ref), columns, original_rows and transformations.
Values are not inferred from images or guessed. The source verification field
records prior checking; it does not make the checker a fact-verification model.

The current deterministic transformation is scale with column, factor, reason
and output_units. Arbitrary formula evaluation and undeclared derivations are
rejected. Output rows and input/output hashes are recomputed before validation.
The fact cutoff must match the locked research plan. Original units stay in
units; per-column output_units records the converted values' units.

## Style, Decision And Freeze

Initial style support uses requirements-lock.brief.fields.style with
origin=user_explicit; its complete field hash is bound into the freeze.
No style is guessed. Style-candidate approval is not yet handled by this runtime.

Missing required items, forbidden assets, unsupported Claims and missing style
block freezing. Overload or explicit review prompts a material-pack decision
bound to package_hash, approved_by=user, decision=approve, user_message_ref,
approved_at and accepted_reasons. The lead records that actual user interaction.
Approval does not waive a missing source or forbidden use.

material-freeze.json lives under materials/. Its hashes cover selected snapshots,
inventory, rights policy, content modules, datasets, coverage, pack and review.
The normal automatic path records approval_required=false, never user approval.
Changed upstream locks, source bytes, policies or selected files invalidate the
freeze. Frozen packages cannot be overwritten by this initial runtime.
