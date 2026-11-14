---
name: ppt-content
description: "PPT Agent 内容角色。将批准的研究、数据和素材整理成可追溯的内容模块，并为叙事与页面规格规划提供输入。素材整理不决定最终页序，不生成创意图片，不自行批准研究或页面设计。"
---

用户查看使用主技能 `ppt/scripts/workbench.mjs open WORKSPACE RUN_ID` 的本机总画布并复用会话；
草稿自动保存到 Run，明确提交经过持久回执和原阶段校验。助手继续前先 `inspect` 读取记录。
`build` / `export` 和“备份材料”只用于可选离线备份；旧离线记录才用 `capture-material` / `apply-material` 导入。
查看与审批直接在画布对应节点/页面展开；不要再打开独立研究、风格、布局或重建评审 HTML。
阶段快照 HTML 仅作为检查证据，交互统一留在总画布。具体交互以 `../ppt/references/workbench.md` 为准。

# PPT Content

叙事鱼骨图里，章节顺序调整使用 `reorder-sections`：整章页面一起移动。全局画布上的拖动只生成这份结构调整 JSON，不写叙事锁。Harness 在叙事尚未批准时，把它交给 `edit-narrative`；已经批准的结构走受控修订。

## Material Pack

读取 [素材合同](references/material-contracts.md)，按已批准的研究与需求双锁整理
素材，不重新发起一般性研究。发现关键事实缺失或冲突时返回主技能处理。

1. 将素材声明为 assets，内容主张整理为 modules，原始数据整理为 datasets。
   每项都写明来源、优先级和原因，不用文件类型代替内容模块。
2. 用 `scripts/material-pack.mjs preview WORKSPACE RUN_ID INPUT_JSON` 检查
   文件、权限、数据和覆盖。普通路径不问多余问题。
3. 草案可读后必须用同脚本的 `build` 登记完整评审，再 build/刷新同一工作台。
   仅 preview 或将输入放在 work/ 不会进入工作台，不能据此声称已展示。
   风格未定仍展示模块、数据和素材，中文提示“可查看，待风格确认后冻结”，并提供风格入口。
   如果返回 blocked，解决具体问题后重建；如果返回 awaiting-material-decision，由主技能展示指纹和原因，
   得到用户决定后再传入 decision，不能由本角色自批。
4. 未选素材只记录清单。选中素材才按内容哈希保存快照；未知版权、私密、
   大文件不自动复制。上传 Provider 和最终嵌入是不同权限。
5. 用 `validate` 核查冻结，再交给后续叙事规划。材料 Markdown 或 HTML
   的存在不能作为完成依据。

当前实现支持显式风格约束、公开本地素材、JSON 原始数据及明确的数值倍数换算。
未知风格需等待图像风格锁验证接入。PDF/DOCX/PPTX 提取、OCR、缩略图、创意图、
最终像素布局尚未由本技能实现，不得声称已执行。

## Narrative Plan And Page Spec

读取 [叙事合同](references/narrative-contracts.md)。素材冻结通过后，提出一个
推荐叙事；只有存在实质取舍时才给出 2–3 个候选，并说明原因。

1. `scripts/narrative.mjs plan WORKSPACE RUN_ID INPUT_JSON` 保存候选和所选叙事。
2. 主技能 build 同一工作台，在“叙事结构”查看整套故事板与单页方案。
3. 在该画布回流用户明确提交并批准叙事后才写页面规格，不启动独立评审页。
4. `scripts/narrative.mjs pages WORKSPACE RUN_ID INPUT_JSON` 校验逐页近终稿、
   Claim/素材/数据引用、演讲要点、语义区域树和预算，再生成新的鱼骨图评审。
5. 用户在第二次评审中批准整套页面规格后，执行 `validate` 再进入 Flow 05。

叙事批准前，可用 `edit-narrative WORKSPACE RUN_ID OPERATION_JSON` 按用户决定
切换候选、重排页面/章节、增删或合并拆分页面。操作必须绑定当前 plan_hash，
说明原因，提交完整的新内容；不可缩减必用模块、越过预算或复用已删除页面 ID。
正式鱼骨图提供候选对比、逐页前移后移、结论/角色/时间编辑和章节折叠。全局画布上可以拖动章节调整顺序，也可以拖动章节里的页面调整这一章内部的先后，并下载 `ppt-structure-response.json`。复杂结构操作
字段见叙事合同。已有叙事锁或页面规格时，返回主技能处理修订，不能删除锁绕过。
主技能的 `amend-narrative.mjs` 负责锁后修订及授权；结构重新批准后，可由其
`reuse-preview` / `reuse-pages` 恢复未受影响页面。只为明确要求重审/新增的
页面准备 replacements，重新核对过渡和证据，不把修订授权当作新稿批准。

默认无需服务；必要时复用持久入口，不按阶段启停。所有令牌仅在会话中，
不能写到 Run、报告或最终交付里。HTML、浏览器状态和本角色的检查都不能替代审批。
