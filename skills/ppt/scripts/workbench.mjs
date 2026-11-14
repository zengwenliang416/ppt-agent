import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assert, readBytes, readJson, optionalJson, writeBytes, writeJson, hash, runDirectory, failureCode } from '../../_shared/scripts/run-files.mjs';
import { renderWorkbench } from '../../_shared/scripts/render-workbench.mjs';
import { workbenchSnapshot, digest } from './workbench-model.mjs';
import { workbenchAction } from './workbench-actions.mjs';
import { canvasReview } from './canvas-review.mjs';
import { canvasLayoutPreview } from './canvas-review-preview.mjs';
import { withRuntime } from '../../_shared/scripts/runtime-context.mjs';
import { fontFamilies, presentationTypography } from '../../_shared/scripts/presentation-typography.mjs';
import { materialIdentity, materialReviews, validateMaterialState, readMaterialState, captureMaterial, applyMaterial, applyMaterialSubmission, materialReceiptProjection, materialOperationPreflight, saveMaterialDraft } from './workbench-material.mjs';

async function runtimeOptions(input = {}) {
  const options={...input}, bundled=path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies');
  const available=async p=>{if(!p)return undefined;try{return await fs.realpath(p);}catch{return undefined;}};
  options.node_modules??=await available(process.env.PPT_AGENT_NODE_MODULES??path.join(bundled,'node/node_modules'));
  options.font_file??=await available(process.env.PPT_AGENT_FONT_FILE??'/System/Library/Fonts/Supplemental/Arial Unicode.ttf');
  options.python??=await available(process.env.PPT_AGENT_PYTHON??path.join(bundled,'python/bin/python3'));
  const families = options.font_file ? fontFamilies(await readBytes(path.dirname(options.font_file), path.basename(options.font_file), 64 * 1024 * 1024)) : [];
  options.font_report = { role: 'layout-reference-only', source: input.font_file || process.env.PPT_AGENT_FONT_FILE ? 'explicit' : 'automatic-reference-fallback',
    requested: presentationTypography(), actual_families: families,
    notice: '参考稿实际字体：' + (families.join(' / ') || '未配置') + '。讲解型 PPT 默认中文微软雅黑、英文黑体；参考稿替代字体不代表指定字库可用，可编辑对象须另行校验实际字库与替代理由。' };
  return options;
}

async function renderRun(workspace, runId, live, options = {}) {
  const s = await workbenchSnapshot(workspace, runId);
  // Live reviews are fetched when their stage is opened. Eager validation of
  // every downstream stage delays both connection and post-submit refresh.
  // Offline exports still carry all reviews for disconnected reading.
  const reviews = live ? {} : await materialReviews(workspace, runId, s.model, options);
  const state = await optionalJson(s.root, 'workbench/material-state.json');
  if(state)validateMaterialState(state,s.root,runId);
  const receipts = await materialReceiptProjection(s.root, state);
  const current = await workbenchSnapshot(workspace, runId);
  assert(current.snapshot_hash === s.snapshot_hash, 'workbench-changed-during-build');
  const requestScopes = s.stylePlan ? { [hash(s.stylePlan)]: 'style-requests' } : {};
  const html = await renderWorkbench(s.model, { assetRoot: s.root, live, material: { id: materialIdentity(s.root), reviews, request_scopes: requestScopes, state, state_hash: hash(state), receipts, font_report: options.font_report, canonical_path: path.join(s.root, 'workbench/index.html') } });
  return { s, html };
}

export async function buildRunWorkbench(workspace, runId, options = {}) {
  options=await runtimeOptions(options);
  const { s, html } = await withRuntime(options, () => renderRun(workspace, runId, false, options));
  await writeBytes(s.root, 'workbench/index.html', Buffer.from(html), 64 * 1024 * 1024);
  return { output: path.join(s.root, 'workbench/index.html'), snapshot_hash: s.snapshot_hash, font_report: options.font_report, approvals_written: 0, provider_requests: 0 };
}

export async function applyWorkbenchOperation(workspace, runId, operation, options = {}) {
  assert(operation && operation.schema_version === 1 && operation.run_id === runId &&
    typeof operation.base_snapshot_hash === 'string' && /^[a-f0-9]{64}$/.test(operation.base_snapshot_hash) &&
    typeof operation.type === 'string' && operation.input && typeof operation.submitted_at === 'string' &&
    operation.actor === 'user', 'invalid-workbench-operation');
  const preflight = await materialOperationPreflight(workspace, runId, operation, options);
  const result = await workbenchAction(workspace, runId, { type: operation.type, input: operation.input, confirmation: operation.confirmation ?? null }, {...options,expected_snapshot_hash:operation.base_snapshot_hash});
  return { ...result, operation_applied: true, base_snapshot_hash: operation.base_snapshot_hash,
    ...(preflight.scoped_revalidation ? { scoped_revalidation: preflight } : {}) };
}

export async function findWorkbenchSession(workspace, runId) {
  const root = await runDirectory(workspace, runId), session = await optionalJson(root, 'workbench/session.json');
  if (!session || session.material_id !== materialIdentity(root) || !/^http:\/\/127\.0\.0\.1:[0-9]{1,5}$/.test(session.origin) ||
    !/^[a-f0-9]{32}$/.test(session.instance_id) || Date.parse(session.expires_at) <= Date.now()) return null;
  try {
    const response = await fetch(session.origin + '/health', { signal: AbortSignal.timeout(1500), redirect: 'error' });
    const current = await response.json();
    if (response.ok && current.instance_id === session.instance_id) return { url: session.origin + '/', origin: session.origin, reused: true, expires_at: session.expires_at };
  } catch { /* A dead session may be replaced; its token is never persisted. */ }
  return null;
}

export async function startWorkbench(input) {
  if (!input.reuse) return createWorkbench(input);
  const root = await runDirectory(input.workspace, input.runId), marker = path.join(root, '.workbench-session-lock');
  await fs.mkdir(marker, { mode: 0o700 }).catch(e => { if (e.code === 'EEXIST') throw Error('workbench-session-starting'); throw e; });
  try { return await createWorkbench(input); }
  finally { await fs.rmdir(marker); }
}

async function createWorkbench({ workspace, runId, timeoutMs = 8 * 60 * 60 * 1000, reuse = false, renew = false, ...options }) {
  assert(Number.isInteger(timeoutMs) && timeoutMs > 0 && timeoutMs <= 8 * 3600000, 'invalid-workbench-timeout');
  const root = await runDirectory(workspace, runId);
  if (reuse && !renew) { const existing = await findWorkbenchSession(workspace, runId); if (existing) return { ...existing, close: async () => {} }; }
  await workbenchSnapshot(workspace, runId);
  options=await runtimeOptions(options);
  const token = crypto.randomBytes(32).toString('hex');
  const cookieName = 'ppt_workbench_' + crypto.randomBytes(8).toString('hex');
  const instanceId = crypto.randomBytes(16).toString('hex');
  const expiresAt = new Date(Date.now() + timeoutMs).toISOString();
  let origin, timer, active = true;
  const reviewMedia=new Map();
  // Share only an in-flight read; subsequent reads and all submissions validate afresh.
  const pendingReviews=new Map();
  const server = http.createServer((req, res) => withRuntime(options, async () => {
    res.setHeader('Cache-Control', 'no-store'); res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self' data: blob:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
    const reply = (status, data, type = 'application/json') => { res.writeHead(status, { 'Content-Type': type + '; charset=utf-8' }); res.end(type === 'application/json' ? JSON.stringify(data) : data); };
    try {
      assert(active && req.headers.host === new URL(origin).host, 'invalid-workbench-host');
      if (req.headers.origin) assert(req.headers.origin === origin, 'cross-origin-workbench-forbidden');
      assert(!req.headers['sec-fetch-site'] || ['same-origin', 'none'].includes(req.headers['sec-fetch-site']), 'cross-site-workbench-forbidden');
      if (req.url === '/health' && req.method === 'GET') return reply(200, { instance_id: instanceId });
      if (req.url === '/' && req.method === 'GET') return reply(200, '<!doctype html><meta charset="utf-8"><p id="state">连接任务画布…</p><script>(async()=>{try{const initial=location.hash.slice(1);const r=await fetch("/session",{headers:initial?{Authorization:"Bearer "+initial}:{}});if(!r.ok)throw Error("会话已过期或此浏览器尚未连接，请让助手重新打开工作台。已有记录仍在任务中，无需下载整份材料。");window.__pptWorkbenchToken=(await r.json()).token;history.replaceState(null,"",location.pathname);const v=await fetch("/view",{headers:{Authorization:"Bearer "+window.__pptWorkbenchToken}});if(!v.ok)throw Error("工作台加载失败，请保留此页并让助手检查连接。");const h=await v.text();document.open();document.write(h);document.close();}catch(e){document.getElementById("state").textContent=e.message}})()</script>', 'text/html');
      const authorized = req.headers.authorization === 'Bearer ' + token;
      const cookie = (req.headers.cookie ?? '').split(';').map(s => s.trim()).includes(cookieName + '=' + token);
      assert(authorized || cookie, 'workbench-token-required');
      if (req.url === '/session' && req.method === 'GET') return reply(200, { token });
      if (req.url === '/view' && req.method === 'GET') {
        const { html } = await renderRun(workspace, runId, true, options);
        res.setHeader('Set-Cookie', cookieName + '=' + token + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' + Math.ceil(timeoutMs / 1000));
        return reply(200, html, 'text/html');
      }
      if (req.url === '/export' && req.method === 'GET') {
        const { html } = await renderRun(workspace, runId, false, options);
        return reply(200, html, 'text/html');
      }
      if (req.url === '/snapshot' && req.method === 'GET') {
        const s = await workbenchSnapshot(workspace, runId);
        return reply(200, { snapshot_hash: s.snapshot_hash, feedback: s.model.runtime.feedback });
      }
      if (req.url === '/material-state' && req.method === 'GET') {
        const state = await optionalJson(root, 'workbench/material-state.json');
        return reply(200, { state, state_hash: hash(state), receipts: await materialReceiptProjection(root, state) });
      }
      if(req.url === '/review-preview/layout' && req.method==='GET') {
        return reply(200, await canvasLayoutPreview(workspace,runId));
      }
      if(req.url.startsWith('/review/') && req.method==='GET') {
        const stage=decodeURIComponent(req.url.slice('/review/'.length));
        const read=async()=>{
          const before=stage==='layout'?(await workbenchSnapshot(workspace,runId)).snapshot_hash:null;
          const view=await canvasReview(workspace,runId,stage,options);
          const root=await runDirectory(workspace,runId);
          for(const img of view.images) reviewMedia.set(img.file,digest(await readBytes(root,img.file,64*1024*1024)));
          const after=(await workbenchSnapshot(workspace,runId)).snapshot_hash;
          assert(before===null||before===after,'workbench-changed-during-review');
          const {approval,...publicView}=view;
          return {...publicView,snapshot_hash:after};
        };
        if(stage!=='layout')return reply(200,await read());
        if(!pendingReviews.has(stage))pendingReviews.set(stage,read().finally(()=>pendingReviews.delete(stage)));
        return reply(200,await pendingReviews.get(stage));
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
      assert(['/operation','/material-operation','/material-state'].includes(req.url) && req.method === 'POST' && req.headers['content-type'] === 'application/json', 'unsupported-workbench-operation');
      assert(req.headers.origin === origin && authorized, 'workbench-origin-and-token-required');
      const chunks = []; let length = 0;
      for await (const chunk of req) { length += chunk.length; assert(length <= (req.url === '/material-state' ? 1052672 : 131072), 'workbench-body-too-large'); chunks.push(chunk); }
      const input=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (req.url === '/material-state') {
        assert(input && Object.keys(input).every(k => ['state','base_state_hash'].includes(k)), 'invalid-material-state');
        return reply(200, await saveMaterialDraft(workspace, runId, input.state, input.base_state_hash));
      }
      if(req.url==='/material-operation'){
        assert(input&&Object.keys(input).every(k=>['material_id','submission'].includes(k))&&input.submission,'invalid-material-submission');
        assert(input.material_id===materialIdentity(await runDirectory(workspace,runId)),'wrong-workbench-material');
        return reply(200,await applyMaterialSubmission(workspace,runId,input.submission,options));
      }
      // This approval requires a durable submission envelope in service mode.
      assert(!(input.type==='approve-review'&&input.input?.stage==='narrative-revision'),'material-submission-required');
      const result = await workbenchAction(workspace, runId, input, options);
      return reply(200, result);
    } catch (e) { const code = failureCode(e); reply(/token|origin|host|cross-site/.test(code) ? 403 : 409, { error: code, ...(e.material_receipt?{receipt:e.material_receipt}:{}) }); }
  }));
  server.headersTimeout = 10000; server.requestTimeout = 15000;
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  origin = 'http://127.0.0.1:' + server.address().port;
  const close = async () => {
    if (!active) return;
    active = false; clearTimeout(timer);
    await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
    if (reuse && (await optionalJson(root, 'workbench/session.json'))?.instance_id === instanceId) await fs.unlink(path.join(root, 'workbench/session.json'));
  };
  timer = setTimeout(() => { void close(); }, timeoutMs); timer.unref();
  if (reuse) await writeJson(root, 'workbench/session.json', { schema_version: 1, material_id: materialIdentity(root), origin, instance_id: instanceId, pid: process.pid, expires_at: expiresAt });
  return { url: origin + '/#' + token, origin, close, reused: false, expires_at: expiresAt, font_report: options.font_report };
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
    if (command === 'inspect') { const s = await workbenchSnapshot(workspace, runId), state = await optionalJson(s.root, 'workbench/material-state.json'); return { snapshot_hash: s.snapshot_hash, stage: s.model.runtime.stage, feedback: s.feedback, pages: s.model.chapters.flatMap(c => c.pages).length, material_state: state, receipts: await materialReceiptProjection(s.root, state), session: await findWorkbenchSession(workspace, runId) }; }
    if (command === 'serve' || command === 'open') {
      assert(!inputFile || inputFile === '--new-session', 'invalid-workbench-session-option');
      const s = await startWorkbench({ workspace, runId, reuse: true, renew: inputFile === '--new-session', node_modules: process.env.PPT_AGENT_NODE_MODULES });
      for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { void s.close(); });
      return { url: s.url, reused: s.reused, expires_at: s.expires_at, font_report: s.font_report, token_persisted: false };
    }
    assert(command === 'apply' && inputFile, 'invalid-workbench-command');
    return applyWorkbenchOperation(workspace, runId, await readJson(path.dirname(path.resolve(inputFile)), path.basename(inputFile)), { node_modules: process.env.PPT_AGENT_NODE_MODULES });
  }).then(r => process.stdout.write(JSON.stringify(r) + '\n')).catch(e => { process.stderr.write(JSON.stringify({ error: failureCode(e) }) + '\n'); process.exitCode = 1; });
}
