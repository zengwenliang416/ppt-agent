# Flow 08 Decision: Final Delivery Package And Lock

## Status

- Decision state: confirmed
- Confirmed by: user
- Confirmed at: 2026-08-30
- Parent change: `ppt-agent-codex-plugin-migration`
- Scope: eighth plugin workflow only

This record confirms the final delivery packaging workflow after a valid
`editable-ppt-lock.json`. It does not approve plugin installation, release,
deployment, archive, development, implementation, or any later operational
workflow.

## Purpose And Boundary

Flow 08 transforms the approved object-level editable PowerPoint deck into a
validated, atomic, user-facing delivery package.

It owns:

- delivery request normalization;
- final input-lock validation;
- exact copying of the approved editable PPTX;
- HTML preview construction from Flow 07 reconstructed previews;
- Markdown speaker-note export from approved notes;
- optional PDF export from the editable PPTX;
- optional standard-4K page-image packaging from Flow 06 selected versions;
- package staging, validation, atomic replacement, and targeted resume;
- `delivery-manifest.json`;
- explicit final user acceptance and `delivery-lock.json`.

It does not:

- rebuild or edit the PowerPoint deck;
- regenerate page images;
- change copy, data, notes, layout, fonts, objects, or page order;
- create or review SVG slides;
- invoke an independent serial review phase;
- call an image Provider;
- silently add unrequested formats;
- install, publish, deploy, archive, or release the plugin.

## Required Inputs

Flow 08 requires current, approved, Hash-valid:

- `research-lock.json`;
- `requirements-lock.json`;
- `style-lock.json`;
- `materials/material-freeze.json`;
- `narrative/narrative-lock.json`;
- `narrative/page-spec-lock.json`;
- `imagegen/layout/layout-lock.json`;
- `imagegen/final/final-image-lock.json`;
- `editable-ppt/editable-ppt-lock.json`;
- the final editable PPTX selected by the editable lock;
- every Flow 07 reconstructed preview and notes record required by the delivery
  request;
- any Flow 06 standard-4K page image requested for packaging;
- the normalized delivery format request.

Missing, stale, failed, unapproved, Issue-bearing, file-missing, path-escaping,
or Hash-mismatched required inputs block Flow 08.

The existence of an output directory, PPTX, HTML file, PDF file, preview,
delivery manifest, screenshot, browser state, or collaboration message cannot
replace the current input locks.

## Delivery Request

Flow 08 writes `delivery-request.json` before staging output.

It records:

- run id;
- requested package profile;
- mandatory and optional formats;
- requested filename or title;
- whether PDF is requested;
- whether the standard-4K image package is requested;
- whether the user requested a source archive;
- overwrite and collision policy;
- output location;
- request source and time;
- every relevant upstream lock Hash.

The default package profile is `standard-professional`.

The default profile includes:

- one object-level editable `.pptx`;
- one local interactive `index.html`;
- one `speaker-notes.md`;
- one machine-readable validation summary;
- one human-readable validation summary;
- `delivery-manifest.json`;
- explicit user acceptance recorded in `delivery-lock.json`.

PDF and standard-4K images are optional and are included only when requested.
The complete engineering archive is not part of the default package.

## Canonical PPTX Rule

The approved Flow 07 PPTX is the canonical final deck.

Flow 08 MUST:

- copy the exact approved PPTX bytes into the staged output;
- verify the copied Hash equals the Hash in `editable-ppt-lock.json`;
- preserve the approved filename subject only to deterministic safe-name
  normalization;
- never rebuild the PPTX from SVG, images, HTML, JSON, or page Manifests;
- never replace it with a flattened or vector-media-only deck;
- never modify notes, metadata, theme, fonts, objects, relationships, or
  package contents after the editable lock.

Any required PPTX mutation returns to Flow 07 and invalidates the editable lock.

## HTML Preview Contract

The HTML preview represents the delivered editable deck.

It MUST use the reconstructed Flow 07 `preview.png` files or deterministic
renderings of the locked page Manifests. It MUST NOT use the Flow 06 final
images as the sole page display because doing so could hide a reconstruction
difference.

The preview provides:

- gallery mode;
- scroll mode;
- presentation mode;
- keyboard navigation;
- fullscreen support when available;
- notes visibility toggle;
- page labels and stable page order;
- links to the delivered PPTX and validation summary;
- clear display of optional PDF and 4K packages when present;
- responsive desktop and mobile layouts;
- reduced-motion behavior;
- local assets only.

The preview MUST:

- be self-contained within the delivery package;
- use no CDN, remote font, remote script, analytics, tracking, or hosted
  dependency;
- escape untrusted titles, labels, and note content;
- avoid embedding credentials, absolute private source paths, or sensitive
  provenance;
- not become approval authority.

## Speaker Notes Contract

`speaker-notes.md` is derived from the approved Flow 07 notes mapping and the
current page specifications.

It MUST preserve:

- stable page id and delivery order;
- slide title;
- talking points;
- transition line;
- timing;
- caveats;
- source or Claim reminders intended for the presenter;
- explicit no-notes state when a page has no notes.

It MUST NOT:

- infer notes from visual images;
- fall back to the legacy `outline.json` when approved notes exist;
- translate, summarize, expand, or rewrite approved notes;
- invent default talking points such as “review the visual message”;
- include private source paths, credentials, or internal-only diagnostics.

The Markdown notes and PPTX-embedded notes MUST have a verified page mapping.

## Optional PDF Export

PDF is generated only when requested.

The PDF MUST:

- be exported from the exact approved editable PPTX;
- use a declared local PowerPoint-compatible converter;
- record converter name, version, command profile, platform, input Hash, output
  Hash, page count, and warnings;
- preserve page order and page dimensions;
- pass openability, page-count, and representative visual checks;
- remain a derivative, never the source of truth.

A PDF assembled directly from Flow 06 images is forbidden because it does not
prove fidelity to the delivered editable PPTX.

If PDF was not requested and no converter is available, Flow 08 records no
Issue. If PDF was requested and no compliant converter or result is available,
the requested delivery remains blocked while the approved PPTX remains valid.

## Optional Standard-4K Image Package

The 4K package is generated only when requested.

It copies the exact standard `3840x2160` page versions selected by
`final-image-lock.json` and writes `4k-images-manifest.json`.

For each image it records:

- page id and order;
- source path within the Run;
- copied delivery path;
- input and output Hash;
- `NATIVE_4K` or `UPSCALED_4K`;
- native source Hash;
- dimensions;
- Provider/model/Profile provenance;
- deterministic upscaling provenance when applicable.

Flow 08 does not rerender, enhance, upscale, recompress, or rename images in a
way that loses their stable page identity or provenance.

## Source Archive Policy

A complete engineering archive is created only when explicitly requested.

The default package MUST NOT include:

- research source copies;
- private material snapshots;
- credentials or configuration;
- Provider prompts or raw responses;
- temporary files;
- worker prompts;
- internal logs;
- caches;
- browser tokens;
- unrelated run artifacts.

When a source archive is requested, its allowlist, privacy review, file count,
total size, source roots, exclusions, and Hash manifest MUST be shown before it
is created. This decision does not authorize the archive implementation or
contents until the user confirms that later request.

## Delivery Runtime

The package retains the stable command name:

```bash
node skills/_shared/scripts/deliver-deck.mjs \
  --run-dir "${RUN_DIR}" \
  --profile standard-professional
```

The implementation is replaced rather than compatibility-wrapped.

The new runtime MUST:

- consume `editable-ppt-lock.json`;
- validate all requested input artifacts and Hashes;
- stage output in a temporary sibling directory;
- copy the exact editable PPTX;
- generate HTML, notes, summaries, and requested optional formats;
- validate the complete staged package;
- write `delivery-manifest.json` inside the staged package;
- atomically replace the final output directory only after validation passes;
- leave the previous valid output unchanged on any failure.

The runtime MUST remove legacy behavior that:

- requires `slides/slide-*.svg`;
- requires legacy per-slide or holistic SVG review Markdown files;
- permits `accepted_with_warning`;
- rebuilds a PPTX by embedding full-slide SVG media;
- generates speaker notes from legacy `outline.json`;
- resolves templates or style files from the caller's current working
  directory;
- announces success from file existence alone.

## Output Directory And Atomicity

The default output directory is:

```text
${RUN_DIR}/output/
```

Before replacement, the runtime writes to a unique temporary sibling:

```text
${RUN_DIR}/.output-staging-<attempt-id>/
```

The staged directory is validated as one transaction. On success:

1. preserve the prior valid output as a rollback candidate until replacement
   completes;
2. atomically rename the staged directory into place;
3. verify final paths and Hashes after the rename;
4. remove only runtime-owned stale staging paths;
5. retain an immutable delivery attempt record.

The runtime MUST NOT delete or replace an output directory containing
unmanaged files without an explicit overwrite decision.

## Deterministic Validation Gate

Flow 08 validates:

- every upstream lock and Hash;
- requested versus produced formats;
- canonical PPTX byte-for-byte identity;
- PPTX openability, ZIP/package integrity, slide count, notes mapping, and
  media relationships;
- HTML completeness, local-only dependencies, escaped content, page order,
  navigation metadata, and preview-file coverage;
- Markdown notes page coverage and PPTX note mapping;
- validation summary completeness;
- optional PDF input lineage, openability, page count, dimensions, and
  representative visual output;
- optional 4K page count, filenames, dimensions, quality labels, and
  provenance;
- output filenames, paths, file sizes, Hashes, and collisions;
- absence of secrets, absolute private source paths, temporary files, and
  undeclared outputs;
- final staged directory completeness before atomic replacement.

Automatic validation can mark a package technically ready but cannot write
user acceptance.

## Issue And Suggestion Policy

Flow 08 distinguishes:

- `Issue`: a reproducible violation of a required input, requested format,
  file, Hash, package, privacy, openability, page mapping, lineage, or atomicity
  contract;
- `Suggestion`: an optional improvement or unavailable unrequested format that
  does not violate the delivery request.

Every Issue MUST be resolved before technical readiness or final locking.
`accepted-with-warning` is not a valid delivery state.

An unavailable PDF or 4K package is:

- a Suggestion or omitted capability when the format was not requested;
- a blocking Issue when the format was explicitly requested.

## Delivery Manifest

The runtime writes `delivery-manifest.json` as the machine-readable technical
fact record.

It includes:

- schema version, run id, attempt id, and generation time;
- delivery profile and normalized request;
- all upstream lock paths and Hashes;
- plugin, Skill, delivery runtime, converter, renderer, and platform versions;
- output directory;
- complete file inventory with path, role, media type, size, and Hash;
- canonical PPTX source and copied Hash;
- HTML preview page mapping and dependency inventory;
- speaker-notes page mapping and Hash;
- optional PDF lineage and validation;
- optional 4K package lineage and validation;
- validation checks and results;
- Issues and Suggestions;
- staging path lifecycle and atomic replacement result;
- previous valid delivery rollback reference when retained;
- technical readiness Boolean.

The Manifest MUST NOT contain approval inferred from automatic validation.

## Delivery Lock

After technical readiness, the lead `ppt` Skill presents:

- delivered file list;
- requested and omitted formats;
- file sizes and paths;
- validation result;
- any Suggestions;
- optional-format limitations;
- how to open the PPTX and HTML preview.

Explicit user acceptance writes `delivery-lock.json`.

The lock includes:

- schema version and run id;
- `delivery-request.json` path and Hash;
- `delivery-manifest.json` path and Hash;
- every upstream lock Hash;
- final output directory;
- complete accepted file inventory and Hashes;
- requested-format satisfaction state;
- zero-Issue state;
- user approval, time, and accepted package Hash.

Before `delivery-lock.json`, the system may say:

```text
交付包已生成并通过技术验证
```

It MUST NOT say:

```text
整个 PPT 工作流已完成
```

or hand off to a later operational stage.

## Review Capability Boundary

Flow 08 has no separate serial `ppt-review` stage.

`ppt-review` MAY remain as a reusable optional verification capability inside
Flow 05, Flow 06, or Flow 07. It:

- may provide visual or cross-model observations;
- may write evidence consumed by the owning flow's validator;
- cannot own durable phase state;
- cannot approve, repair, select, deliver, or write any lock;
- cannot reintroduce legacy SVG review gates;
- cannot turn a Suggestion into a blocking Issue without deterministic
  reproduction.

Flow 08 trusts only the current upstream locks and its own deterministic
delivery validation.

## Failure, Resume, And Invalidation

Failed attempts record:

- attempt id;
- stage;
- error category;
- exact failed file or format;
- retryability;
- input Hashes;
- completed staged artifacts;
- previous valid output;
- next action.

Resume reruns only missing, failed, stale, invalidated, or requested-format-
changed delivery steps.

Invalidation rules:

- any `editable-ppt-lock.json` or canonical PPTX change invalidates the complete
  delivery package;
- a Flow 07 preview or notes change invalidates HTML, notes, summaries, Manifest,
  and Lock but does not mutate the approved PPTX;
- a PDF request or converter change invalidates only PDF and dependent delivery
  metadata;
- a 4K request or selected Flow 06 page-image change invalidates only the 4K
  package and dependent delivery metadata;
- a delivery template or runtime change invalidates HTML, summaries, Manifest,
  and Lock;
- an output filename or package-profile change invalidates staging and final
  delivery metadata;
- user acceptance cannot survive a changed Manifest Hash.

## Security And Privacy

Flow 08:

- performs local filesystem operations only unless a separately approved
  converter requires otherwise;
- writes only inside the normalized Run output and runtime-owned staging paths;
- rejects traversal, symlink escape, absolute output outside the allowlist, and
  unmanaged overwrite;
- never persists credentials, OAuth material, cookies, API keys, authorization
  headers, or review tokens;
- never uploads the deck or notes;
- never includes private research sources or internal diagnostics in the
  standard package;
- scans delivery files and Manifest fields for credential-like content and
  private absolute paths;
- records only user-safe provenance in delivered summaries.

## Flow 08 State

```text
validating_delivery_inputs
  -> normalizing_delivery_request
  -> staging_standard_package
  -> exporting_optional_formats
  -> validating_staged_package
  -> atomic_output_replacement
  -> delivery_technically_ready
  -> delivery_review
  -> delivery_locked
```

## Flow 08 Artifacts

```text
${RUN_DIR}/
  delivery-request.json
  delivery-attempts.jsonl
  output/
    <safe-title>.pptx
    index.html
    previews/
      slide-<page_id>.png
    speaker-notes.md
    validation-summary.json
    validation-summary.md
    optional/
      <safe-title>.pdf
      4k/
        slide-<page_id>.png
        4k-images-manifest.json
    delivery-manifest.json
  delivery-lock.json
```

The exact optional directory exists only when at least one optional format is
requested and produced.

## Acceptance Summary

Flow 08 is complete only when:

- every required upstream lock and file is current and Hash-valid;
- the copied PPTX exactly matches the approved Flow 07 PPTX;
- HTML preview and notes describe the delivered editable deck;
- every mandatory default artifact exists and passes validation;
- every explicitly requested optional format exists and passes validation;
- no blocking Issue remains;
- the staged package atomically replaces output without losing the prior valid
  package on failure;
- `delivery-manifest.json` reports technical readiness;
- the user explicitly accepts the package;
- `delivery-lock.json` binds the exact Manifest and delivered file Hashes.

The owning SpecNav Requirements and Prototype contracts remain blocked until
every later plugin workflow is discussed and all `unresolved_gaps` are empty.
