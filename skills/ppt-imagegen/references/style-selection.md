# Style Selection

This is the executable path for an unknown or deliberately re-explored style after
research/requirements approval and before material freeze. It does not require a
page-spec or layout lock. Existing user-explicit style constraints can still use
the older material path without generating candidates. Starting an exploration
blocks that shortcut until the selected style is approved.

## Conversation

Use `style-preview.mjs question WORKSPACE RUN_ID ANSWERS_JSON`. The returned
next_question covers tone, density or imagery, in that order. Reuse explicit
answers already in the conversation; never ask them again. If the user delegates
recommendation, record that answer and choose appropriate directions. The CLI
does not itself show a user-input dialog; the lead presents the returned question
through the available question tool, one unresolved question at a time.

After three preferences, the lead proposes 4-6 direction records. They must differ
in composition and imagery, not only color. Each has candidate_id, name, rationale,
composition, imagery, density (low/medium/high), allowed/forbidden element arrays
and a validated layout system. The independent presentation typography policy defaults
to Chinese Microsoft YaHei and English SimHei (黑体); retain these families across
directions unless an explicit exception is recorded in system.typography with a reason.
Reference rendering uses an available licensed font and discloses any substitution;
the candidate request cannot prove font coverage or exact model glyphs. Use one identical representative
sample {title,body} across all candidates; no private source documents are uploaded.

## Candidate Diversity

探索的是不同设计语言，不是同一设计语言下的封面、产品页和细节页。
先写可对照的差异矩阵，再写候选记录；矩阵保存在 Run 中，不能只留在对话里。

每个方向必须分别确定：
- 构图骨架：主次区域的位置、占比、阅读路径、对称或非对称关系。
- 信息层级：文字主导或图像主导、标题位置与尺度、正文组织方式。
- 配色体系：背景、文字、强调色及各自角色，不只更换一个 accent。
- 字形表达：可用字体、字重感觉、标题节奏和字号比例，不能复制整套 system。
- 图像媒介：例如生活摄影、平面图解、纸张拼贴、电影感光影、抽象插画；
  同一棚拍主体换角度仍属于同一种媒介。
- 禁用套路：为当前方向列出会把它拉回其他候选的布局或材质。

任意两个候选至少在上述前三至五项中的三项有实质差异，其中必须包含构图或
信息层级；同一组应至少覆盖三类图像媒介。这个要求是提示词编写和视觉复核规则，
不是现有脚本已实现的语义检测。用户明确固定品牌色或字体时保留硬约束，从其他
维度获得差异，不擅自违背要求。助手先前推荐的颜色、字体或风格不得升级为硬约束。
用户要求更多样时，按最新要求重新解释探索范围，不继承旧候选的整套视觉模板。

共用部分只固定主题、事实、同一份 sample 文案、画幅、可读性与明确用户约束。
不要在共用 answers 中加入助手臆定的“银灰、大标题、居中产品棚拍”等统一视觉锚点。
各候选的 composition 写清几何位置与层级；imagery 写清媒介、材质与画面主体；
system 与这些描述保持一致；allowed/forbidden 必须逐候选编写。
不要把其他候选的完整方向一起塞进单张生图提示词，避免模型混成一个折中方案。

生成后在同一总画布比较真实缩略图：遮住名字后能否分辨？改成灰度后构图是否仍有
差别？是否只是同一产品海报的换色版？不满足时记录具体相似点并按修订路径处理，
不得用候选名称不同或 JSON 文本不同宣称视觉多样性通过。

## Commands

```text
node <skill-root>/scripts/style-preview.mjs question WORKSPACE RUN_ID ANSWERS_JSON
node <skill-root>/scripts/style-preview.mjs plan WORKSPACE RUN_ID INPUT_JSON
node <skill-root>/scripts/style-preview.mjs execute WORKSPACE RUN_ID AUTHORIZATION_JSON CANDIDATE_ID
node <skill-root>/scripts/style-preview.mjs review WORKSPACE RUN_ID
node <skill-root>/scripts/style-preview.mjs approve WORKSPACE RUN_ID DECISION_JSON
node <skill-root>/scripts/style-preview.mjs validate WORKSPACE RUN_ID
```

The plan input contains answers, user_message_ref, sample, candidates, capability,
provider {base_url,timeout_ms} and max_cost. Capability follows ppt-imagegen.mjs:
model, qualities including low, native_size and sizes, cost_per_image, pricing_ref
and evidence_ref. Use known pricing evidence when available. Token-based or unknown unit pricing uses
pricing_status=unknown, cost_per_image=null, max_cost=null and estimated_cost=null.
The existing user authorization must accept unknown cost for the exact 4–6 candidates;
record acknowledge_unknown_cost=true in the execution decision. Do not fabricate a unit price just to enable execution. The plan budgets
4-6 requests collectively, but sends exactly one image per candidate. Maximum
preview dimensions are 1536x864; smaller supported 16:9 sizes are preferred.

Execution authorization uses the existing decision envelope (approved_by=user,
scope=style-preview-execution, decision=approve, approved_at, user_message_ref),
plus plan_hash, max_requests, max_cost and
data_scope=shared-sample-and-style-directions-only-no-attachments. Bind an existing
applicable user authorization rather than inventing a new approval. The executor
reads only PPT_AGENT_IMAGE_API_KEY. No global skill/config/account file is read.
This stage uses the existing Images transport/decoder, always quality=low and n=1.

The plan, full prompts, endpoint, declared cost, tool hashes and upstream locks
are reviewable before execution. Costs remain estimates, not billing-enforced
limits. Successful candidates can be resumed without another request; pending
candidates can execute independently. Dispatched/failed outcomes never auto-retry.
Returned bytes are preserved. Near-16:9 outputs within the existing 0.1% aspect
policy may be deterministically normalized to the requested size, with original
dimensions, hashes and derived-image policy recorded and revalidated. Larger
aspect deviations or exact-aspect size mismatches still block selection. Fixture mode is restricted to loopback and cannot be approved.

## Explicit Retry Of Uncertain Transport

When a user explicitly authorizes new attempts despite possible duplicate charges,
`retry-plan WORKSPACE RUN_ID INPUT_JSON` prepares one bounded retry plan with
`candidate_ids`. Only initial `provider-transport-uncertain` attempts without
retained original bytes qualify. The plan binds the original authorization,
state, request payload, current code and budget. Other changed provider code
blocks preparation; successful candidates and all initial records remain intact.
The lead records the user's actual decision with scope `style-preview-retry`,
`plan_hash`, `retry_hash`, ordered `candidate_ids`, `max_requests`, `max_cost`,
`data_scope`, `acknowledge_duplicate_charge: true` and, for unknown prices,
`acknowledge_unknown_cost: true`. Execute each authorized candidate with
`retry-execute WORKSPACE RUN_ID DECISION_JSON CANDIDATE_ID`.
Each separate retry preserves its authorization and result under
`imagegen/style/retry/`; an uncertain retry is never automatically repeated.
The original style review revalidates retry lineage and uses successful retry
images without rewriting the first attempts. This is not style approval.

## Selection And Downstream

For an explicit request to replace an unapproved candidate set, use
`reviseStyleDraft(workspace, runId, input, decision)` from
`scripts/style-draft-revision.mjs`. The user decision has scope
`style-draft-revision`, previous_plan_hash and input_hash, plus the usual explicit
decision fields. The helper validates the next plan before replacing the draft,
archives the full prior style directory under `imagegen/style-history/<old hash>`,
and records the revision. It makes no provider calls or style approvals. Bind
execution authorization to the new plan before generating. Existing style locks,
downstream work, pending dispatched/failed attempts, or stale revision requests
block this operation. The narrowly scoped exception is an original
`provider-transport-uncertain` attempt with a separately authorized, fully
validated successful retry. An explicit revision decision must acknowledge
that the original outcome remains unknown and bind each original state hash and
retry receipt hash in candidate order. The complete old directory is retained;
no original status is resolved and no old request is replayed. A user may also
explicitly authorize archiving an original unknown with a separately authorized
retry that returned `provider-http-524`, with no retained retry output. The
decision must acknowledge that the failed retry outcome remains unknown and bind
its state hash and error as well as the original state hash. New requests must not
repeat old payloads. Pending, uncertain, other failed, invalid or altered retries
still block revision.
A crash during the directory swap requires inspecting the
archive and staged revision record; do not delete either or regenerate blindly.

The native style panel in the single workbench canvas compares 4–6 actual model
outputs with the declared rules. Do not open a separate review HTML page.
The samples are not exact-text or final-page deliverables. Distinct prompts are
not proof of distinct visual results: the user must review meaningful_difference,
audience_fit, readability, palette_and_typography and composition_and_imagery.
Byte-identical candidates are rejected automatically, but semantic difference is
still a human check.

The style decision uses scope=style, approve_style=true, current snapshot_hash,
candidate_id and checks with {result:pass,evidence_ref:actual observation} for all
five checks. It also retains the standard explicit user decision fields. Missing,
stale or failed observations, incomplete candidates and fixtures block approval.
Borrowing traits is not silently accepted: nonempty borrowed_traits requires a
new mixed-style preview, whose revision workflow is not yet implemented.

Approval writes style-lock.json, style-guide.md, a hash-named PNG style master and
immutable approval history. Validation reconstructs the plan and review snapshot,
redecodes every candidate, and checks the master, guide and HTML. The material pack
consumes the lock hash and exact direction; narrative/layout inherit that hash.
Layout preparation must use the selected system exactly. Full-deck layout and
final image prompts preserve the selected composition/imagery/element rules.

The master is currently a local review reference only. Subsequent generation gets
textual rules and geometry, not the master as an image attachment; do not claim
image-conditioned or pixel-perfect style preservation. Changing an approved style
after downstream work is blocked pending explicit invalidation/revision support.
No automatic theme overwrite, silent downgrade or new attempt ID is permitted.
