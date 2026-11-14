# 整页模型图的对象重建

`source.png` 是模型生成、经过文字/数字核对并批准的整页视觉。它只参与目视对照，
不进入 PPTX 的 images。准备时的 `render_contract`、`composition_recipe` 和
`font_decision` 描述内容与布局参考稿，不能证明模型沿用了这些字形、位置或配色。

dispatch 后，由助手/页面执行者查看 source.png，以批准文案和 structured_scene 为语义基线，
准备并导入对象计划；不要求用户填写技术字段或搬运 JSON。用户仍只在持久工作台评审
原模型图与可编辑稿的对比。输入文件为本地 JSON，运行：

```text
editppt page reconstruct EDITABLE_RUN --page PAGE_ID --agent-id OWNER --plan OBJECT_PLAN_JSON
```

必要字段：

- `schema_version: 1`、`pipeline_contract: "full-page-text-v1"`。
- `page_request_sha256`：原 page_request.json 文件字节 SHA-256。
- `source_image_hash`：原 page_request 中的整页视觉哈希。
- `render_contract`：从参考合同复制后，按模型视觉核对并修改几何、字号、颜色。
  文本层 id/text 序列必须一致；structured_scene 的文字、数据、引用、对象身份/连接关系
  必须一致。表格列宽/行高、图表位置和逐对象字号可以调整。原始结构对象和证据映射保持不变。
  参考合同不含旧合成用的 `plates` / `plate_opacity`，对象计划也拒绝这两个旧字段。
- `native_plates`：必须显式给出数组，`[]` 表示核对模型画面后明确不创建原生底板。
  有底板时每项为 `{id,box,fill,opacity}`：box 使用 1280×720 设计坐标，fill 为六位十六进制
  颜色，opacity 是 0 到 1 的数值。由助手根据模型视觉独立决定，不从参考稿内容框或旧合成
  overlay 推导。缺失、非法几何/样式、与内容对象重复的 id 都阻断，不能用默认值掩盖。
- `font_decision`：重建实际使用的 `{family,path,hash}`。不是对参考字体的自动继承。
  text_layers、scene.texts/charts/tables/formulas 可各自提供 `font_decision`；所有字体文件
  都在重建及渲染前重新核对哈希。无法取得模型字形时，在观察记录明确字体替代，交人工复核。
- `observations`：`model_visual_inventory`、`geometry_and_typography`、`font_substitutions`
  三项非空文字，描述实际查看的模型图、对象覆盖/测量和字体替代。这些记录不构成批准。
- `independent_visuals`：可以为空；每个独立位图包括 `id,path,sha256,dimensions,box,role,provenance`。
  path 相对对象计划目录，禁止越界或符号链接；只接受 PNG。
  dimensions 记录原图实际宽高；box 使用 1280×720 设计坐标。
  role 为 `text-free-background` 或 `separated-illustration`。

独立位图 provenance 包含：

```json
{
  "method": "local-text-removal",
  "reference_image_hash": "原模型整页哈希",
  "source_hash": "处理输入哈希",
  "evidence_ref": "实际处理/核对证据的位置或记录 ID",
  "text_free_observation": "核对该素材不再含将重建的文字、数字及结构对象的具体观察"
}
```

method 也可为 `provider-text-removal` 或 `independent-original-asset`。Provider 去字需另走
主技能现有授权/执行机制；此 CLI 不调用网络、不产生新的生图授权。导入时拒绝原整页图
以及只改编码但像素相同的整页图；这不证明其他图片已经去字，仍须真实渲染对照和人工检查。
独立素材被保存到 `assets/reconstruction/<sha256>.png`，原准备阶段批准的照片继续独立保留。

当前计划写入 `reconstruction-plan.json`，各版本原样保留在
`reconstruction-history/<plan fingerprint>.json`。未发布任何候选文件前，可输入新计划
修正失败构建；候选已存在时拒绝覆盖。原图、批准语义和准备请求均不改写。

执行后仍需 page render / review / approve，再 record 和整套 finalize / approve。
自动结构检查只证明精确内容、对象合同、资产来源记录及 OOXML 可重建；不证明模型画面
被准确还原。人工检查必须确认无原文字残留、无重复文字、无遗漏视觉以及字体/布局一致性。

`render_contract.source_display` 与可见文字、场景严格绑定。hide 不要求末尾 citations，必须精确匹配批准可见区域顺序；不得在对象计划恢复出处。内部 `evidence_scene` 和来源备注仍保留，用于数据/素材覆盖验证。

新 render_contract.typography 必须原样保留，详见 [字体规范](../../ppt/references/typography.md)。font_decision 可含 latin 子项分别绑定英文字库；与规范不符时必须记录 substitution_reason。实际字体族与字库文件不符会拒绝；OOXML 文本、表格、图表及主题使用实际中英文字体，不嵌入商业字库。
