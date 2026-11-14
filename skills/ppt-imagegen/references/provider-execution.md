# Layout Full-Page Provider Execution

This bounded adapter generates one complete text-bearing page from an approved
content/layout reference: one of the three Flow 05 calibration pages, or a
remaining page bound to a validated deck_plan_hash after calibration. See
full-page-generation.md and full-deck-layout.md. It is not style exploration,
final-quality rendering or layout approval. Do not call the low-level transport
directly from the Skill; use the gated layout-visual CLI.

## Plan And Authorization

Run `scripts/layout-visual.mjs plan WORKSPACE RUN_ID INPUT_JSON FONT_FILE` with
the same font/runtime configuration used for layout preparation. The input file
contains an `input` object:

- page_id: one of the prepared calibration page IDs.
- attempt_id: an explicit stable ID such as initial; changing it creates a new
  potentially billable attempt and requires a new user-approved job.
- visual_direction: the proposed visual treatment for the complete page. The
  executor adds approved exact text, data, references and layout; this brief cannot
  replace or override that semantic input.
- max_cost: local declared budget threshold in the same units as capability
  pricing, or null only when capability pricing_status is explicitly unknown.
- capability: model, qualities, native_size, supported sizes, cost_per_image,
  pricing_status, pricing_ref and evidence_ref, as in the offline request
  planner. highest_quality is required only for final-render.
- provider: base_url including the API prefix, and optional timeout_ms (50-180000;
  default 120000). No API key, query credentials or arbitrary headers belong here.

Plan verifies the current page/preparation locks, font/runtime/recipe hashes and
reference text capacity. It creates a `full-page-text-v1`, `full-slide` request
with complete approved page copy, resolved structured content, numeric values,
units, visible citations and source evidence. The content/layout reference PNG is
actually attached to the request; `job.reference_images` records each confined
path, hash, MIME type and role. Assets rendered into it require Provider-reference
permission. Do not upload source files or adjacent files beyond this exact scope.
The full prompt, reference scope and hashes, destination, parameters, capability/
pricing declarations, cost and job_hash appear in the execution review and the
persistent workbench before execution. Review all transmitted content, including
the visual direction. Fixed reference fonts do not prescribe final model typography.

The lead binds the user's current authorization to that exact destination, prompt,
reference-image bytes, one request and cost, then adds `decision` to the input file:

```json
{
  "scope": "layout-visual-execution",
  "decision": "approve",
  "approved_by": "user",
  "approved_at": "<actual user decision timestamp>",
  "user_message_ref": "<actual user decision reference>",
  "job_hash": "<displayed job hash>",
  "max_requests": 1,
  "max_cost": 1,
  "data_scope": "full-page-content-layout-and-reference-image"
}
```

The example cost is illustrative, not a price or permission. max_cost must equal
the displayed request threshold. Ordinary development or continuation permission
does not authorize a real Provider call. A catalog/capability declaration does
not prove route support, output quality or pricing accuracy. This is local
decision recording, not independent user authentication or billing enforcement.

If a Provider price is not established, declare `pricing_status: "unknown"`,
`cost_per_image: null` and `max_cost: null`. Unknown pricing is allowed only for
one image request, and the exact decision must add
`"acknowledge_unknown_cost": true`. Do not invent a per-image price or reuse
token ratios as a currency estimate. Style batches and budgeted batch execution
remain blocked until a reliable price basis exists.

Execute with `scripts/layout-visual.mjs execute WORKSPACE RUN_ID INPUT_JSON FONT_FILE`.
Only this execution path reads PPT_AGENT_IMAGE_API_KEY from the current environment.
Do not print the key, write it into the input/Run, place it on the command line,
or look it up from global Skill files. The endpoint requires HTTPS, no credentials
in URL, no query or fragment; full-page requests append /images/edits. Old
no-attachment visual-layer permissions do not authorize a new full-page job.

For an already-dispatched wrong-aspect attempt that retained bounded diagnostic
files, use `scripts/layout-visual.mjs recover WORKSPACE RUN_ID INPUT_JSON
FONT_FILE`. The input must include a new `attempt_id` and
`recovery_source_job_hash`. Recovery reads only old local artifacts, writes a
new immutable visual job and requires a separate `layout-visual-normalization`
decision with `max_requests: 0` and the exact policy id. It never reads a
credential or sends HTTP.

## Transport And Pixel Validation

The adapter sends one non-streaming multipart POST with model, complete prompt,
quality=low, size, n=1 and the exact reference PNG. The executor rechecks attachment
bytes against the planned hashes; recording hashes without sending the image is
not sufficient. It does not silently add response_format, fall back to the
generations endpoint, change models, downgrade parameters, probe routes or retry.
Only HTTP 200 JSON with one inline b64_json image is accepted. Redirects and remote
image URLs are rejected; no secondary asset download is performed.

Responses are capped at 24 MiB, decoded original/normalized images at 16 MiB, and
pixel decoding at 16 megapixels. Only single-frame PNG/JPEG/WebP raster inputs
are accepted. Full pixel decoding verifies image validity and 16:9 after EXIF
orientation. Original bytes are retained separately from the metadata-stripped,
orientation-normalized PNG. Requested, encoded and decoded dimensions are
separate fields. A mismatched requested size remains a blocking Issue, not an
inferred match. No native-4K or final-quality certification is emitted.

The executor records bounded response evidence before enforcing the 16:9 gate.
When relative aspect error is no more than 0.1%, policy
`near-16x9-cover-v1` creates an exact requested-size derivative while retaining
the original dimensions, bytes and hashes. The derivative remains explicitly
reviewable and is not described as Provider-native output. See
[aspect normalization](aspect-normalization.md).

Larger wrong-aspect rasters retain `original-image.bin`,
`unapproved-preview.png` and `response-diagnostic.json` for read-only diagnosis.
The attempt still ends as `requires-review`; these quarantined files are not a
usable model page and never authorize composition or retry.

The receipt stores response hashes rather than raw upstream JSON, headers,
revised_prompt or error bodies. Errors become bounded machine-readable codes.
Inspection rechecks original/normalized bytes, decoder versions, dimensions,
request/authorization hashes and required Issues; rewriting metadata hashes
cannot make a dimension mismatch disappear.

## Durable Attempts And Unknown Outcomes

Artifacts live under imagegen/layout/visual-jobs/<job_hash>/:

- job.json and execution-review.html
- authorization.json and state.json
- original-image.bin, model-page.png and receipt.json on completed decoding;
  successful execute/inspect results report status=model_page_saved. Inspect
  returns the image path; the receipt records artifact_role=model-full-page
- original-image.bin, unapproved-preview.png and response-diagnostic.json when
  a decoded response is quarantined by the 16:9 gate

State is written dispatched before network I/O. An exception records requires-review
when storage permits; a crash can leave dispatched. Neither state can automatically
resend. A succeeded attempt is revalidated and reused without another request.
Use `scripts/layout-visual.mjs inspect WORKSPACE RUN_ID INPUT_JSON FONT_FILE` to
inspect the exact current job without network I/O. The original input and current
font/runtime are still required; changed upstream inputs invalidate reuse.

An interrupted or failed attempt may already have been charged. Actual cost is
unknown (`actual_cost: null`), and `billing_limit_enforced: false` explicitly means
the local threshold cannot cap the Provider's actual bill. Do not silently turn
unknown cost into zero, free retries or a successful refund. Reconcile the saved
attempt and Provider status with the user before approving a new attempt_id.
Orphan image, diagnostic or receipt files are not automatically promoted to
success. Inspection revalidates quarantined hashes and decoded dimensions before
showing their paths.

This first implementation holds the shared Run writer for the bounded request;
parallel per-page generation/leases are not implemented. A force-killed process
may leave the writer marker; do not guess ownership or delete a possibly live
writer lock. No crash recovery path automatically retries paid work.

## Fixture And Remaining Gates

Appending `--fixture` restricts the endpoint to HTTP 127.0.0.1, never reads/sends
the real credential, and marks every output as synthetic. Fixture jobs cannot
reuse a production authorization because endpoint and fixture mode are hashed.
Tests use loopback servers or intercepted fetch calls only, with explicit
synthetic approvals. They do not prove a real gateway, model, quality or price.

Saved model pages require exact text/number/citation comparison and visual review;
the receipt retains its pending-review state. The separate layout-compose CLI
normalizes and registers the model page without local text/plate/object overlays
or rewriting that historical receipt; see layout-composition.md. The reference
preparation remains separate. This adapter does not certify text accuracy, write
layout-smoke approval or create layout-lock.json. The calibration review and
lead-owned approval are documented in layout-calibration.md. After approval,
inspect remains read-only; plan/execute require the supported reopening path.
The full-deck scope supports remaining pages without reopening calibration.
Model mistakes require explicit Issues and new authorized versions; automatic
annotation repair is not implied by a successful initial request.

Authoring references: approved Flow 05, the existing offline request contract,
the package's layout preparation contract, and Image API Workbench's documented
generation/credential/dimension boundaries. The global Workbench is an authoring
reference, not a runtime dependency; no current model alias is hard-coded here.
