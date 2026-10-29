---
name: ppt-research
description: "PPT Agent 内部研究角色。将已确认的演示目的、受众和范围转为研究计划，收集来源与逐条 Claim 证据，核对冲突、时效和覆盖，输出本地研究评审。普通聊天、页面绘制、图片生成和 PPTX 重建不使用此技能。"
---

用户查看先使用主技能 `ppt/scripts/workbench.mjs build WORKSPACE RUN_ID` 生成的持久总画布；
用户明确提交后由主技能读取材料记录，以 `capture-material` / `apply-material` 写回。
查看与审批直接在画布对应节点/页面展开；不要再打开独立研究、风格、布局或重建评审 HTML。
阶段快照 HTML 仅作为检查证据，交互统一留在总画布。具体交互以 `../ppt/references/workbench.md` 为准。

# PPT Research

读取 [研究合同](references/research-contracts.md)。主技能负责提问和审批；
本技能不得自行批准计划或最终双锁。

1. 接收入口文件，形成带来源的 Brief。缺项用 `scripts/research.mjs brief-form`
   生成 HTML，由用户在制作方案里填写；`apply-brief` 把返回的 JSON 记为
   user_explicit。不要在对话里逐项追问已经交给表单的字段，也不要重复询问
   已有明确答案的字段。表单结果不构成研究或需求批准。
2. 将问题分配给独立 track，声明来源策略、时间截止、风险和查询/来源/重试上限。
   `budgets.seconds` 是助手对研究用时的估计，超出仅提醒，不能据此拒绝成果评审。
   只有用户明确指定研究时限时，才记录 `time_limit:{seconds,origin:"user_explicit",user_message_ref}`。
   来源必须是用户真实要求，不能把助手估时或用户笼统同意计划解释为明确时限。
   费用和请求次数仍独立校验。实际耗时如实保留，不减小记录、不重置已有研究来消除提醒。
3. 执行 `scripts/research.mjs prepare WORKSPACE RUN_ID INPUT_JSON`。
   返回待审批时停止检索，由主技能展示计划并获取绑定计划哈希的决定。
4. 使用包内 `../agent-reach/SKILL.md` 的公开检索方式；检索到网页只是线索，
   必须阅读全文相关片段、核对发布者及日期，不能只用摘要填充 verified。
   每条来源保留短证据定位和来源内容哈希，不复制完整版权文档或私密原文。
5. 先用 `progress WORKSPACE RUN_ID` 查询 track 请求指纹和复用状态。
   每个 track 输出独立 sources、claims、outcomes、gaps、usage，再用
   `save-track WORKSPACE RUN_ID INPUT_JSON` 保存，输入包含 track 和 request_hash。
   指纹相同且结果校验通过的 track 不重复收集。所有 track 齐备后，主线程
   用 `aggregate-saved WORKSPACE RUN_ID` 生成账本。实际并发不得超过预算。
   检查进度时分别报告提醒与阻断；超过估时继续完成当前范围，若用户明确时限或次数上限
   已达到则停止扩展研究，保存已取得的成果。结果未知的付费请求不得自动重试。
   修复过的不同结果不能覆盖原 track，必须保留旧结果并另行规划修订。
6. 先用 `readiness WORKSPACE RUN_ID` 查看实时证据阻塞。关键性与风险分开判断：
   高风险结论保持独立佐证要求；适用的一手记录、可复算结果和明确归因的报告，
   按研究合同用 `assess` 登记绑定当前计划和 track 哈希的核验方式、证据和使用限制，
   再执行 `aggregate-saved`。复算工件需实际检查，不能只填“已验证”；核心冲突和
   关键缺口不得豁免。非关键差异保留原状态、来源和影响范围，交给用户明确接受。
   校验通过后，根据证据处理第二轮澄清，使用
   `build-research-review.mjs WORKSPACE RUN_ID INPUT_JSON` 生成 HTML 和 Markdown。
7. 交给主技能展示最终需求、证据、限制和指纹。主技能记录用户决定后写双锁。
   初始需求未含 key_messages 时，在独立的最终 Brief 中补齐本轮研究归纳：保留
   model_suggestion/external_evidence 来源、evidence_ref 和对应已核实 claim_ids。
   通过 build-research-review.mjs 保存待审版本，不回写已规划的 brief-draft.json，
   不改原计划哈希。已明确给定的关键信息和原研究方向不通过此路径替换。

这些脚本验证证据结构与一致性，不替代真实检索或证明陈述为真。当前不能自动
判断两个机构的独立性、支持关系或文本的事实性，必须保留可核查来源并人工复核。
