# Full-Page Text Generation Contract

The current default is `pipeline_contract: "full-page-text-v1"` with
`render_mode: "full-slide"` for both low-quality layout pages and highest-quality
final pages. The image model renders the complete page, including its text,
numbers, diagrams, tables and visible citations. This is the primary page path,
not an optional branch beside local text composition.

## Content And Layout Reference

Approved page copy, datasets, source evidence, asset bindings and
`structured_scene` remain the semantic authority. An explicit fixed font renders
the content/layout reference so the model can see what the page contains and how
it is arranged. That font is not the required final visual font. The reference
is neither a generated slide nor an approvable image result.

The prompt carries complete approved text and resolved structured content,
including numeric values, units, table cells, chart labels and source references.
The content/layout reference PNG carries the prepared layout; highest-quality
requests also include the selected approved low-quality page as a visual
reference. Reference pixels do not
replace exact semantic input, and model pixels never update the approved input.
Unbound data or assets and unsupported content remain explicit blockers.

Any asset embedded in the reference is part of the transmitted image. Its
`provider_reference` permission must allow that use; local analysis or final
embedding permission does not substitute for it. No automatic upload of adjacent
files, original source documents or paths found inside metadata is allowed.

## Actual Provider Request

Use the gated `layout-visual` or `final-render` executor. Page requests use
`/images/edits` with multipart form data: the selected model, quality, size,
single-image count, complete prompt and the exact approved reference PNG bytes.
`job.reference_images` records the confined path, hash, MIME type and role of
every attachment. Revalidate those bytes before dispatch and after response.
Listing a reference hash without transmitting its file is not reference use.

The execution review shows the full prompt, destination, parameters, reference
scope and hashes, pricing declaration and `job_hash`. Authorization binds
`data_scope: "full-page-content-layout-and-reference-image"`. An old
`visual-prompt-only-no-attachments` decision does not authorize this request.
Reuse already valid session authorization only within its exact scope. Missing
route capability or an uncertain result must not trigger a generations fallback,
another model, a new attempt ID or an automatic retry.

Keep original Provider bytes, decoded native dimensions, deterministic aspect or
size derivatives, input/output hashes and fixture provenance. A standard 4K
derivative does not prove native 4K. Network success does not prove text accuracy.

## Review Page And Content Checks

The `compose` entrypoints select and normalize the model page and record its
lineage. They do not add local glyphs, reading plates, structured objects or
badges to the model page. Prepared text/scene layers retained in the bundle are
`reference-only`; fixture and pending-review status are shown by the review UI
and metadata. Thumbnail generation is a local derivative, not a new model call.

Compare every selected image with the approved content: title, body, labels,
numbers, signs, decimal points, units, table cells, chart values and citations.
Record actual observations tied to the selected image/composition hash. A typo,
omission, invented line, changed number or incorrect source is a blocking Issue.
Repair the image in a new authorized attempt, retain the failed version and
recheck the new result. Do not edit approved content to match model mistakes or
hide them under a fixed local text layer.

OCR or syntax checks may assist comparison but do not certify glyph quality,
layout, meaning or human acceptance. All existing three-page calibration,
whole-deck, fixture, missing-page and unresolved-Issue gates remain in force.

## Editable Reconstruction And Existing Runs

Flow 07 receives the approved complete model page as visual reference and the
approved semantic content separately. It uses an image-hash-bound object
reconstruction plan, checks text, fonts and geometry, and uses independent
text-free assets or native objects. A complete text-bearing page used as a
background beneath editable text is not an object-level reconstruction. The
preparation font cannot silently become the final reconstructed typography.
Follow the package-local `ppt-slide` contract and real Office review gates.

Old visual-layer requests, images, local-glyph compositions and locks remain
historical evidence. They cannot be relabeled or silently reused as
`full-page-text-v1`. Do not delete locks, overwrite approvals or automatically
migrate a Run. Before refreshing an existing workbench, collect its current
browser draft and explicit submissions through the supported material path.
Then use the supported checkpoint/revision path to prepare fresh exact requests;
report an unsupported transition rather than bypassing it.

Local synthetic transport and pixel tests establish only their recorded
engineering scope. Real Provider compatibility, generated Chinese typography,
numeric accuracy, price and the user's deck acceptance need separate evidence.

页面来源是否绘制由 [来源显示合同](../../ppt/references/source-display.md) 决定。参考 PNG、实际完整提示词、低/高画质、评审与对象重建消费同一可见投影；内部证据保留，隐藏署名不改变素材上传权限。

最高画质同样区分请求尺寸、实际原图尺寸与标准 4K 派生图。原 native PNG 保留模型
完整像素；近 16:9（既有相对误差阈值 0.001）仅对标准派生图按 cover 规范化，
记录裁切与尺寸差异供评审。只有实际精确 3840×2160 才记原生 4K。

已保存原图且失败原因为 `final-provider-dimension-mismatch` 时，可通过
`final-render.mjs recover WORKSPACE RUN PLAN INPUT_JSON FONT` 准备零网络恢复。
input 绑定 `source_job_hash` 和 `original_sha256`；独立 `final-render-recovery`
决定绑定新 job hash、原 job hash、原图 SHA，`max_requests: 0`、`max_cost: 0`。
原授权、原请求、当前页面及计划必须一致（仅代码哈希可变化），原失败记录保留。
旧失败没有 HTTP 诊断时响应哈希明确为 null，不补造证据。未知状态不能恢复或重试。

字体遵循 [讲解型 PPT 字体规范](../../ppt/references/typography.md)：默认中文 Microsoft YaHei、英文 SimHei（黑体）。固定字体参考测量不覆盖该独立要求；模型位图仅为字体视觉近似，禁止宣称精确使用已安装字库。
