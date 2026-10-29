import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assert, readBytes, readJson, optionalJson, writeBytes, runDirectory, failureCode } from '../../_shared/scripts/run-files.mjs';
import { renderWorkbench } from '../../_shared/scripts/render-workbench.mjs';
import { workbenchSnapshot, digest } from './workbench-model.mjs';
import { workbenchAction } from './workbench-actions.mjs';
import { canvasReview } from './canvas-review.mjs';
import { withRuntime } from '../../_shared/scripts/runtime-context.mjs';
import { materialIdentity, materialReviews, validateMaterialState, readMaterialState, captureMaterial, applyMaterial, materialReceiptProjection, materialOperationPreflight } from './workbench-material.mjs';

async function runtimeOptions(input = {}) {
  const options={...input}, bundled=path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies');
  const available=async p=>{if(!p)return undefined;try{return await fs.realpath(p);}catch{return undefined;}};
  options.node_modules??=await available(process.env.PPT_AGENT_NODE_MODULES??path.join(bundled,'node/node_modules'));
  options.font_file??=await available(process.env.PPT_AGENT_FONT_FILE??'/System/Library/Fonts/Supplemental/Arial Unicode.ttf');
  options.python??=await available(process.env.PPT_AGENT_PYTHON??path.join(bundled,'python/bin/python3'));
  return options;
}

async function renderRun(workspace, runId, live, options = {}) {
  const s = await workbenchSnapshot(workspace, runId);
  const reviews = await materialReviews(workspace, runId, s.model, options);
  const state = await optionalJson(s.root, 'workbench/material-state.json');
  if(state)validateMaterialState(state,s.root,runId);
  const receipts = await materialReceiptProjection(s.root, state);
  const current = await workbenchSnapshot(workspace, runId);
  assert(current.snapshot_hash === s.snapshot_hash, 'workbench-changed-during-build');
  const html = await renderWorkbench(s.model, { assetRoot: s.root, live, material: { id: materialIdentity(s.root), reviews, state, receipts, canonical_path: path.join(s.root, 'workbench/index.html') } });
  return { s, html };
}

export async function buildRunWorkbench(workspace, runId, options = {}) {
  options=await runtimeOptions(options);
  const { s, html } = await withRuntime(options, () => renderRun(workspace, runId, false, options));
  await writeBytes(s.root, 'workbench/index.html', Buffer.from(html), 64 * 1024 * 1024);
  return { output: path.join(s.root, 'workbench/index.html'), snapshot_hash: s.snapshot_hash, approvals_written: 0, provider_requests: 0 };
}

export async function applyWorkbenchOperation(workspace, runId, operation, options = {}) {
  assert(operation && operation.schema_version === 1 && operation.run_id === runId &&
    typeof operation.base_snapshot_hash === 'string' && /^[a-f0-9]{64}$/.test(operation.base_snapshot_hash) &&
    typeof operation.type === 'string' && operation.input && typeof operation.submitted_at === 'string' &&
    operation.actor === 'user', 'invalid-workbench-operation');
  const preflight = await materialOperationPreflight(workspace, runId, operation, options);
  const result = await workbenchAction(workspace, runId, { type: operation.type, input: operation.input, confirmation: operation.confirmation ?? null }, options);
  return { ...result, operation_applied: true, base_snapshot_hash: operation.base_snapshot_hash,
    ...(preflight.scoped_revalidation ? { scoped_revalidation: preflight } : {}) };
}

export async function startWorkbench({ workspace, runId, timeoutMs = 8 * 60 * 60 * 1000, ...options }) {
  assert(Number.isInteger(timeoutMs) && timeoutMs > 0 && timeoutMs <= 8 * 3600000, 'invalid-workbench-timeout');
  await workbenchSnapshot(workspace, runId);
  options=await runtimeOptions(options);
  const token = crypto.randomBytes(32).toString('hex');
  const cookieName = 'ppt_workbench_' + crypto.randomBytes(8).toString('hex');
  let origin, timer, active = true;
  const reviewMedia=new Map();
  const server = http.createServer((req, res) => withRuntime(options, async () => {
    res.setHeader('Cache-Control', 'no-store'); res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self' data: blob:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
    const reply = (status, data, type = 'application/json') => { res.writeHead(status, { 'Content-Type': type + '; charset=utf-8' }); res.end(type === 'application/json' ? JSON.stringify(data) : data); };
    try {
      assert(active && req.headers.host === new URL(origin).host, 'invalid-workbench-host');
      if (req.headers.origin) assert(req.headers.origin === origin, 'cross-origin-workbench-forbidden');
      assert(!req.headers['sec-fetch-site'] || ['same-origin', 'none'].includes(req.headers['sec-fetch-site']), 'cross-site-workbench-forbidden');
      if (req.url === '/' && req.method === 'GET') return reply(200, '<!doctype html><meta charset="utf-8"><p id="state">连接任务画布…</p><script>window.__pptWorkbenchToken=location.hash.slice(1);fetch("/view",{headers:{Authorization:"Bearer "+window.__pptWorkbenchToken}}).then(async r=>{if(!r.ok)throw Error("画布会话已过期，请重新打开");return r.text()}).then(h=>{document.open();document.write(h);document.close()}).catch(e=>document.getElementById("state").textContent=e.message)</script>', 'text/html');
      const authorized = req.headers.authorization === 'Bearer ' + token;
      const cookie = (req.headers.cookie ?? '').split(';').map(s => s.trim()).includes(cookieName + '=' + token);
      assert(authorized || cookie, 'workbench-token-required');
      if (req.url === '/view' && req.method === 'GET') {
        const { html } = await renderRun(workspace, runId, true, options);
        res.setHeader('Set-Cookie', cookieName + '=' + token + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' + Math.ceil(timeoutMs / 1000));
        return reply(200, html, 'text/html');
      }
      if (req.url === '/snapshot' && req.method === 'GET') {
        const s = await workbenchSnapshot(workspace, runId);
        return reply(200, { snapshot_hash: s.snapshot_hash, feedback: s.model.runtime.feedback });
      }
      if(req.url.startsWith('/review/') && req.method==='GET') {
        const stage=decodeURIComponent(req.url.slice('/review/'.length));
        const view=await canvasReview(workspace,runId,stage,options);
        const root=await runDirectory(workspace,runId);
        for(const img of view.images) reviewMedia.set(img.file,digest(await readBytes(root,img.file,64*1024*1024)));
        const {approval,...publicView}=view;
        return reply(200,publicView);
      }
      if (req.url.startsWith('/artifact/') && req.method === 'GET') {
        const file = decodeURIComponent(req.url.slice('/artifact/'.length));
        const s = await workbenchSnapshot(workspace, runId);
        assert(Object.hasOwn(s.files, file)||reviewMedia.has(file), 'workbench-file-not-exposed');
        const data = await readBytes(s.root, file, 128 * 1024 * 1024);
        assert(digest(data) === (s.files[file]??reviewMedia.get(file)), 'workbench-file-changed');
        const ext = path.extname(file).toLowerCase();
        const mime = { '.html': 'text/html', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.pdf': 'application/pdf' }[ext] ?? 'application/octet-stream';
        if (!['.html', '.png', '.jpg', '.webp'].includes(ext)) res.setHeader('Content-Disposition', "attachment; filename*=UTF-8''" + encodeURIComponent(path.basename(file)));
        return reply(200, data, mime);
      }
      assert(req.url === '/operation' && req.method === 'POST' && req.headers['content-type'] === 'application/json', 'unsupported-workbench-operation');
      assert(req.headers.origin === origin && authorized, 'workbench-origin-and-token-required');
      let body = '';
      for await (const chunk of req) { body += chunk.toString('utf8'); assert(Buffer.byteLength(body) <= 131072, 'workbench-body-too-large'); }
      const result = await workbenchAction(workspace, runId, JSON.parse(body), options);
      return reply(200, result);
    } catch (e) { const code = failureCode(e); reply(/token|origin|host|cross-site/.test(code) ? 403 : 409, { error: code }); }
  }));
  server.headersTimeout = 10000; server.requestTimeout = 15000;
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  origin = 'http://127.0.0.1:' + server.address().port;
  const close = async () => { active = false; clearTimeout(timer); await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }); };
  timer = setTimeout(() => { void close(); }, timeoutMs); timer.unref();
  return { url: origin + '/#' + token, origin, close };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, workspace, runId, inputFile] = process.argv.slice(2);
  Promise.resolve().then(async () => {
    assert(workspace && runId, 'workbench-workspace-and-run-required');
    if (command === 'build' || command === 'export') return buildRunWorkbench(workspace, runId);
    if (command === 'read-material') return readMaterialState(inputFile, await runDirectory(workspace, runId), runId);
    if (command === 'capture-material') { await captureMaterial(workspace, runId, inputFile); return buildRunWorkbench(workspace, runId); }
    if (command === 'apply-material') {
      const options = await runtimeOptions();
      const result = await withRuntime(options, () => applyMaterial(workspace, runId, inputFile, options));
      return { ...result, material: await buildRunWorkbench(workspace, runId, options) };
    }
    if (command === 'inspect') { const s = await workbenchSnapshot(workspace, runId); return { snapshot_hash: s.snapshot_hash, stage: s.model.runtime.stage, feedback: s.feedback, pages: s.model.chapters.flatMap(c => c.pages).length }; }
    if (command === 'serve') {
      const s = await startWorkbench({ workspace, runId, node_modules: process.env.PPT_AGENT_NODE_MODULES });
      for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { void s.close(); });
      return { url: s.url, token_persisted: false };
    }
    assert(command === 'apply' && inputFile, 'invalid-workbench-command');
    return applyWorkbenchOperation(workspace, runId, await readJson(path.dirname(path.resolve(inputFile)), path.basename(inputFile)), { node_modules: process.env.PPT_AGENT_NODE_MODULES });
  }).then(r => process.stdout.write(JSON.stringify(r) + '\n')).catch(e => { process.stderr.write(JSON.stringify({ error: failureCode(e) }) + '\n'); process.exitCode = 1; });
}
