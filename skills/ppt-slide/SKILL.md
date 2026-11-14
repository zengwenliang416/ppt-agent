---
name: ppt-slide
description: "PPT Agent Flow 07：在 final-image-lock.json 有效后，把批准的页面规格、图层、素材和最高画质图片重建为对象级可编辑 PowerPoint。普通图片/PDF/扫描 PPT 转换不使用此 Skill。"
---

用户查看使用主技能 `ppt/scripts/workbench.mjs open WORKSPACE RUN_ID` 的本机总画布并复用会话；
草稿自动保存到 Run，明确提交经过持久回执和原阶段校验。助手继续前先 `inspect` 读取记录。
`build` / `export` 和“备份材料”只用于可选离线备份；旧离线记录才用 `capture-material` / `apply-material` 导入。
查看与审批直接在画布对应节点/页面展开；不要再打开独立研究、风格、布局或重建评审 HTML。
阶段快照 HTML 仅作为检查证据，交互统一留在总画布。具体交互以 `../ppt/references/workbench.md` 为准。

# PPT Slide

`ppt-slide` 是 PPT Agent 的内部 Flow 07 Skill。它只消费当前 Run 的锁定工件，
不负责重新设计页面、不负责生成图片，也不负责最终交付发布。

## 入口门禁

开始前必须验证：

- `narrative/page-spec-lock.json`
- `imagegen/layout/layout-lock.json`
- `imagegen/final/final-image-lock.json`
- 每页选中的原生图和标准 4K 图
- 页面规格、布局配方、素材、数据、权限、字体和来源哈希

入口适配器是 `scripts/prepare-ppt-agent-run.py WORKSPACE RUN_ID --font-file FONT_FILE`。
它通过包内 Node 验证器核对批准、上游布局锁、当前计划和最终图片。
当前入口仅接受 `pipeline_contract=full-page-text-v1` 的完整模型页面锁，并重验批准。
旧视觉层/固定字形合成锁、模拟图片和缺失观察仍阻断；不自动迁移历史 Run。
含文字整页作为 `source.png` 视觉参考，不导入为背景。`render_contract` 保存批准语义、
参考稿文字/结构和初始几何；`font_decision` 也是排版参考，不能当成模型字体证据。
逐页重建必须提供绑定原图及 page_request 哈希的对象计划，按模型画面核对字体、
字号、位置、层级及独立视觉素材。准确文字、数字、引用继续以批准语义为权威。

## 重建边界

迁移自 [ningzimu/image-to-editable-ppt-skill](https://github.com/ningzimu/image-to-editable-ppt-skill)，
固定版本和改动见 [SOURCE.md](SOURCE.md)。`cli/editppt` 继续作为页面 Manifest、
页面验证和最终组装的执行面；每页必须从自己的 `manifest.json` 可重建。

必须使用原生对象的内容包括标题、正文、引用、页码、简单形状、表格、支持的图表、
公式、流程结构和演讲备注。照片、复杂插画、纹理和无法稳定重建的复杂视觉可以作为
独立、可替换、带来源哈希的位图对象。

禁止把整页最终图片作为背景再叠加可编辑文字，也禁止在已有结构化内容时使用 OCR
覆盖批准文案、数据、标签或引用。禁止调用 `editppt image generate/edit`，禁止读取
`~/.codex/auth.json`、`~/.editppt/config.yaml` 或引入第二个图像后端。

## 执行顺序

```text
prepare-ppt-agent-run
  -> editppt run next
  -> page dispatch / local claim
  -> page Manifest + PPTX + preview + validation
  -> page render / review / explicit approve
  -> editppt run record
  -> editppt run finalize
  -> editable-ppt-review
  -> editable-ppt-lock.json
```

多页 Run 必须使用页面级 worker；单页才允许主流程在 `editppt run dispatch --local`
声明本地 claim 后重建。`editppt run record` 和 `finalize` 是状态写入与验证权威，
不能手写状态文件绕过它们。

当前重建命令是 `editppt page reconstruct EDITABLE_RUN --page PAGE_ID --agent-id OWNER
--plan OBJECT_PLAN_JSON`，必须先完成 dispatch。对象计划格式见
[对象重建计划](references/object-reconstruction.md)。它可调整参考稿的几何/字号/颜色、
逐对象选择核对后的字体；不能改写或漏掉批准文字、表格单元格、图表数据和来源。
本地构造器生成原生文字、形状、连接线、表格、line/bar 图表、简单公式及独立图片。
复杂视觉须显式提供去文字背景或分离素材及来源记录；缺素材不能拿整页图叠字替代。
全原生页面可不含任何位图。重复运行不会覆盖已有候选稿；尚未生成候选时可提供
修正对象计划，旧计划和独立素材保留在不可变历史中。

验证重新从准备请求构造 Manifest，并逐一比对 PPTX 的解压包成员。结构通过记录为
`structural_passed:true`，不等于交付通过。当前 `preview.png` 是 Pillow 诊断图，
不是 PowerPoint 渲染；自动生成的 `quality_checks` 保持空对象，候选稿 `passed:false`。

`page render` 使用隔离 LibreOffice 导出 PDF，再用 Poppler 生成 1920x1080 图；
不自动安装依赖。`page review` 重验并返回只读对照页与 review_hash。不得冒称
Microsoft PowerPoint 实机验收。自动文字/字体检查不能代替人工字形、换行和裁切检查。

用户完成七项逐页观察并明确接受 PowerPoint 尚未实机验证后，才可 `page approve`
导入绑定当前 render_id/review_hash 的用户决定。不要将“继续开发”当作作品批准。
批准写入不可变历史，validate 重验实际 PDF/PNG、字体、代码和引擎指纹后可放行 record。
此批准只覆盖准备时的页面快照，报告 `upstream_revalidated:false`。整套上游重验、
整套渲染/批准由下面的独立入口负责；逐页批准不能直接声明整套完成。

`run finalize EDITABLE_RUN --font-file FONT_FILE` 经过 Node 上游验证器，重新验证
完整 Flow 06 锁链并核对准备页序、精确内容、素材、字体、备注和逐页批准。它只
组装整套候选，导出实际 PDF 并逐页与已批准单页渲染比对，不会自动生成最终锁。
`run review` 返回只读整套对照页、deck_id/deck_hash/review_hash 与跨页检查项。
用户明确批准后调用 `run approve --decision FILE --font-file FONT_FILE`，写不可变
批准、最终验证和 `editable-ppt-lock.json`，最后推进 complete。`run validate`
每次重验实时上游、实际 PPTX 包/渲染、逐页文件和审批历史；不能只看锁文件存在。
各整套命令需要显式字体。不得绕过 Node 入口直接调用内部 Python 构造器。

## 质量门禁

确定性检查覆盖锁链、精确文案和数据、对象结构、几何、字体、素材权限、来源、
Manifest 重建、PPTX 包完整性、备注和页面顺序。视觉检查比较重建预览与选中的
最终图片，检查布局、层级、裁切、图表、Logo、引用和跨页连续性。

所有阻断问题必须解决后才能记录页面、组装整套或写入 `editable-ppt-lock.json`。
最终锁必须包含每页请求、Manifest、PPTX、预览、验证和结果哈希，以及明确用户批准。

## 资源

- [Flow 07 适配边界](references/ppt-agent-adapter.md)
- [页面对象决策树](references/page-decision-tree.md)
- [Manifest 合同](references/manifest-schema.md)
- [页面 Worker 合同](prompts/page-worker.md)
- [editppt CLI 合同](references/cli-helper.md)
- [真实渲染与逐页批准](references/visual-review.md)
- [整套验收与最终锁](references/deck-lock.md)

## 治理与证据

owner: PPT Agent maintainer。review cadence: per-release。
output contract: 实时上游重验、对象级 PPTX、真实渲染、显式逐页/整套批准和最终锁；不自动批准。
rollback boundary: 不覆盖现有 Run，不改写上游锁；迁移源码可与固定提交比较。
file-backed fixture 的 input_files 仅为 tests/ppt_slide_runtime_test.py 中的合成内容。
trust report: [边界报告](reports/trust-boundary.md)。
[evals/trigger-cases.json](evals/trigger-cases.json) 为正例、反例及相邻技能的本地路由样例，
只验证规则匹配，不代表真实 Codex 客户端已加载或正确路由。
[reports/output_quality_scorecard.md](reports/output_quality_scorecard.md) 记录验证范围；
本地合成输入已生成真实 OOXML PPTX 和 LibreOffice 渲染；真实 Run 与人工视觉验收、
PowerPoint 实机验证、安装、发布和
完整 Governed 证据仍为 missing evidence。
