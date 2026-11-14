# 讲解型 PPT 字体规范

无特殊声明时，中文使用 **微软雅黑（Microsoft YaHei）**，英文/Latin 使用
**黑体（SimHei）**。这里保留用户指定的“黑体”，不自行解释为 Arial、Inter 或泛指
sans-serif。正文优先可读性；短标题可有少量艺术字，但必须说明服务于什么设计目的。

新 Run 的 request.json 将此记录为 `presentation_defaults.typography`，与
`explicit_constraints` 的用户原始要求分开；不得把程序默认值冒充用户发言或批准。
风格候选的 system 和后续布局 system 共用此规范。确有明确特殊要求时，保存：

```json
{
  "font_family": "实际参考稿字体族",
  "typography": {
    "chinese_family": "明确指定的中文字体族",
    "latin_family": "明确指定的英文字体族",
    "reason": "用户特殊要求或已核对的替代依据",
    "artistic_title_reason": "选填，仅短标题艺术化的设计目的"
  }
}
```

`font_family` 是参考渲染的实际字体，不会自动覆盖最终中文/英文规范。页面规格和
整页 prompt 消费同一 system；风格、低画质和最高画质请求均带中英文字体规则。
模型位图只能要求视觉近似，不能证明模型实际使用某个字库。仍逐项核对文字与数字。

## 字库检查与参考稿

运行 `node <shared>/scripts/presentation-typography.mjs [额外字库绝对路径...]`，检查
系统、用户标准字体目录及显式路径，输出每种指定字体是否可用和检查范围。缺失时
使用已有合法授权字库配置，或明确记录可接受的替代字体及原因；不会下载、分发或嵌入
商业字库。该检查读取实际字体元数据，文件名不构成字体族证据。

参考稿继续用显式 FONT_FILE 与 system.font_family，二者不符直接拒绝；recipe 保存
`reference_font.actual_families`、指定规范及替代警告，并在工作台准备稿明细中展示。
只提供 Arial Unicode 文件时会明确标注参考稿替代，不宣称已使用微软雅黑或黑体。
参考稿是内容/布局测量稿，其字体不构成实际可编辑对象的最终字体。

## 可编辑对象

新 render_contract 固定 `typography`。对象重建 `font_decision` 的主项为中文：
`{family,path,hash}`；`latin:{family,path,hash}` 明确指定英文。逐对象覆盖同样有效。
每个文件均重验 SHA-256 和实际字体族，不允许将 Arial 文件标为 Microsoft YaHei。
未提供 latin 时沿用主项，但与规范不同时必须提供非空 `substitution_reason`，同时
在 `observations.font_substitutions` 记录视觉与替代影响，交由用户核对。

正文、图表、表格、公式与主题分别写入 OOXML 的 `a:ea` 与 `a:latin`；主题使用实际
对象方案的字体，不再固定为 PingFang。Office 渲染仍需核对实际字体/换行，自动结构
检查不代表 Microsoft PowerPoint 实机字体或模型字形验收。

## 既有记录

不改已有 Run。新 prompt、reference renderer 或字体配置改变了相关哈希，旧执行授权
不能用于变更后的请求；保留旧请求、失败和批准记录，按现有受控修订/重新计划路径处理。
未知 Provider 结果仍禁止重发，精确素材授权附录与旧成功只读保留规则不变。
