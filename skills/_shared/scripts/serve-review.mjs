import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assert, failureCode, writeText, runDirectory } from './run-files.mjs';
import { renderNarrative } from '../../ppt-content/scripts/narrative-view.mjs';
import { approveNarrative, approvePageSpecs, applyPageOperation, applyNarrativeOperation, narrativeOperationTypes, narrativeContext } from '../../ppt-content/scripts/narrative.mjs';

export async function startReview({ workspace, runId, timeoutMs = 30 * 60 * 1000 }) {
  assert(Number.isInteger(timeoutMs) && timeoutMs > 0 && timeoutMs <= 3600000, 'invalid-review-timeout');
  await narrativeContext(workspace, runId);
  const token = crypto.randomBytes(32).toString('hex');
  const session = crypto.randomUUID();
  let origin, timer, accepting = true;
  const server = http.createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
    const reply = (status, value, type = 'application/json') => { res.writeHead(status, { 'Content-Type': type + '; charset=utf-8' }); res.end(type === 'application/json' ? JSON.stringify(value) : value); };
    try {
      assert(accepting && req.headers.host === new URL(origin).host, 'invalid-review-host');
      if (req.headers.origin) assert(req.headers.origin === origin, 'cross-origin-review-forbidden');
      assert(!req.headers['sec-fetch-site'] || ['same-origin', 'none'].includes(req.headers['sec-fetch-site']), 'cross-site-review-forbidden');
      if (req.url === '/' && req.method === 'GET') {
        reply(200, '<!doctype html><meta charset="utf-8"><title>连接本地评审</title><p id="state">连接本地评审…</p><script>window.__pptReviewToken=location.hash.slice(1);fetch("/view",{headers:{"Authorization":"Bearer "+window.__pptReviewToken}}).then(async r=>{if(!r.ok)throw Error("评审会话无效");return r.text()}).then(html=>{document.open();document.write(html);document.close()}).catch(e=>document.getElementById("state").textContent=e.message)</script>', 'text/html');
        return;
      }
      assert(req.headers.authorization === 'Bearer ' + token, 'review-token-required');
      if (req.url === '/view' && req.method === 'GET') return reply(200, await renderNarrative(workspace, runId, { live: true }), 'text/html');
      assert(req.url === '/operation' && req.method === 'POST' && req.headers['content-type'] === 'application/json', 'unsupported-review-operation');
      assert(req.headers.origin === origin, 'review-origin-required');
      let body = '';
      for await (const chunk of req) { body += chunk.toString('utf8'); assert(Buffer.byteLength(body) <= 65536, 'review-body-too-large'); }
      const operation = JSON.parse(body);
      let result;
      if (operation.type === 'approve-narrative' || operation.type === 'approve-pages') {
        const pages = operation.type === 'approve-pages';
        const decision = { scope: pages ? 'page-specs' : 'narrative', decision: 'approve', approved_by: 'user',
          user_message_ref: 'local-review:' + session, approved_at: new Date().toISOString(),
          ...(pages ? { page_specs_hash: operation.before_hash } : { plan_hash: operation.before_hash }) };
        result = pages ? await approvePageSpecs(workspace, runId, decision) : await approveNarrative(workspace, runId, decision);
        const root = await runDirectory(workspace, runId);
        await writeText(root, 'narrative/narrative-review-snapshot.html', await renderNarrative(workspace, runId));
        accepting = false;
        reply(200, result);
        server.close();
        clearTimeout(timer);
      } else {
        result = narrativeOperationTypes.includes(operation.type)
          ? await applyNarrativeOperation(workspace, runId, operation)
          : await applyPageOperation(workspace, runId, operation);
        reply(200, result);
      }
    } catch (error) {
      const code = failureCode(error);
      reply(/token|origin|host|cross-site/.test(code) ? 403 : 400, { error: code });
    }
  });
  server.headersTimeout = 10000;
  server.requestTimeout = 15000;
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  origin = 'http://127.0.0.1:' + server.address().port;
  const close = async () => {
    accepting = false; clearTimeout(timer);
    await new Promise(resolve => { server.close(resolve); server.closeIdleConnections(); });
  };
  timer = setTimeout(() => { accepting = false; server.close(); server.closeAllConnections(); }, timeoutMs);
  timer.unref();
  return { url: origin + '/#' + token, origin, close };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startReview({ workspace: process.argv[2], runId: process.argv[3] }).then(({ url, close }) => {
    process.stdout.write(JSON.stringify({ url, token_persisted: false }) + '\n');
    process.once('SIGINT', () => { close().then(() => process.exit(0)); });
    process.once('SIGTERM', () => { close().then(() => process.exit(0)); });
  }).catch(e => { process.stderr.write(JSON.stringify({ error: failureCode(e) }) + '\n'); process.exitCode = 1; });
}
