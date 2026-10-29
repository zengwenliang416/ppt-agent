# Changelog

## 2.0.0-rc.6 — 明确确认交互与研究用时规则

- 确认入口按研究计划、研究结果、校准、整套稿件及交付命名，展示本次决定的影响。
- 展开确认区后收起原操作栏，只保留返回查看和唯一提交按钮；同意说明选填，意见/退回必填。
- 提交后显示待处理回执并阻止重复提交，刷新保持回执；失败保留草稿，可返回继续查看。
- 审批仍验证原始决定、核对项、限制和内容版本；空说明的操作摘要与用户输入分开记录。
- 助手预计研究用时只提醒，只有带真实用户依据的明确时限才阻断；原始耗时与证据保留。
- 超时估算与请求次数限制分开显示，已有研究可重新汇总进入评审，不触发重复检索或自动批准。
- 初始未给出的关键信息可由已核实结论形成独立待审需求，保留原规划依据，避免研究完成后无法补齐最终需求。

## 2.0.0-rc.5 — 持久材料与标记续做

- 完整阶段评审和图片内嵌到任务 HTML；默认不启动临时服务。
- 按任务、内容版本保存勾选、说明和编辑草稿；保存 HTML 可携带标记，存储不可用明确提示。
- 助手直接读取页面提交记录，原阶段校验后写回；草稿不构成批准，旧版本拒绝，重复决定不重放。
- 保留原有 HTTP 操作入口及鉴权，已打开页面断开后仍能阅读、标记并保存材料。
- 材料图片去重并生成有界阅读预览，保留高清原文件与图片哈希；窄屏工具栏完整可见。
- 增加无服务浏览器、跨标签/浏览器恢复、窄屏键盘、旧提交与跨 Run 拒绝的回归覆盖。

## 2.0.0-rc.4 — 限制整体确认

- 将限制清单改为分类摘要、可展开明细与一次整体确认；研究和需求保持独立确认，限制数量不增加勾选次数。
- 相同表述合并显示，确认仍绑定全部原始限制编号；关键证据缺口继续阻塞。
- 内容变化后拒绝旧提交并清空确认，突出新增、调整和移除项。
- 增加 100 条限制、键盘确认、窄屏、遗漏/多余编号及过期提交验证。

## 2.0.0-rc.3 — 研究证据评审修复

- 区分关键性与核验风险；新增绑定当前证据哈希的一手记录、复算结果与归因报告核验记录。高风险结论保留独立佐证要求。
- 非关键资料差异可明确限定范围后进入评审，保留冲突来源；核心缺口仍阻塞。
- 检查点与画布重算实时研究状态，展示具体阻塞及必须接受的使用限制。原始研究与批准历史保留。
- 本地开发候选；研究评审就绪不代表用户已批准或完整 PPT 制作通过。

## [2.0.0-rc.2] — 2026-10-27 — 本地开发候选

- 统一持久任务画布和当前 Flow 01–08 入口，清理旧 SVG 工作流角色说明。
- 共享 structured_scene 保留流程、架构、连线、指标和表格单元格；统一预览、4K 与 PPT 几何。
- 修复 PPT 连线/文字缩放、端点重选、4K 结构层顺序、风格解码器版本误判和画布卡片裁切。
- LibreOffice 转换使用独立 profile 和当前用户级串行锁，避免并发转换争用。
- 增加固定输入验证、可复现打包、文件清单和哈希；193 项回归全部通过，真实 Office 开启，零跳过。
- 不自动迁移历史 Run；不包含真实 Provider 画质/计费验收、用户作品接受或正式发布。

## 历史 SVG 工作流记录

### Added
- **Validated PPTX/HTML delivery script**: Add `skills/_shared/scripts/deliver-deck.mjs` as the executable Phase 7 path. It copies final SVGs, generates `index.html`, generates `speaker-notes.md`, packages a vector-backed PPTX, and writes `delivery-manifest.json`.
- **llmdoc maintainer documentation**: Add an internal `llmdoc/` documentation hub covering project overview, workflow architecture, maintenance guides, and repository conventions for `ppt-agent` maintainers.
- **agent-reach skill**: Self-contained multi-platform search & read skill (14+ platforms). Zero external dependencies — uses upstream CLI tools (curl+Jina, gh, yt-dlp, xreach, mcporter) directly with tier-based graceful degradation. Includes `probe.sh` for runtime tool detection.
- **MIT LICENSE** for agent-reach skill (derived from [Agent Reach](https://github.com/Panniantong/Agent-Reach) by Agent Eyes).
- **GPT-5.4 OpenCode showcase**: Add the new Xiaomi SU7 deck assets, review artifacts, and preview output for the latest 12-slide example.

### Changed
- **Delivery contract hardened**: Default delivery now requires PPTX, HTML preview, speaker notes, copied SVGs, and `delivery-manifest.json`; agents must not announce completion if the delivery validator fails.
- **Gemini role redefined**: From "quality reviewer" to "layout & aesthetic optimizer". Gemini now proposes concrete visual improvements, not just compliance checks.
- **Gemini intermediate artifacts preserved**: Raw Gemini outputs (`gemini-raw-*.md`) are kept in `${RUN_DIR}/reviews/` for traceability and debugging.
- **research-core agent**: Replaced `agent-reach` CLI dependency with probe-first flow — detects available tools at runtime and selects the best search method per platform.
- **README showcase**: Add GPT-5.4 OpenCode comparison entry and slide gallery references.
- **Documentation contracts synchronized**: Refresh `llmdoc/`, `README.md`, and `CLAUDE.md` to match the current workflow contracts for style registry discovery, `--run-id` resume behavior, `outline.json.approved`, batched `draft_slides_ready`, and delivery artifacts.
- **Review fallback docs corrected**: Update maintainer- and user-facing docs to reflect the real Gemini-unavailable behavior — technical validation only, with no fabricated aesthetic optimization loop.

### Removed
- **Legacy Xiaomi SU7 example bundles**: Remove archived `ppt-xiaomi-su7-2026`, `ppt-xiaomi-su7-launch`, and `ppt-xiaomi-su7-new-launch` assets.
