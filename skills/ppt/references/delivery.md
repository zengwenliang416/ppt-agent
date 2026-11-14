# 正式交付合同

本路径只处理已通过 Flow 07 整套用户批准的 Run，不重建 PPTX、不生图、
不上传、不安装或发布插件。每次操作均重验完整上游与真实 Office 产物。
需要原有显式字体、Python/Node 依赖和 LibreOffice/Poppler 运行环境。

## 命令

从当前插件定位 `_shared/scripts/deliver-deck.mjs`，不能依赖调用者 cwd。

```sh
node <plugin>/skills/_shared/scripts/deliver-deck.mjs \
  --run-dir <workspace>/openspec/changes/<run-id> \
  --profile standard-professional --font-file <font-file> \
  --action build --request <delivery-request-input.json>
```

请求 JSON 示例仅说明结构，不能冒充用户已经要求的格式或授权：

```json
{
  "title": "项目汇报",
  "request_ref": "对应用户原始交付请求的引用",
  "pptx_name": "项目汇报.pptx",
  "pdf": false,
  "images_4k": false
}
```

默认 PPTX 文件名为 `deck.editable.pptx`；可指定名称，确定性安全化，不改变内容。
PDF、4K 默认不包含。完整工程档案尚不支持，`source_archive: true` 明确阻断，
必须另行确定 allowlist 和隐私审批。禁止私有绝对路径和凭据形内容。

同一入口改 `--action review|validate|recover` 时不传 request/decision；
`--action approve --decision <json>` 记录最终接受。所有动作都需要 run-dir/font-file。
`PPT_AGENT_PYTHON` 与 `PPT_AGENT_NODE_MODULES` 指向当前受信运行环境。
旧 `--format`、SVG review 和 outline 回退均不接受。

## 产物与批准

- `output/` 包含原样复制的批准 PPTX、`index.html`、本地 CSS/JS、真实可编辑稿
  `previews/*.png`、`speaker-notes.md`、`validation.json/html` 和 `delivery-manifest.json`。
- 请求 PDF 时复制 Flow 07 从准确 PPTX 导出的已验证 PDF，记录转换器/版本/哈希。
  请求 4K 时复制 Flow 07 从同一批准 PPTX 导出的 PDF 直接渲染的 3840×2160 PNG，
  不使用 Flow 06 原图或放大 1920 预览。清单绑定准确 PPTX、PDF、PNG 哈希及页号，
  标为 `PPTX_RENDERED_4K`；照片及视觉层分别保留源尺寸、嵌入尺寸、显示尺寸和放大血缘。
  4K 指导出像素，不代表每张嵌入照片原生 4K；原尺寸未证实时明确标为未知。
- `delivery/requests/` 为不可变请求记录，`delivery/delivery-request.json` 为当前请求。
  `delivery/publication.json`、`delivery/attempts/` 保存发布事务；`delivery/failures/`
  仅保存安全错误码，不保存凭据或内部异常堆栈。
- build/review 返回 `delivery_technically_ready`。展示文件、大小、格式、预览、
  校验说明及限制，取得用户明确接受后才执行 approve。不得因用户说“继续开发”批准。

接受决定沿用 `validDecision` 的 `approved_by: "user"`、`decision: "approve"`、
`scope: "delivery"`、`user_message_ref`、`approved_at`，另需
`accept_delivery: true` 和当前 `package_hash`。由主技能忠实记录用户原话，不能代填批准。
审批保存在 `delivery/approvals/` 和 `delivery/delivery-lock.json`，绑定包及请求哈希。
validate 必须同时证明包、文件、上游和批准历史有效；只存在锁文件不算完成。

## 替换与恢复

相同请求和输入复用；不同包必须带 `replace_package_hash` 精确指向未接受旧包，
由用户确认替换。已接受包需要受控重开，此版本尚未实现，不删除锁绕过。
未声明文件、空目录、symlink 或损坏包均阻断，不清空用户 output。

暂存全部验证后，先保留旧包于 `.output-rollback-<attempt-id>`，再重命名新包为
output。journal 支持两次 rename 前、中、后的显式恢复；断电/进程中断可能暂时
没有 output，但旧包仍保留。这不是 OS 原子交换，也不自动回滚外部改动。
pending 时只运行 recover：重验当前上游、请求、暂存和备份，再完成已授权发布。
当前恢复为整包恢复/重验，不宣称已经实现格式级增量重建或任意上游修订。

LibreOffice 验证不代表 PowerPoint 实机验收。交互逻辑的 DOM stub 测试也不代表
浏览器视觉验收。标准交付不包含 prompts、内部日志、研究源文件或工程档案。
