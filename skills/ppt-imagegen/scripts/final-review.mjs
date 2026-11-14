import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assert, hash, readJson, optionalJson, writeJson, writeText, withWriter, runDirectory, failureCode } from '../../_shared/scripts/run-files.mjs';
import { bytesHash } from './images-provider.mjs';
import { finalDirectory, finalImageLockFile, inspectFinalRenderInWriter } from './final-render.mjs';
import { finalContextInWriter } from './final-context.mjs';
import { readFinalCompositionInWriter } from './final-compose.mjs';
import { validateFinalImageLockInWriter } from './final-approval.mjs';
import { withLayoutReadPass } from './layout-read-pass.mjs';

const ownFile = fileURLToPath(import.meta.url);
const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const relative = file => path.posix.relative(finalDirectory, file);
export async function buildFinalReview(workspace, runId, plan, options = {}) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, () => withLayoutReadPass(async () => {
    const ctx = await finalContextInWriter(workspace, runId, plan, options), pages = [];
    for (const page of plan.pages) {
      const selected = await optionalJson(root, finalDirectory + '/composition-selections/' + page.page_id + '.json');
      if (selected) {
        const { manifest, visual } = await readFinalCompositionInWriter(ctx, page.page_id, options);
        pages.push({ page_id: page.page_id, status: 'composed', composition_hash: manifest.composition_hash,
          job_hash: visual.job_hash, native_image: 'jobs/' + visual.job_hash + '/native-image.png',
          standard_image: relative(manifest.files.composite), native_dimensions: visual.receipt.decoded_dimensions,
          standard_dimensions: manifest.canvas, visual_upscaled_4k: manifest.visual_upscaled_4k,
          content_policy: manifest.basis.policy, content_manifest: manifest.content_manifest, content_manifest_hash: manifest.content_manifest_hash, normalization: manifest.normalization, issues: ['等待完整页面与跨页评审', ...visual.receipt.issues] });
      } else {
        const pointer = await optionalJson(root, finalDirectory + '/page-locks/' + page.page_id + '.json');
        if (!pointer) { pages.push({ page_id: page.page_id, status: 'missing', issues: ['尚未生成整页模型图'] }); continue; }
        assert(pointer.plan_hash === hash(plan), 'stale-final-page-pointer');
        const visual = await inspectFinalRenderInWriter(ctx, pointer.job_hash, options);
        assert(visual.job.page_id === page.page_id, 'final-page-pointer-mismatch');
        pages.push({ page_id: page.page_id, status: 'model-page-unregistered', job_hash: visual.job_hash,
          native_image: 'jobs/' + visual.job_hash + '/native-image.png',
          issues: ['整页模型图尚未登记为可审版本，文字/数值/来源显示策略仍需核对', ...visual.receipt.issues] });
      }
    }
    const lock = await optionalJson(root, finalImageLockFile);
    const verified = lock ? await validateFinalImageLockInWriter(ctx, options) : null;
    const snapshot = { schema_version: 2, run_id: runId, plan_hash: hash(plan), pages,
      generated_count: pages.filter(p => p.status !== 'missing').length,
      composed_count: pages.filter(p => p.status === 'composed').length, page_count: pages.length,
      final_image_locked: Boolean(verified), ready_for_final_lock: Boolean(verified),
      lock_hash: verified?.final_image_lock_hash ?? null };
    const html = '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>最终页面评审</title>' +
      '<style>body{margin:0;padding:4vw;background:#f6f1e8;color:#24323c;font:17px/1.6 Georgia,"Songti SC",serif}main{max-width:1280px;margin:auto}.grid{display:grid;gap:24px}article{padding:24px;background:#fffaf2;border-top:3px solid #c35c43}.pair{display:grid;grid-template-columns:1fr 1fr;gap:16px}figure{margin:0}img{width:100%;height:auto}pre{white-space:pre-wrap;overflow-wrap:anywhere}a{color:#873b2b}@media(max-width:700px){.pair{grid-template-columns:1fr}}</style><main>' +
      '<h1>最终页面评审</h1><p>模型整页 ' + snapshot.generated_count + ' / ' + pages.length +
      '；完整页面 ' + snapshot.composed_count + ' / ' + pages.length + '。' +
      (verified ? '最终锁已通过当前文件重验。' : '尚未批准。此页只展示结果，不自动写入审批。') +
      '</p><p>左侧为 Provider 原生含文字整页，右侧为标准 4K 派生图。只规范化尺寸，不覆盖本地字形；请与批准内容核对错字、漏字、数值和引用。放大图不等于原生 4K。</p><div class="grid">' +
      pages.map(p => '<article><h2>' + esc(p.page_id) + '</h2><div class="pair">' +
        (p.native_image ? '<figure><figcaption>原生含文字整页</figcaption><a href="' + esc(p.native_image) + '"><img alt="原生含文字整页" src="' + esc(p.native_image) + '"></a></figure>' : '') +
        (p.standard_image ? '<figure><figcaption>完整 3840 × 2160 页面</figcaption><a href="' + esc(p.standard_image) + '"><img alt="完整页面" src="' + esc(p.standard_image) + '"></a></figure>' : '') +
        '</div><p>' + esc(verified ? '已选中并通过最终批准' : p.issues.join('；')) + '</p><details><summary>尺寸与来源</summary><pre>' + esc(JSON.stringify(p, null, 2)) + '</pre></details></article>').join('') +
      '</div></main></html>';
    await writeText(root, finalDirectory + '/final-image-review.html', html);
    await writeJson(root, finalDirectory + '/final-image-review.json', { ...snapshot, html_hash: bytesHash(Buffer.from(html)) });
    return { ...snapshot, review: path.join(root, finalDirectory, 'final-image-review.html') };
  }));
}
if (process.argv[1] && path.resolve(process.argv[1]) === ownFile) {
  const [workspace, runId, planFile, fontFile] = process.argv.slice(2);
  Promise.resolve().then(async () => {
    assert(workspace && runId && planFile && fontFile, 'invalid-final-review-command');
    return buildFinalReview(workspace, runId, await readJson(path.dirname(path.resolve(planFile)), path.basename(planFile)),
      { font_file: path.resolve(fontFile), node_modules: process.env.PPT_AGENT_NODE_MODULES });
  }).then(v => process.stdout.write(JSON.stringify(v) + '\n')).catch(e => {
    process.stderr.write(JSON.stringify({ error: failureCode(e) }) + '\n'); process.exitCode = 1;
  });
}
