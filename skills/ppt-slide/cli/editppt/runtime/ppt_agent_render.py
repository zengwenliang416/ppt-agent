"""Versioned real-PPTX render evidence and read-only comparison pages."""
from html import escape
from pathlib import Path
import re
import shutil
import tempfile

from deck_run_state import read_json, write_json, sha256_file, run_writer
from office_render import renderer_config, fingerprint, export_page, raster_pdf, analyze_pdf
from ppt_agent_reconstruct import context, inspect_candidate, local_path, require
from ppt_agent_object_plan import PIPELINE, load_plan


HERE = Path(__file__).resolve().parent


def basis_for(run, page_id):
    folder, request, digest = context(run, page_id)
    structural = inspect_candidate(run, page_id)
    object_plan = load_plan(folder, request, digest) if request.get("pipeline_contract") == PIPELINE else None
    fonts = [object_plan["font_decision"]] if object_plan else [request["font_decision"]]
    if object_plan:
        contract = object_plan["render_contract"]
        for item in [*contract["text_layers"], *contract["structured_scene"].get("texts", []),
                     *contract["structured_scene"].get("charts", []), *contract["structured_scene"].get("tables", []),
                     *contract["structured_scene"].get("formulas", [])]:
            if item.get("font_decision"):
                fonts.append(item["font_decision"])
    fonts += [font["latin"] for font in list(fonts) if font.get("latin")]
    basis = {"schema_version": 1, "page_id": request["page_id"], "page_request_sha256": digest,
             "manifest_sha256": structural["manifest_sha256"], "pptx_sha256": structural["pptx_sha256"],
             "source_sha256": request["source_image_hash"], "font_sha256": fonts[0]["hash"],
             "fonts": fonts, "object_plan_sha256": fingerprint(object_plan) if object_plan else None,
             "upstream_lock_hashes": request["upstream_lock_hashes"], "renderer": renderer_config(),
             "synthetic": request.get("selected_version", {}).get("fixture") is True or
                          read_json(Path(run) / "source-provenance.json").get("fixture") is True,
             "code": {name: sha256_file(HERE / name) for name in
                      ("ppt_agent_render.py", "ppt_agent_reconstruct.py", "build_pptx_from_manifest.py",
                       "native_data_objects.py", "ppt_agent_prepare.py", "ppt_agent_object_plan.py",
                       "ppt_agent_visual_review.py", "validate_pptx.py")}}
    return folder, basis, structural


def review_html(receipt):
    basis, audit = receipt["basis"], receipt["audit"]
    issues = "".join("<li>" + escape(issue) + "</li>" for issue in audit["issues"])
    status = "存在阻断问题" if audit["issues"] else "待人工视觉检查与明确批准"
    if basis["synthetic"]:
        status = "合成测试，不能批准：左图可能仅为占位输入，不是实际交付参考稿"
    source_label = "合成测试输入参考图" if basis["synthetic"] else "批准的完整页面参考图"
    return """<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>可编辑页面渲染对照</title><style>
:root{color-scheme:light;--paper:#f7f3eb;--ink:#20303a;--accent:#a34227}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:17px/1.65 'PingFang SC','Noto Sans CJK SC',sans-serif}
main{max-width:1500px;margin:auto;padding:40px 24px}header{border-top:5px solid var(--accent)}
h1{font:38px/1.2 'Songti SC',Georgia,serif;margin:25px 0 14px}.label{color:var(--accent);font-weight:600}
.compare{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin:28px 0}figure{margin:0}img{display:block;width:100%;height:auto;border:1px solid #c7bbaa}
figcaption{padding:12px 0;font-weight:600}.meta{overflow-wrap:anywhere;font:13px/1.7 ui-monospace,monospace}
section{border-top:1px solid #c7bbaa;padding-top:16px;margin-top:24px}a{color:var(--accent)}
@media(max-width:800px){.compare{grid-template-columns:1fr}main{padding:22px 16px}h1{font-size:29px}}
</style></head><body><main><header><p class="label">FLOW 07 / 可编辑候选稿</p><h1>原图与真实文档渲染对照</h1>
<p>页面 <b>""" + escape(basis["page_id"]) + "</b> · " + status + """</p>
<p>右图由 LibreOffice Impress 读取当前 PPTX、导出 PDF，再经 Poppler 渲染。不是 Pillow 模拟图，也不代表 Microsoft PowerPoint 实机验收。</p>
<p>此页面只读，不会自动批准。结构校验、PDF 文字检查和字体检查不能代替视觉判断。</p></header>
<div class="compare"><figure><a href="source.png"><img src="source.png" alt="页面参考图"></a><figcaption>""" + source_label + """ · 3840 × 2160</figcaption></figure>
<figure><a href="render.png"><img src="render.png" alt="LibreOffice 对当前 PPTX 的真实渲染"></a><figcaption>可编辑 PPTX 实际渲染 · 1920 × 1080</figcaption></figure></div>
<p><a href="page.pdf">查看实际导出 PDF</a> · 点击图片可查看原始尺寸。</p><section><h2>检查范围</h2>
<p>逐项查看布局与对齐、字体层级与换行、颜色与对比、图片裁切、文案与引用，以及遗漏、重复或栅格化内容。复杂视觉层仍是独立位图，其余已支持内容为原生对象。</p>
<ul>""" + (issues or "<li>自动检查未发现阻断项；仍需人工视觉检查。</li>") + "</ul><p>PDF 字体：" + escape(", ".join(audit["fonts"])) + """</p></section>
<section class="meta"><p>渲染版本：""" + receipt["render_id"] + "</p><p>PPTX SHA-256：" + basis["pptx_sha256"] + "</p><p>引擎：" + escape(basis["renderer"]["tools"]["soffice"]["version"]) + "</p></section></main></body></html>"


def inspect_render(run, page_id):
    folder, current, structural = basis_for(run, page_id)
    selected = read_json(local_path(folder, "render-selection.json"))
    render_id = selected.get("render_id", "")
    require(isinstance(render_id, str) and re.fullmatch(r"[a-f0-9]{64}", render_id), "invalid-editable-render-selection")
    output = local_path(folder, "renders/" + render_id)
    receipt = read_json(local_path(output, "receipt.json"))
    require(receipt.get("basis") == current and receipt.get("render_id") == fingerprint(current) == render_id and
            fingerprint(receipt) == selected.get("receipt_sha256"), "stale-editable-render")
    require(set(receipt.get("files", {})) == {"source.png", "page.pdf", "render.png", "review.html"},
            "invalid-editable-render-files")
    for name, digest in receipt["files"].items():
        require(sha256_file(local_path(output, name)) == digest, "editable-render-artifact-changed:" + name)
    require(receipt["files"]["source.png"] == current["source_sha256"], "editable-render-source-changed")
    with tempfile.TemporaryDirectory(prefix="ppt-agent-render-check-") as temporary:
        manifest = read_json(folder / "manifest.json")
        audit = analyze_pdf(output / "page.pdf", manifest, current["renderer"], temporary)
        image = raster_pdf(output / "page.pdf", current["renderer"], temporary)
        require(audit == receipt["audit"] and sha256_file(image) == receipt["files"]["render.png"],
                "editable-render-evidence-mismatch")
    require((output / "review.html").read_text(encoding="utf-8") == review_html(receipt), "editable-review-html-changed")
    return folder, output, receipt, structural


def render_page(run, page_id, agent_id):
    folder, _, _ = context(run, page_id, agent_id)
    with run_writer(folder):
        if local_path(folder, "render-selection.json").exists():
            _, output, receipt, _ = inspect_render(run, page_id)
            return {"status": "editable_page_rendered", "render_id": receipt["render_id"],
                    "review": str(output / "review.html"), "issues": receipt["audit"]["issues"], "reused": True}
        require(not local_path(folder, "visual-approval.json").exists(), "editable-page-already-approved")
        _, basis, _ = basis_for(run, page_id)
        render_id = fingerprint(basis)
        target = local_path(folder, "renders/" + render_id)
        require(not target.exists(), "editable-render-orphan-recovery-required")
        with tempfile.TemporaryDirectory(prefix=".office-rendering-", dir=folder) as temporary:
            scratch = Path(temporary)
            staged = scratch / "evidence"
            staged.mkdir()
            pdf = export_page(folder / "page.pptx", basis["renderer"], scratch)
            audit = analyze_pdf(pdf, read_json(folder / "manifest.json"), basis["renderer"], scratch)
            image = raster_pdf(pdf, basis["renderer"], scratch)
            shutil.copyfile(folder / "source.png", staged / "source.png")
            shutil.copyfile(pdf, staged / "page.pdf")
            shutil.copyfile(image, staged / "render.png")
            receipt = {"schema_version": 1, "render_id": render_id, "basis": basis, "audit": audit,
                       "files": {name: sha256_file(staged / name) for name in ("source.png", "page.pdf", "render.png")},
                       "visual_approved": False}
            (staged / "review.html").write_text(review_html(receipt), encoding="utf-8")
            receipt["files"]["review.html"] = sha256_file(staged / "review.html")
            write_json(staged / "receipt.json", receipt)
            with run_writer(run):
                context(run, page_id, agent_id)
                require(basis_for(run, page_id)[1] == basis, "editable-input-changed-during-render")
                target.parent.mkdir(exist_ok=True)
                require(not target.exists(), "editable-render-already-exists")
                staged.rename(target)
                write_json(folder / "render-selection.json", {"render_id": render_id, "receipt_sha256": fingerprint(receipt)})
    return {"status": "editable_page_rendered", "render_id": render_id,
            "review": str(target / "review.html"), "issues": audit["issues"], "reused": False}
