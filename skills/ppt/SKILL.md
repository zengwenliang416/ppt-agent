---
name: ppt
description: "处理演示文稿/PPT/slide deck 的新建、风格探索、素材准备、审查、修改、续做和交付请求。先检查当前工作区并按证据路由，不直接跳过需求、页面、布局、图像或交付审批。普通图片创作和一般文档写作不使用此技能。"
---

# PPT Agent

PPT Agent 的主协调技能。先读 [工作流合同](references/workflow.md)，
按当前文件和用户意图决定下一步；需要具体命令时读取
[运行时路由](references/runtime-routing.md)。不重复询问用户已经回答的问题。

## 入口与续做

使用包内 scripts/intake.mjs plan/init/validate 保存请求。区分新建、选风格、
审查、修订、续做、交付和素材准备。已有任务必须明确 target_run，并通过
scripts/checkpoint.mjs WORKSPACE RUN_ID 定位断点；不得用“继续”另起空白 Run。
新建或续做后必须读 [任务画布](references/workbench.md)，用
`workbench.mjs open WORKSPACE RUN_ID` 打开本机工作台；返回有效会话时复用同一地址。
本机服务只监听 127.0.0.1，草稿自动保存至 Run，明确提交经过持久回执和原阶段校验器。
用户说已经操作或继续时，先 `workbench.mjs inspect` 读取任务中的状态和回执，再 checkpoint。
仅勾选、自动保存、浏览器历史都不是批准；结果未知不得更换编号或自动重发。
日常流程不要求下载、交回完整 HTML；`build` / `export` 和“备份材料”仅用于可选离线备份/迁移。
离线材料已有标记时，优先通过受支持浏览器工具读取 `#workbench-session-state` 的原始文本，
执行 `capture-material`；只有明确 submission/submissions 才执行 `apply-material`。
原生桥或 file 策略失败必须如实说明；启动受支持的本机入口供用户继续，不绕过宿主策略。
若旧离线页仍有无法读取的独有记录，保留原页并只做一次备份导入，不要求再次批准。
新结果刷新同一工作台；未保存草稿、并发冲突和过期记录须先核对，不能覆盖或伪称收到。
总画布是全过程唯一交互界面：点击节点或单页，在当前画布内原生展开内容、审批和意见。
不另开研究/风格/叙事/图像评审 HTML，不嵌入旧评审页。缺项直接填写并回填。
已回答字段先保留其来源，勿让用户重填。每阶段更新后刷新同一画布。
`process-workbench-feedback` 必须消费意见和退回要求；退回阻断批准。
checkpoint 的 execution_authorizations 指向用户在画布批准的准确生成请求，执行前仍重验原有预算与参数。
图片框选绑定原图比例及当前哈希；占位图不接收修改请求。用户核对新图后才能解决。
文件发现只读有限目录元数据，不擅自读取/上传资料。同名 Run 不覆盖。

字体默认、可配置例外、字库检测与可编辑对象校验见 [字体规范](references/typography.md)。

## 阶段路由

- 研究交给 ppt-research；主技能取得明确决定后写研究与需求双锁。
- 风格未知时交给 ppt-imagegen 的 style-preview：问询、4–6 张低画质候选、
  对照与明确选择。已有答案直接复用；风格锁有效后才冻结依赖它的素材。
  风格候选生成请求在“风格选择”节点独立查看与授权，第 6 项仅负责正式页面生成。
  候选是不同设计语言，不是同一模板的不同页面。先按风格选择合同编写差异矩阵，
  在构图、信息层级、配色、字形和图像媒介上拉开差异；不得复用整套视觉约束。
- 素材、叙事和逐页规格交给 ppt-content；已有素材草案先 build 登记评审并刷新总画布，
  风格未定也可查看，风格确认后再冻结；在对应节点分别查看、修改并批准。
- 低画质布局、最高画质页面交给 ppt-imagegen；每阶段先三页校准，再展开整套。
  默认契约为 `full-page-text-v1`：固定字体稿仅作内容/布局参考，实际请求发送参考 PNG
  和完整文案，模型生成含文字的整页；本地不再叠字、底板或结构对象。
  阅读 [整页生图合同](../ppt-imagegen/references/full-page-generation.md)，逐项核对文字、
  数字和引用；风格、布局和最终图像批准是不同决定，不能互相替代。
- 可编辑重建交给包内 ppt-slide；逐页重建、真实渲染、审批和记录之后，
  整套 finalize/review/approve/validate 必须带显式字体并重验实时上游。
- 最终锁后按 [交付合同](references/delivery.md) 调用包内 deliver-deck：原样复制
  可编辑 PPTX、真实预览和备注，PDF/4K 按需打包，明确接受后才写交付锁。
  技术就绪不等于用户验收或发布。Flow 09/10 是插件发布与维护，不随每套 PPT 执行。

整套来源显示及来源型附录按 [来源显示合同](references/source-display.md) 处理：
在同一画布保存显示/隐藏和逐页语义标记，保留内部证据，受控重开审批后生成新请求。

## 决策与安全

文件存在、模型结果、worker 消息、测试通过和浏览器状态都不构成人工批准。
由主技能记录用户明确决定与当前哈希；“继续开发”不是作品批准。所有已授权操作
在其范围内继续有效，付费执行遵守用户预算与授权范围，不能捏造费用或决定。
未知结果的 Provider 尝试不自动重发、不擅自换 attempt_id 或后端。
模型图像不是文案/数据权威；错漏进入修复与重审，不能改写批准资料来迎合图片。
图像角色不能自批，禁止整页底图叠字冒充对象级可编辑。旧无字视觉层请求、合成与批准
不得静默复用于整页模式；先保留浏览器草稿，再按受支持续接路径准备新请求，不自动迁移 Run。

修改按 [受控修订](references/narrative-revisions.md) 先预览影响，再取得明确决定。
修订批准不等于新稿批准。保留历史、完成已授权的中断事务；不删除锁、不抢并发锁、
不覆盖外部修改、不用旧批准复活失效下游。未支持的恢复路径必须报告，不能绕过。

## 治理与证据

owner: PPT Agent maintainer。review cadence: per-release。
output contract: 按实时检查点路由请求并记录明确决定，不替代各阶段验证器。
rollback boundary: 保留已有 Run、批准历史与无关工作。
trust report: [信任边界](reports/trust-boundary.md)。
file-backed fixture 的 input_files 仅为 tests/ 中合成测试数据。
[reports/output_quality_scorecard.md](reports/output_quality_scorecard.md) 记录本地证据。
真实客户端自动路由、完整业务验收、安装与发布仍为 missing evidence。
