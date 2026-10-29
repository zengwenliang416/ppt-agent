import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runDirectory, readJson, readText, writeText, writeJson, withWriter } from '../../_shared/scripts/run-files.mjs';
import { reviewInput } from './research.mjs';

const escape = value => String(value).replace(/[&<>"']/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[x]));
const display = value => Array.isArray(value) ? value.join('；') : String(value);
export async function buildReview(workspace, runId, brief) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    const fingerprint = await reviewInput(workspace, runId, brief);
    const sources = (await readText(root, 'research/sources.jsonl')).trim().split('\n').filter(Boolean).map(JSON.parse);
    const claims = (await readText(root, 'research/claims.jsonl')).trim().split('\n').filter(Boolean).map(JSON.parse);
    const gaps = await readJson(root, 'research-gaps.json');
    const coverage = await readJson(root, 'research-coverage.json');
    const rows = Object.entries(brief.fields).map(([key, f]) => '<tr><th>' + escape(key) + '</th><td>' + escape(display(f.value)) + '</td><td>' + escape(f.origin) + '</td></tr>').join('');
    const html = '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; style-src &#39;unsafe-inline&#39;; base-uri &#39;none&#39;; form-action &#39;none&#39;">' +
      '<title>研究与需求评审</title><style>body{margin:0;background:#f6f1e8;color:#213040;font:17px/1.65 Georgia,serif}main{max-width:1040px;margin:auto;padding:40px 22px}h1{font-size:clamp(30px,5vw,54px)}h2{border-top:2px solid #d96645;padding-top:18px}.notice{padding:18px;background:#213040;color:#fff}table{width:100%;border-collapse:collapse}td,th{text-align:left;border-bottom:1px solid #cec7ba;padding:12px;overflow-wrap:anywhere}code,pre{white-space:pre-wrap;overflow-wrap:anywhere}article{padding:16px 0;border-bottom:1px solid #cec7ba}@media(max-width:600px){td,th{display:block;padding:6px}main{padding:20px 14px}}</style><main>' +
      '<p>PPT AGENT / RESEARCH REVIEW</p><h1>确认事实，再确定表达</h1><p class="notice">本页是评审快照。浏览或点击页面不构成批准；请在任务中分别确认研究和需求。</p>' +
      '<h2>演示需求与字段来源</h2><table>' + rows + '</table><h2>结论与依据</h2>' +
      claims.map(c => '<article><strong>' + escape(c.claim_id) + ' · ' + escape(c.status) + '</strong><p>' + escape(c.statement) + '</p><p>支持：' + escape(c.supporting.join(', ')) + '；反证：' + escape(c.contradicting.join(', ')) + '</p><p>' + escape(c.evidence_ref) + '</p><p>限制：' + escape(c.limitations.join('；')) + '</p></article>').join('') +
      '<h2>来源</h2>' + sources.map(s => '<article><strong>' + escape(s.publisher) + ' · ' + escape(s.tier) + '</strong><p>' + escape(s.location) + '</p><p>' + escape(s.evidence_ref) + '</p><p>检索：' + escape(s.retrieved_at) + '；发表：' + escape(s.published_at ?? s.effective_at) + '</p></article>').join('') +
      '<h2>需要接受的限制</h2>' + (gaps.length ? gaps.map(g => '<article><strong>' + escape(g.gap_id) + '</strong><p>' + escape(g.description) + '</p><p>建议表述：' + escape(g.safer_wording) + '</p></article>').join('') : '<p>当前未登记证据缺口。</p>') +
      '<h2>研究覆盖与消耗</h2><pre>' + escape(JSON.stringify(coverage, null, 2)) + '</pre><h2>本次评审指纹</h2><pre>' + escape(JSON.stringify(fingerprint, null, 2)) + '</pre></main></html>';
    await writeText(root, 'research-review.html', html);
    await writeText(root, 'research-report.md', '# Research Review\n\n' + claims.map(c => '- ' + c.claim_id + ': ' + c.statement + ' (' + c.status + ')').join('\n') + '\n\n## Evidence Limitations\n\n' + gaps.map(g => '- ' + g.description + ': ' + g.safer_wording).join('\n') + '\n');
    await writeJson(root, 'research-review-input.json', { brief, ...fingerprint });
    return { html: path.join(root, 'research-review.html'), ...fingerprint };
  });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , workspace, runId, input] = process.argv;
  readJson(path.dirname(path.resolve(input)), path.basename(input)).then(x => buildReview(workspace, runId, x.brief))
    .then(x => process.stdout.write(JSON.stringify(x) + '\n')).catch(e => { process.stderr.write(JSON.stringify({ error: e.code ?? (e instanceof SyntaxError ? 'invalid-json' : e.message) }) + '\n'); process.exitCode = 1; });
}
