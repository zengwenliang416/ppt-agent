# PPT Agent

面向 Codex 和兼容插件宿主的 PPT 制作插件。当前开发版本为 **2.0.0-rc.6**。

以一个任务画布连接需求、证据、风格、页面设计、图像、可编辑 PowerPoint 和交付。
Run 中的结构化内容是权威来源；画布、合成图和 PPT 原生对象使用同一页面设计。

## 制作流程

| 阶段 | 内容与产物 |
| --- | --- |
| 01 请求 | 明确目标、受众、材料、页数与使用场景，创建唯一 Run |
| 02 研究 | 核验来源并分别确认研究结果和制作需求 |
| 风格 | 未指定风格时比较低成本候选，明确选择后锁定 |
| 03 素材 | 冻结经过权限和来源检查的内容模块、数据与素材 |
| 04 页面设计 | 确认叙事、逐页文案、区域、流程节点、连线、指标与表格 |
| 05 布局 | 三页低画质校准，确认后展开整套并锁定布局 |
| 06 最终图 | 最高质量校准与整套页面；文字和结构对象按原生分辨率绘制 |
| 07 可编辑稿 | 原生文字、形状、连接线和独立视觉层，经过真实 Office 渲染检查 |
| 08 交付 | 原样复制批准的 PPTX，提供离线预览、备注、验证与文件清单 |

用户的阶段决定保存在 Run 中。工程测试、文件存在和“继续开发”不能代替作品验收。

## 画布入口

从安装包内的 [主技能](skills/ppt/SKILL.md) 开始。查看任务先生成持久 HTML：

```sh
node skills/ppt/scripts/workbench.mjs build WORKSPACE RUN_ID
```

输出 `WORKSPACE/openspec/changes/RUN_ID/workbench/index.html`，包含完整评审、限制明细与图片。
勾选、批注与编辑草稿保存在当前浏览器；“保存材料”把内容和标记一起保存为 HTML。
用户确认提交后，助手读取页面记录并应用，用户无需复制 JSON 或重复批准：

```sh
node skills/ppt/scripts/workbench.mjs capture-material WORKSPACE RUN_ID OBSERVED_STATE_OR_HTML
node skills/ppt/scripts/workbench.mjs apply-material WORKSPACE RUN_ID OBSERVED_STATE_OR_HTML
```

只勾选不会写批准；提交绑定任务和内容版本，旧内容的决定拒绝应用，重复提交不会重复执行。
浏览器缓存不是磁盘原文件，换浏览器或转移材料前应“保存材料”或让助手收集标记。
宿主限制本地 HTML 时可使用本机入口，并复用仍可用的地址，不按阶段反复启停：

```sh
node skills/ppt/scripts/workbench.mjs serve WORKSPACE RUN_ID
```

服务默认八小时，已打开页面包含完整材料，可在服务结束后保存材料；鉴权令牌不进入保存文件。
详细说明见 [画布合同](skills/ppt/references/workbench.md)。

## 单一新流程

当前入口不执行旧 SVG/Bento 工作流，不从旧 outline 推导页面、不自动补齐缺失的
逐页设计、不转换历史 Run 或继承旧批准。既有记录保留，新的制作任务使用当前合同。

每页的 `visual_plan` 明确文案、区域与 `structured_objects`；共享 `structured_scene`
提供统一几何、字号、标签、指标值、表格单元格与连线。图像模型只负责无文字视觉层。
未实现的定量图表、公式和指定素材组合仍被校验器明确阻断，不能静默压成图片。

## 本地验证与打包

需要 Node.js、Python/Pillow、Sharp、Playwright/Chrome、LibreOffice、Poppler 和中文字体。
可通过 `PPT_AGENT_NODE_MODULES`、`PPT_AGENT_PYTHON`、`PPT_AGENT_TEST_FONT` 指定运行时。
默认探测本机 Codex 配套运行时，不自动下载依赖。

```sh
node scripts/verify-plugin.mjs /absolute/path/to/new-verification-directory
node scripts/package-plugin.mjs /absolute/path/to/new-package-directory
```

验证包含 Node 回归、真实 Office 单页／整套渲染、浏览器与静态入口检查，跳过项不算通过。
打包只包含插件代码、技能、运行资源及必要文档，附文件哈希，不包含用户 Run、凭据、测试输出或缓存。

本地验证、插件安装、真实模型效果、用户作品验收和正式发布分别记录。
[开发进度](docs/development-progress.md) 和 [本轮工程验证](docs/verification/workbench-interaction-20261029.md) 保存证据。

## 交付与授权

交付必须通过 [Flow 08 合同](skills/ppt/references/delivery.md) 的包内入口。
PPTX 必须与批准的可编辑整套文件逐字节一致。PDF 与 4K 图片按请求提供。
本地开发及打包不触发 commit、push、远端发布、生产部署或归档。
