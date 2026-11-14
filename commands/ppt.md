---
description: "PPT Agent 当前工作流：请求入口 → 研究与素材 → 叙事/页面规格 → 低画质布局校准 → 整套布局锁 → 最高画质图片 → 可编辑 PPT → 交付"
argument-hint: "[--run-id=<id>] [--style=<style>] <topic>"
allowed-tools:
  - Read
  - Write
  - Bash
  - AskUserQuestion
---

# /ppt-agent:ppt

所有真实任务必须使用主技能 `skills/ppt/SKILL.md` 和
`skills/ppt/references/workbench.md`。从安装包定位
`skills/ppt/scripts/workbench.mjs open WORKSPACE RUN_ID`，打开完整任务画布。
日常用 `workbench.mjs open` 复用本机工作台，草稿自动保存，明确提交经持久回执核验。
助手继续前先 `inspect` 读取 Run；仅离线迁移使用 `capture-material` / `apply-material`，不要求反复下载 HTML。
不要求用户搬运 JSON；`serve` 同样复用活动会话，`build` / `export` 仅作为可选离线备份。
不要拿示例 HTML 替代实际 Run；提交后的 feedback 必须先处理，不能跳过再批准后续阶段。

这是 PPT Agent 的唯一主入口。先读取 `skills/ppt/SKILL.md`，再按当前 Run
工件和断点路由；不要调用旧的 SVG/Bento/手工 PPTX 交付流程。

## 当前阶段顺序

1. **请求入口**：识别意图，创建唯一 Run 并校验输入。
2. **研究与需求锁**：公开来源、用户目标、受众、语气、预算与限制形成双锁。
3. **素材冻结**：保存来源、数据、图片、权限、用途、哈希与缺口。
4. **叙事与页面规格**：生成鱼骨图 HTML，锁定叙事、页面顺序、布局语义、
   文案、数据引用和讲述信息。
5. **Flow 05 三页低画质校准**：发送固定字体参考稿与完整文案，由模型生成含文字整页，记录七项逐页观察、问题和建议；
   技术阻断不可人工豁免。
6. **Flow 05 整套低画质布局**：校准批准后复用三页，逐页生成剩余页；整套核对
   通过后写入 `layout-lock.json`。
7. **Flow 06 最高画质图片**：从布局锁开始，先做三页最高画质校准，再逐页生成
   原生最高质量图片与标准 4K 派生图，最后写 `final-image-lock.json`。
8. **Flow 07 `ppt-slide`**：使用包内 ppt-slide，以批准整页为视觉参考、批准资料为内容权威，
   导入绑定页面哈希的对象重建计划，核对字体/几何与独立资产，再生成对象级可编辑 PPT。
9. **Flow 08 交付**：可编辑整套锁重验后，按 `skills/ppt/references/delivery.md`
   复制准确 PPTX、真实预览、备注与清单；PDF/4K 按需打包，明确接受后写交付锁。
   安装、发布、部署和提交仍需单独授权。

## 断点路由

继续已有 Run 时执行：

```sh
node skills/ppt/scripts/checkpoint.mjs <workspace> <run-id>
```

按 `next_step` 执行对应 Skill。重要断点包括：
`review-layout-calibration`、`validate-layout-calibration`、
`review-full-deck-layout`、`validate-layout-lock`、
`validate-final-render-plan`、`validate-final-image-lock`、`review-editable-ppt`、
`validate-editable-ppt-lock`、`review-delivery-package`、`validate-delivery-lock`、
`recover-delivery-publication`。按主技能运行时路由执行，未支持的恢复/修订仍须阻断。

锁文件存在不代表审批通过；验证器必须使用当前字体、运行时、输入哈希和版本
重新核对。遇到恢复状态、并发写锁、外部改动或未知后续锁时停止，不删除锁，
不把旧工件当作当前批准。

## 图像调用边界

- 风格未知时只生成低成本候选，用于用户选择，不烘焙正文、数据或引用。
- 页面规格锁定后，`ppt-imagegen` 负责三页校准和整套低画质布局。默认
  `pipeline_contract=full-page-text-v1`、`render_mode=full-slide`；固定字体只作参考，
  `/images/edits` 实发参考 PNG 与完整文案，不再使用本地字形覆盖最终页面。
- 最高画质生成只在 `layout-lock.json` 之后；每个 Provider 请求必须显示完整
  提示词、参考附件路径/哈希/用途、目标地址、质量、尺寸、预算和 `job_hash`，绑定当前有效授权范围。
- 逐项核对模型生成的文字、数字、表格、引用；错漏必须修复并重审新版本。
  旧无字视觉层授权不能用于新整页请求，旧合成批准不能作为新模式验收。
- `PPT_AGENT_IMAGE_API_KEY` 只能由受控执行器从环境读取，不能写入输入、收据、
  HTML、日志或审批记录。模拟图和拦截测试不能冒充真实 Provider 证据。
- 失败、结果不明、尺寸不符或上游变化时停止重发；保留原始字节和收据。

## 用户审批边界

研究、叙事、页面规格、三页低画质校准、整套布局锁、三页最高画质校准、整套
最终图片、可编辑 PPT 和交付都是独立用户确认点。一个阶段的批准不自动授予
下一个阶段权限；`layout_approved`、`final_image_approved`、`editable_ppt_approved`
和 `delivery_approved` 不得互相推断。

## 当前未完成能力

真实 Provider 整页文字准确度、最高画质能力、画质和费用须有单独执行证据。
参考图请求、尺寸规范化、内容观察和最终锁的工程测试不构成真实模型或作品验收。
Flow 07 的对象重建还须逐页核对批准整页并经过真实 Office 渲染；Flow 08 继续使用
本地打包、恢复与交付锁。自动修复、真实作品验收、受控重开已接受交付及安装发布
分别记录，不能用测试决定冒充业务批准。
