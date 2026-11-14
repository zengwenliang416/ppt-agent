# PPT Agent

面向 Codex 和兼容插件宿主的 PPT 制作插件。当前开发版本为 **2.0.0-rc.6**。

以一个任务画布连接需求、证据、风格、页面设计、图像、可编辑 PowerPoint 和交付。
Run 中的结构化内容是权威来源。固定字体参考稿说明页面内容与布局，模型生成含文字的整页视觉，再按批准页面重建可编辑 PowerPoint。

## 制作流程

| 阶段 | 内容与产物 |
| --- | --- |
| 01 请求 | 明确目标、受众、材料、页数与使用场景，创建唯一 Run |
| 02 研究 | 核验来源并分别确认研究结果和制作需求 |
| 风格 | 未指定风格时比较低成本候选，明确选择后锁定 |
| 03 素材 | 冻结经过权限和来源检查的内容模块、数据与素材 |
| 04 页面设计 | 确认叙事、逐页文案、区域、流程节点、连线、指标与表格 |
| 05 布局 | 固定字体内容/布局参考送入模型，生成含文字的三页低画质校准稿，确认后展开整套 |
| 06 最终图 | 模型生成含文字的最高画质整页；核对文案、数字、引用与原生/放大尺寸血缘 |
| 07 可编辑稿 | 原生折线／柱状图、表格、文字、简单公式、形状、连接线与独立图片，经过真实 Office 渲染检查 |
| 08 交付 | 原样复制批准的 PPTX，提供离线预览、备注、验证与文件清单 |

用户的阶段决定保存在 Run 中。工程测试、文件存在和“继续开发”不能代替作品验收。

## 画布入口

从安装包内的 [主技能](skills/ppt/SKILL.md) 开始。日常查看、审批和继续使用可复用的本机工作台：

```sh
node skills/ppt/scripts/workbench.mjs open WORKSPACE RUN_ID
node skills/ppt/scripts/workbench.mjs inspect WORKSPACE RUN_ID
```

草稿自动保存到 Run；明确提交经过原阶段校验和持久回执，未知结果不自动重发。
服务只监听 127.0.0.1，默认八小时，活动会话复用同一地址，令牌不写入磁盘。
用户无需反复下载、交回完整 HTML。`build` / `export` 更新唯一 `workbench/index.html`，
“备份材料”保留为可选的离线备份和迁移能力；跨路径相同图像按内容哈希只嵌入一次。
旧离线记录仍可通过 `capture-material` / `apply-material` 导入，草稿不会被当作批准。
连接或并发冲突会明确提示，宿主原生桥错误不通过未经支持的浏览器接口绕过。
详细说明见 [画布合同](skills/ppt/references/workbench.md)。

## 单一新流程

当前入口不执行旧 SVG/Bento 工作流，不从旧 outline 推导页面、不自动补齐缺失的
逐页设计、不转换历史 Run 或继承旧批准。既有记录保留，新的制作任务使用当前合同。

每页的 `visual_plan` 明确文案、区域与 `structured_objects`；共享 `structured_scene`
提供参考几何、字号、标签、指标值、表格单元格与连线。当前页面生成契约为
`full-page-text-v1`：低画质和最高画质均通过 `/images/edits` 实发参考 PNG 与完整提示词，
由模型生成包含文字的整页。固定字体排版只作为内容/布局参考，本地不会把字形或结构对象
覆盖到模型页上。每次授权绑定完整文案、目标地址、参考附件哈希、参数和费用。
模型输出须逐项核对，错字、漏字、错误数字或引用进入新版本修复，不能反写已批准资料。
旧视觉层请求和批准保留为历史，不自动迁移或当作新模式验收。
图表和数据表必须显式绑定数据列、行与单位；照片绑定已冻结且允许嵌入的本地素材。
仅列出 dataset_ids 或 asset_ids 不足以确定图表或图片布局，缺失绑定会明确阻断。
嵌入参考图的照片或 Logo 也属于发送给 Provider 的内容，须具有 `provider_reference` 权限。
简单公式以可编辑文字对象保存，不宣称 OMML。来源条带使用编号，完整题名、URL 和
证据映射保留在配方、同一工作台与 PPT 备注中；不缩小已批准的来源字号。

布局准备稿也显示在同一工作台中，带占位状态、真实问题和不可批准原因。
checkpoint 可传入显式字体，重验当前工件与运行时；工件有效不等于布局可批准。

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
逐页 3840×2160 PNG 来自准确 PPTX 经 LibreOffice 导出的 PDF，记录输入与输出哈希；
源照片分辨率和放大血缘单独保留，输出尺寸不代表照片原生 4K。
本地开发及打包不触发 commit、push、远端发布、生产部署或归档。
