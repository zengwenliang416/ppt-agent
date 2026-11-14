---
name: ppt-imagegen
description: "PPT Agent 内部图像工作流：用户尚未确定风格时生成低成本候选；页面内容与布局锁定后生成布局预览和最高画质逐页图。仅处理演示文稿视觉，不处理普通图片、社媒封面或可编辑 PPT 重建。"
---

用户查看使用主技能 `ppt/scripts/workbench.mjs open WORKSPACE RUN_ID` 的本机总画布并复用会话；
草稿自动保存到 Run，明确提交经过持久回执和原阶段校验。助手继续前先 `inspect` 读取记录。
`build` / `export` 和“备份材料”只用于可选离线备份；旧离线记录才用 `capture-material` / `apply-material` 导入。
查看与审批直接在画布对应节点/页面展开；不要再打开独立研究、风格、布局或重建评审 HTML。
阶段快照 HTML 仅作为检查证据，交互统一留在总画布。具体交互以 `../ppt/references/workbench.md` 为准。

# PPT Imagegen

读取 [工作流与档位](references/workflow.md) 和 [整页生图合同](references/full-page-generation.md)，由主技能提供已校验的阶段输入。
默认 `pipeline_contract=full-page-text-v1`、`render_mode=full-slide`：模型生成包含文字的完整页面。
固定字体排版只作内容/布局参考，不把本地字形、底板或结构对象覆盖到模型页。
owner: PPT Agent maintainer。review cadence: per-release。

## 工作方式

1. 风格未知时先完成研究与需求锁，再比较 4–6 个设计语言有实质差异的低画质方向。
   必须先读 [候选差异与提示词规则](references/style-selection.md#candidate-diversity)，
   为每个方向独立编写构图、信息层级、配色、字形、图像媒介和禁用套路。
   同文案不等于同模板；换角度、换明暗或换名字不能算新风格。
2. 页面规格确认后制作固定字体内容/布局参考，将参考图和完整文案送入模型生成低画质整页；三页校准通过再展开整套。
3. 布局锁有效后制作三页最高画质校准稿；批准后才生成剩余页面。
4. 保留原生输出，按真实解码尺寸区分原生 4K 和放大 4K。
5. 文字、数字、引用和视觉问题必须记录并修复新版本；执行只沿用范围内的有效授权。未知结果不重发，不能无限重试、叠本地字掩盖错字或降画质过门禁。

## 当前可执行能力

`scripts/style-preview.mjs` 提供 question/plan/execute/review/approve/validate，
见 [风格选择](references/style-selection.md)。复用已有答案，仅补问语气、密度、
视觉偏好；以相同示例内容生成 4–6 个不同方向的 low 档候选。实际解码、人工比较
并明确选定后才写风格锁、指南与母版。风格图也复用 near-16x9-cover-v1 的 0.1% 比例误差阈值，保留原图及尺寸、派生图和规范化记录；超过阈值继续阻断。素材和布局消费锁定规则；未知结果不重发。
已授权的4–6张风格候选允许未知单价，记录 pricing_status=unknown、费用为 null，并绑定准确数量与未知费用接受记录；不能把 token 倍率伪装成单张价格。混合候选特征、锁后换风格暂阻断。母版尚不作为图像附件上传。
风格生成计划准备后刷新持久工作台，在“风格选择 → 风格候选生成请求”展示完整提示词、模型、质量、尺寸、数量及费用说明，独立取得执行授权；第 6 项仅用于正式页面生成。
已有准确请求授权或生成回执时核对并复用，不能因浏览器提交尚待回流而重新生图。生成完成后回到风格方向评审，用户明确选择及五项观察才构成风格批准。

`scripts/ppt-imagegen.mjs` 提供离线请求规划与 PNG/WebP/JPEG 尺寸识别。
输入 Provider 能力清单必须给出型号、16:9 尺寸、质量等级和来源证据；
默认优先使用当前 Image API 模型，网关扩展模型必须显式声明并单独验证。
低画质阶段不要求猜测最高画质档位；只有 final-render 必须提供已核对的最高档。
价格未知时必须显式标记 unknown，不得虚构按张费用；页面执行仍是单张请求；风格候选允许绑定4–6张总数并逐张执行。在执行记录中绑定已有的用户费用授权，不重复询价，也不自动重发未知结果。
脚本不读取全局 Skill、账号文件或密钥，不发网络请求，也不写审批。

`scripts/layout-preview.mjs` 提供 Flow 05 的三页校准准备。读取
[布局准备合同](references/layout-preparation.md)，校验上游锁并使用明确字体和
sharp/Pango 渲染固定字号的内容/布局参考、配方、1280×720 PNG 与缩略图。
参考稿告诉模型页面内容与安排，不规定最终字形；尚未生成模型页时不能批准校准或展开剩余页。
返回任务时区分“参考稿已渲染”和“模型整页已生成”。恢复时用当前字体/runtime 重新 validate。

`scripts/layout-visual.mjs` 提供校准页的 `plan` / `execute` / `inspect`。读取
[Provider 执行合同](references/provider-execution.md)，先展示目标地址、完整文案/布局
提示词、参考 PNG 的路径/哈希/用途、费用声明和 job_hash，绑定准确请求授权后再执行。
页面请求使用 `/images/edits` multipart，实际发送参考图；`data_scope` 为
`full-page-content-layout-and-reference-image`。旧无附件视觉层授权不能用于该请求。
真实凭据仅从执行环境读取；模拟模式限定本地回环且不读取凭据。请求沿用兼容
Images API 的 `background=auto`、`output_format=png` 和 `moderation=auto` 字段，
并分别记录请求尺寸与实际解码尺寸。已发送但结果
不明的尝试不可自动重发。保存模型整页仍不等于内容核对或校准通过。
当真实输出仅有不超过 0.1% 的比例偏差时，按
[近 16:9 规范化合同](references/aspect-normalization.md) 生成严格请求尺寸的
确定性派生图，保留原图和审计标记；更大偏差继续隔离阻断。
对已保存且符合阈值的失败结果，可用 `layout-visual.mjs recover` 离线采纳：
必须使用新的尝试 ID、源任务哈希和 `layout-visual-normalization` 审批，
`max_requests` 为 0；该路径不读取密钥、不发送网络，也不修改旧任务。

已有有效视觉结果时，使用 `scripts/layout-compose.mjs` 的 `compose` / `validate`
/ `review`，见 [整页评审工件合同](references/layout-composition.md)。该入口规范化模型页、
生成缩略图并记录血缘，不叠加本地文字、阅读底板、结构对象或评审标记，不再次调用 Provider。
保留的文字/结构层仅作参考；模拟状态和未批准状态由评审界面与元数据展示。
三页齐全仍不是校准批准，未解决的文字、数字、引用、视觉或对比度问题不得移除。

使用 `scripts/layout-calibration.mjs` 的 `review` / `inspect` / `record` 展示三页、
记录逐页七项人工核对及问题/建议，见 [校准评审合同](references/layout-calibration.md)。
记录绑定具体合成版本；技术阻断不可人工豁免，问题修复必须有新版本和复核依据。
主技能取得明确决定后调用自己的 approve-layout-calibration，图像角色不能自批。
批准后可只读重验，修改须显式 reopen；校准批准既不是整套布局锁，也不是付费授权。

校准批准有效后，用 `scripts/layout-full-plan.mjs prepare` 准备剩余页，随后按
[整套布局合同](references/full-deck-layout.md) 为每页规划、授权、生成和合成。
`layout-full-review.mjs` 展示整套并记录当前版本核对/问题；整套审批归主技能。
不得覆盖校准三页、复用过期校准代次或把整套批准当作最高画质请求授权。
Flow 06 首先使用 `scripts/final-render-plan.mjs prepare/validate WORKSPACE RUN_ID FONT_FILE`
生成并校验布局锁绑定的整页计划。所有页面均使用含文字整页模式；校准仍包含封面与复杂页；
3840x2160 只是标准目标，不是已生成或原生 4K 证明，计划本身不发送请求。

计划通过后，使用 `scripts/final-render.mjs execute WORKSPACE RUN_ID PLAN_JSON INPUT_JSON FONT_FILE --fixture`
或生产端去掉 `--fixture` 执行单页最高画质请求。每页必须绑定当前计划哈希、页面规格哈希、
布局构图哈希、Provider 能力和单次 `job_hash` 授权；三张校准页先执行，剩余页面必须等
`calibration-approve` 写入 `final-calibration-approval.json` 后才可执行。执行器保存 Provider
原生图和独立的标准 `3840x2160` 图：原生尺寸低于标准 4K 时使用确定性的 sharp Lanczos3
放大并记录输入/输出哈希，绝不把衍生图标成原生 4K。请求中断、尺寸错误或解码失败保持
`requires-review`，同一尝试不会自动重发。

最高画质整页成功后调用 `scripts/final-compose.mjs WORKSPACE RUN_ID PLAN_JSON JOB_HASH FONT_FILE`，
登记完整模型页及标准 3840x2160 派生图的可重验血缘；本地文字、引用和结构对象只保留为参考层，不覆盖模型页。
参考稿、Provider 原生整页与标准图分别保留。数据、图表和素材必须完整绑定并进入参考输入，
缺失绑定或 Provider 使用权限须阻断，不能静默漏项。

三页完整页面通过人工复核后，用 `final-render.mjs calibration-approve` 写入不可变校准批准；
决定的 selected_versions 必须指向合成哈希，page_checks 每页包含七项检查与证据引用，
详见 [最高画质合同](references/final-images.md)。整套页面完成后，用
`final-render.mjs final-approve` 写入 `final-image-lock.json`，并为页面顺序、精确内容、
布局保留、跨页连续性、素材重复、尺寸、4K 血缘和零阻断问题提供通过结果，再用
`validate` 只读重验。批准命令绑定整套计划、合成版本、Provider 配置、字体和校准锁；
验证器重新解码原图、重放确定性尺寸处理并核对像素和批准；精确内容观察必须来自真实核对。图像生成器不能自批。
完整页面锁不代表可编辑 PPT 已生成；Flow 07 仍需使用
包内 `ppt-slide` 完成重建与验证。

`scripts/final-review.mjs` 生成只读评审页，对照 Provider 原生整页与标准 4K 页面，
展示每页的模型、质量、渲染模式、尺寸、放大状态、问题和哈希。评审页不会写批准，也不会
把“已生成”提升为“已锁定”。

真实 Provider 参考图协议兼容性、整页文字/数字准确度、最高画质和费用须有单独执行证据；
不得把 dry-run 或占位稿描述为完整布局生成或 Provider 已验证。

## Output Contract

output contract: 可复现请求参数、输入摘要哈希、所选质量、预期尺寸及预算。
实际图片另行验证解码尺寸；元数据不能替代目视评审。

rollback boundary: 原生图、请求和已批准版本保持不可变；新尝试写入新版本。
trust report 与 `reports/output_quality_scorecard.md` 记录真实验证范围。
`file-backed fixture` 的 `input_files` 只引用公开或合成测试输入。

参照网关诊断、模型生命周期和 dry-run 规则时读取
[Image API Workbench 集成说明](references/image-api-workbench-integration.md)。

逐页低画质方案：页面规格在进入低画质阶段前必须携带独立 `visual_plan`。完整文案、已解析数据、布局参考与实际附件均绑定请求哈希；低画质图同时核验模型文字、内容准确性、布局与视觉方向。旧视觉层请求/合成/批准只保留为历史，不静默用于新模式，不自动迁移 Run。
