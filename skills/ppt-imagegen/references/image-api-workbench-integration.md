# Image API Workbench Integration

`ppt-imagegen` adopts the reviewed `image-api-workbench` contract from
`/Volumes/zwl/open_sources/skills-hubs/skills/image-api-workbench`, but does not
copy its Python CLI or profile files into a Run. The project adapter remains the
authority for page locks, semantic-content authority, approval journals and
immutable layout artifacts.

## Route Discovery

Use the Workbench CLI outside a Run when diagnosing a gateway:

```sh
image-api-workbench --show-config
image-api-workbench --list-remote-models
image-api-workbench --model gpt-image-2 --size 1536x864 --quality low \
  --prompt "A complete slide with the exact title: Synthetic layout example" \
  --out /tmp/ppt-imagegen-dry-run.png --dry-run
```

These commands are metadata and local validation only. Catalog presence is not
endpoint compatibility proof. A real request requires the normal user approval
for the exact prompt, endpoint, model, size, quality, cost declaration and
attempt hash and any reference attachment scope. This generic dry-run does not
validate the multipart reference route or generate a project page. Do not let the
Workbench profile bypass `ppt-imagegen` Run locks.

## Parameters

Approved page requests use the OpenAI-compatible `/v1/images/edits` route with
multipart reference PNG bytes and the complete semantic/layout prompt. The
`full-page-text-v1` job hashes the attachment path, bytes and role. Style candidate
requests remain a separate route. Both retain the fields `model`, `quality`, `size`, `n=1`,
`background=auto`, `output_format=png` and `moderation=auto`. The Provider model
must be supplied by the caller's capability declaration; there is no hard-coded
model in the executor. Current gateway extensions such as
`gpt-image-2.5-sunburst` are allowed only as explicitly declared profiles.

Official GPT Image dimensions and gateway dimensions are separate evidence. The
adapter requires 16:9 decoded pixels for complete text-bearing pages. A gateway may accept
`1536x864` in dry-run or catalog metadata and still return another size; that is a
protocol/route mismatch, not permission to mark the original as requested-size.
The project permits only the versioned `near-16x9-cover-v1` policy for relative
aspect error at or below 0.1%; it records both original and derived dimensions
and keeps the normalization visible for human review. Larger deviations remain
quarantined rather than silently cropped or padded.

## Credentials And Artifacts

Workbench reports credential source without exposing the key. The project
executor reads only `PPT_AGENT_IMAGE_API_KEY` at the network boundary; it never
copies the key into request JSON, Run artifacts, metadata, logs or reports. The
user's `IMAGE_API_KEY` may be mapped to that variable by shell configuration,
but the adapter does not inspect Workbench profile JSON for secrets.

The adapter retains original response bytes, normalized PNG, response/request
hashes, actual dimensions and bounded error codes after a raster decodes. A
wrong-aspect response is quarantined as `original-image.bin`,
`unapproved-preview.png` and `response-diagnostic.json`; it is not promoted to a
usable model page. The adapter does not retain raw error bodies or revised prompts.
The Workbench sidecar contract and the project receipt are complementary:
Workbench is a general asset diagnostic, while the project receipt additionally
binds the pipeline contract, page recipe, semantic/layout reference and Run approvals.

Catalog model ratios, token multipliers and an absent per-image price are not a
verified currency estimate. When pricing cannot be established, the project
uses `pricing_status=unknown`, leaves estimated/max cost null and requires an
explicit unknown-cost acknowledgement bound to one page request or an exact 4–6
style-candidate group, each sent as n=1. Existing user authorization is reusable;
never fabricate a unit price or ask again solely because pricing is token-based. Low-quality layout probes
do not need to assert an unrelated highest-quality tier; final rendering does.

## Failure And Evidence

Use Workbench error classification for route diagnosis: `401/403` credential or
authorization, `404` endpoint/model route, `408`/timeout network, `429` quota,
`502/503` gateway, and `524` intermediary timeout. Never rewrite the prompt or
silently retry after those errors. The saved project attempt remains outcome
unknown when dispatch occurred. A successful Workbench call does not replace the
gated project request. A project result still needs deterministic normalization,
exact text/number/citation comparison and human layout review before approval.

The source Skill and Workbench references are authoring evidence, not proof that
the current gateway supports every model, size or output format. Record real
route results separately from catalog, dry-run and fixture evidence.
