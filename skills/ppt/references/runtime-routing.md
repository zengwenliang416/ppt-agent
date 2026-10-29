# Detailed Runtime Routing

所有真实任务必须使用 [任务画布](workbench.md) 作为统一入口。
Run 初始化并保留已知 Brief 字段后执行 `scripts/workbench.mjs build WORKSPACE RUN_ID`，打开持久材料。
继续时先读取页面标记与明确提交记录，用 `capture-material` / `apply-material` 写回；不默认启动服务。
不要再把演示 HTML 或 `workbench-example.json` 当成实际任务。
画布保存后运行 checkpoint；反馈优先处理。该画布仍复用以下阶段合同。

先读取 [工作流合同](workflow.md)。以用户请求和当前文件为依据，
区分明确要求、文件事实、模型推断。用户已经回答的问题不重复询问。

## 请求入口

1. 判断意图：`new-deck`、`style-exploration`、`review`、`revision`、
   `resume`、`delivery` 或 `material-preparation`。
2. 准备输入 JSON：`text` 保留用户请求，`intent` 为上述值，`reason`
   说明分类依据，`constraints` 只填用户明确要求。继续已有 Run 时写
   `target_run`；没有明确目标时先呈现候选并让用户确定。
3. 从本技能所在目录定位脚本，以绝对路径执行：
   `node <skill-dir>/scripts/intake.mjs plan --workspace <workspace> --run-id <id> --input <file>`。
4. 只问阻止下一步、而且当前表单没有覆盖的问题。制作方案的缺项用
   `scripts/workbench.mjs build` 打开真实任务画布，填写后由助手读取明确提交并回填。
   离线场景才用 brief-form/apply-brief。不要把同一字段改成对话追问。
   确认目标后执行同样参数的 `init`，再用 `validate` 校验保存的请求。新请求 ID
   使用小写字母、数字和连字符。
5. 现有同名目录会拒绝覆盖；同主题不能作为自动续做依据。审查/修改/
   续做/交付先新建独立请求记录，再校验明确目标的相关阶段锁。

## 执行边界

- 文件发现仅检查有限目录的元数据，不自动读取原文或上传素材。
- 入口的 `ready-for-next-step` 只表示可以开始下一步，不代表任何审批。
- `target-lock-validation-required` 必须由对应阶段验证器解决；
  验证器尚不存在时报告该事实，不能凭锁文件存在放行。
- 图像生成归 `ppt-imagegen`，可编辑重建归 `ppt-slide`；
  只有包中实际存在并通过验证的技能/脚本才可调用。
- 研究流程调用包内 `ppt-research`。评审前核对 HTML 中的 Brief、来源、
  Claim 和缺口；用户批准后才使用 `scripts/approve-research.mjs` 记录
  绑定所展示哈希的计划审批或双锁审批，不让研究角色自己审批。
- 续做时执行 `scripts/checkpoint.mjs WORKSPACE TARGET_RUN_ID`，
  按当前入口或研究双锁返回的断点继续。后续阶段验证器尚未实现时明确阻断，
  不能调用旧 SVG 交付路径伪装新流程完成。
- 修改已批准的页数、时长或语气时，先运行
  `scripts/amend-requirements.mjs preview WORKSPACE RUN_ID INPUT_JSON`。
  展示影响和指纹，用户确认后通过 `apply` 保存新需求锁与旧锁历史。
  返回 `research-replan-required` 时重新规划研究，不能降低变更级别绕过。
- 研究双锁通过后调用包内 `ppt-content` 的 material-pack 模式。普通素材包
  经校验自动冻结；超载或用户要求显式检查时，由主技能记录本次材料决定。
  来源、权限和必需内容问题不能用审批直接豁免。
- 风格未知时，在素材冻结前先走 `ppt-imagegen` 的 style-preview question/plan/
  execute/review；复用用户已有答案，仅补问未定偏好。展示 4–6 张低画质候选并
  取得明确选择和观察后调用 approve，生成 style-lock，再回到素材流程。
  `review-style-candidates` 与 `validate-style-lock` 分别路由至该脚本 review/validate。
  具体输入与授权见 [风格选择合同](../../ppt-imagegen/references/style-selection.md)。
- 素材冻结后进入 `ppt-content` 的叙事和页面规格模式，在总画布展开叙事与页面，并分别
  获取叙事与整套页面规格批准。可以启动本地受控评审服务，也可在对话确认后
  使用 `scripts/approve-narrative.mjs narrative|pages WORKSPACE RUN_ID DECISION_JSON`。
  后续图像生成不能用旧 SVG 流程代替。
- 已批准叙事或页面需要修改时，读取 [受控修订](narrative-revisions.md)，
  用 `scripts/amend-narrative.mjs preview` 展示影响 HTML，取得绑定 review_hash
  的用户决定后再 `apply`。页面局部修订保留叙事锁，结构修订重开双锁；修订
  决定不等于批准新稿。结构重新批准后，用 `reuse-preview` / `reuse-pages`
  复用依赖未变的页面，再按原流程获取整套页面规格批准。
- checkpoint 返回 `recover-narrative-revision` 时，使用上述脚本的 `recover`
  完成已授权但中断的写入；遇到并发写锁、外部修改或下游尚未支持的锁时停止，
  不删除锁、不覆盖外部改动，也不把中断状态当作有效批准。
- 页面规格锁通过后，可调用包内 `ppt-imagegen` 的布局校准准备路径。仅展示
  三页占位内容/几何稿时，明确说明 Provider 未执行，不能据此批准校准、展开
  剩余页面或写布局锁。checkpoint 返回 `validate-layout-preparation` 时，用
  当前字体和渲染 runtime 重新验证准备工件，不凭 PNG 存在跳到最高画质生成。
- 校准视觉层按 `ppt-imagegen` 的 layout-visual plan/execute/inspect 操作，
  展示准确提示词、Provider、请求次数与费用，并绑定当前有效授权；已有授权
  在其范围内继续有效。超时/中断只检查保存的尝试，不换 attempt_id 自动重发。
  然后 layout-compose 合成，按 [校准评审合同](../../ppt-imagegen/references/layout-calibration.md)
  记录三页观察和问题。明确批准归主技能 approve-layout-calibration，图像角色不自批。
  checkpoint 的 validate-layout-compositions/validate-layout-calibration 要求重验
  当前图层/字体/收据与决定。修改已批校准先 reopen，不自写锁；三页批准不代表整套。
- 校准批准有效后按 [整套布局合同](../../ppt-imagegen/references/full-deck-layout.md) 准备并
  逐页展开剩余页，每次请求绑定有效授权范围。完整预览和逐页核对通过后，
  用户确认全部选中版本及风格/密度/节奏/素材重复四项跨页观察，主技能执行
  `scripts/approve-layout.mjs approve WORKSPACE RUN_ID DECISION_JSON FONT_FILE`。
  checkpoint 的 `review-full-deck-layout` 和 `validate-layout-lock` 必须用当前
  图层、字体和审批重验。布局锁不等于最高画质或交付批准；Flow 06 使用独立请求与批准。
- `plan-final-render` 路由至 `ppt-imagegen/scripts/final-render-plan.mjs prepare`，
  `validate-final-render-plan` 使用同脚本 validate；两者需要当前字体/runtime。
  计划只定义模式与最终校准集，不生成图片，也不能写最终图片批准。
- Flow 06 先执行视觉层请求，再调用 `final-compose.mjs` 生成完整页面并展示
  `final-review.mjs`。逐页七项观察及完整合成版本批准后才能写三页校准或整套锁。
  `validate-final-calibration` 路由到 `final-render.mjs calibration-validate`，
  `validate-final-image-lock` 路由到同脚本 validate；都需要当前 PLAN_JSON/FONT_FILE。
- Flow 07 的包内 `ppt-slide` prepare 会重验 Flow 06 v2 完整页面锁，再创建重建
  Run。视觉背景、旧版锁或未完成检查不得进入重建；不直接调用内部构造器绕过门禁。
- Flow 07 逐页 reconstruct/render/review/approve/record 后执行包内 run finalize，
  展示整套真实渲染并取得明确批准，再 run approve 写最终锁。checkpoint 的
  review-editable-ppt/validate-editable-ppt-lock 对应 run review/validate，均传显式字体。
  “继续开发”不等于作品批准，Flow 07 完成也不等于交付或发布完成。
- Flow 08 按 [交付合同](delivery.md) 使用包内 `_shared/scripts/deliver-deck.mjs`
  build/review/approve/validate/recover。旧 `--format=svg` 和 SVG 重建行为已移除。
  checkpoint 的 review-delivery-package/validate-delivery-lock/recover-delivery-publication
  分别对应 review/validate/recover；均带显式字体并重验实时上游。
  已接受包不能直接替换；未接受包的替换必须绑定用户确认的旧 package_hash。
