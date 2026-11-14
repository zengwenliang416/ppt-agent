import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { fixture } from './fixtures/research.mjs';
import { initializeRun } from '../skills/ppt/scripts/intake.mjs';
import { prepareResearch, aggregateResearch, evaluateEvidence, validateResearchLocks } from '../skills/ppt-research/scripts/research.mjs';
import { buildRunWorkbench, startWorkbench } from '../skills/ppt/scripts/workbench.mjs';
import { readMaterialState, captureMaterial, applyMaterial } from '../skills/ppt/scripts/workbench-material.mjs';
import { readJson, writeJson } from '../skills/_shared/scripts/run-files.mjs';

const modules = process.env.PPT_AGENT_NODE_MODULES ?? path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules');
const { chromium } = createRequire(path.join(modules, '.material-browser.cjs'))('playwright');
async function setup(t, { planOnly = false, elapsed = null, hardLimit = null } = {}) {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'ppt-material-'));
  const c = { ...fixture(), workspace, runId: 'sample', root: path.join(workspace, 'openspec/changes/sample') };
  t.after(() => fs.rm(workspace, { recursive: true, force: true }));
  await initializeRun({ workspace, runId: c.runId, input: { intent: 'new-deck', text: '持久材料合成测试', reason: 'synthetic' } });
  c.root=await fs.realpath(c.root);
  if(planOnly)c.plan.risks.long_running=true;
  if(elapsed!==null){c.plan.budgets.seconds=1800;c.tracks[0].usage.seconds=elapsed;}
  if(hardLimit!==null)c.plan.time_limit={seconds:hardLimit,origin:'user_explicit',user_message_ref:'Synthetic explicit user time limit'};
  await prepareResearch(workspace, c.runId, c.brief, c.plan); if(!planOnly)await aggregateResearch(workspace, c.runId, c.tracks);
  const browser = await chromium.launch({ headless: true, channel: 'chrome' }); t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, offline: true });
  const page = await context.newPage(), errors = [], network = [];
  context.on('page', p => p.on('pageerror', e => errors.push(e.message)));
  page.on('pageerror', e => errors.push(e.message)); page.on('request', r => { if (/^https?:/.test(r.url())) network.push(r.url()); });
  return { ...c, browser, context, page, errors, network };
}
async function open(c, page=c.page) {
  const output = await buildRunWorkbench(c.workspace, c.runId);
  await page.goto(pathToFileURL(output.output).href); await page.locator('#canvas-review-open').click();
  await page.locator('.canvas-review-status').waitFor(); return output.output;
}
async function fillReview(page) {
  if(await page.locator('[data-approve]').isVisible())await page.locator('[data-approve]').click();
  for (const box of await page.locator('#canvas-review input[type=checkbox]').all()) await box.check();
  await page.locator('#canvas-review-note').fill('合成用户明确确认当前研究；不是业务验收。');
}
async function save(c, page=c.page) {
  if (await page.locator('#canvas-review').isVisible()) await page.locator('#canvas-review-close').click();
  const download = page.waitForEvent('download'); await page.locator('#material-save').click();
  const file = path.join(c.workspace, 'saved-' + Date.now() + '.html'); await (await download).saveAs(file); return file;
}

test('material: zero-service review, reload/tab recovery, visible assistant records, portable HTML, explicit apply and replay', async t => {
  const c = await setup(t); await open(c);
  await c.page.getByText('事实与依据', {exact:true}).click();
  assert.match(await c.page.locator('.canvas-review-body').innerText(), /Synthetic supported claim/);
  await fillReview(c.page);
  await assert.rejects(fs.stat(path.join(c.root, 'research-lock.json')), { code: 'ENOENT' });
  await c.page.reload(); await c.page.locator('#canvas-review-open').click();
  assert.equal(await c.page.locator('[data-check="research"]').isChecked(), true);
  assert.match(await c.page.locator('#canvas-review-note').inputValue(), /合成用户/);
  const url = c.page.url(); await c.page.close(); const page = await c.context.newPage(); await page.goto(url); await page.locator('#canvas-review-open').click();
  assert.equal(await page.locator('[data-check="research"]').isChecked(), true);
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    if(process.env.PPT_AGENT_MATERIAL_EVIDENCE){await fs.mkdir(process.env.PPT_AGENT_MATERIAL_EVIDENCE,{recursive:true});await page.screenshot({path:path.join(process.env.PPT_AGENT_MATERIAL_EVIDENCE,'material-'+width+'.png')});}
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert(await page.locator('#canvas-review').evaluate(e => e.scrollWidth <= e.clientWidth));
  }
  // Keyboard activation creates a pending decision, never a pretend approval.
  await page.getByRole('button', { name: '提交确认', exact: true }).press('Enter');
  assert.match(await page.locator('.canvas-review-status').innerText(), /等待助手/);
  const file = await save(c, page), state = await readMaterialState(file, c.root, c.runId);
  assert.equal(state.submission.operation.type, 'approve-review');
  const captureFile = path.join(c.workspace, 'observed.json');
  await page.locator('#material-records-open').click(); await page.locator('#material-records summary').click();
  await fs.writeFile(captureFile, await page.locator('#material-state').inputValue());
  await captureMaterial(c.workspace, c.runId, captureFile);
  await assert.rejects(fs.stat(path.join(c.root, 'research-lock.json')), { code: 'ENOENT' });
  const clean = await c.browser.newContext({ offline: true }), portable = await clean.newPage();
  await portable.goto(pathToFileURL(file).href); await portable.locator('#canvas-review-open').click();
  assert.equal(await portable.locator('[data-check="research"]').isChecked(), true);
  assert.match(await portable.locator('#canvas-review-note').inputValue(), /合成用户/);
  assert.equal((await applyMaterial(c.workspace, c.runId, file)).status, 'material-applied');
  assert.equal((await validateResearchLocks(c.workspace, c.runId)).valid, true);
  const lock = await fs.readFile(path.join(c.root, 'research-lock.json'));
  assert.equal((await applyMaterial(c.workspace, c.runId, file)).status, 'already-applied');
  assert.deepEqual(await fs.readFile(path.join(c.root, 'research-lock.json')), lock);
  await open(c, page);
  assert.equal(await page.locator('.canvas-review-status').getAttribute('data-state'), 'approved');
  const fresh = JSON.parse(await page.locator('#workbench-session-state').textContent()); assert.equal(fresh.submission, null);
  assert.deepEqual(c.errors, []); assert.deepEqual(c.network, []);
  await clean.close();
});

test('material: changed contents reset confirmations, keep historical notes, reject stale and wrong-run submissions', async t => {
  const c = await setup(t); await open(c); await fillReview(c.page);
  await c.page.getByRole('button', { name: '提交确认', exact: true }).click();
  const old = await save(c);
  c.tracks[0].gaps.push({ gap_id: 'new-gap', question_id: 'question-one', severity: 'non-critical', description: '新增限制，必须重新核对', safer_wording: '限定当前样本' });
  const changed=evaluateEvidence(await readJson(c.root,'research-plan.json'),c.tracks);
  await writeJson(c.root,'research/tracks/facts.json',c.tracks[0]);await writeJson(c.root,'research-gaps.json',changed.gaps);await writeJson(c.root,'research-coverage.json',changed.coverage);await open(c);
  await c.page.getByRole('button',{name:'查看提交记录',exact:true}).click();await c.page.getByRole('button',{name:'撤回待处理提交',exact:true}).click();await c.page.locator('#material-records').getByRole('button',{name:'关闭',exact:true}).click();
  await c.page.locator('[data-approve]').click();
  assert.equal(await c.page.locator('[data-check="research"]').isChecked(), false);
  assert.equal(await c.page.locator('[data-accept-limitations]').isChecked(), false);
  assert.match(await c.page.locator('.review-limitations-changed').innerText(), /新增 1 条/);
  await assert.rejects(applyMaterial(c.workspace, c.runId, old), /stale-workbench-operation/);
  await assert.rejects(fs.stat(path.join(c.root, 'research-lock.json')), { code: 'ENOENT' });
  const state = await readMaterialState(old, c.root, c.runId); state.material_id = '0'.repeat(64);
  const forged = path.join(c.workspace, 'wrong.json'); await fs.writeFile(forged, JSON.stringify(state));
  await assert.rejects(captureMaterial(c.workspace, c.runId, forged), /wrong-workbench-material/);
  assert.deepEqual(c.errors, []);
});

test('material: unavailable browser storage is visible, saved HTML still restores and escapes user text', async t => {
  const c = await setup(t);
  await c.page.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw Error('blocked storage'); } }));
  await open(c); await fillReview(c.page);
  await c.page.locator('#canvas-review-note').fill('</script><img src=x onerror="throw 1">');
  assert.match(await c.page.locator('#material-status').innerText(), /未能保存/);
  const file = await save(c), other = await c.browser.newContext({ offline: true }), page = await other.newPage();
  await page.goto(pathToFileURL(file).href); await page.locator('#canvas-review-open').click();
  assert.equal(await page.locator('#canvas-review-note').inputValue(), '</script><img src=x onerror="throw 1">');
  assert.equal((await readMaterialState(file, c.root, c.runId)).submission, null);
  await captureMaterial(c.workspace, c.runId, file);
  assert.equal((await applyMaterial(c.workspace, c.runId, file)).status, 'drafts-captured');
  assert.deepEqual(c.errors, []); await other.close();
});

test('material: a loaded stage remains reviewable after shutdown and saves a service-free copy', async t => {
  const c = await setup(t); await c.context.setOffline(false);
  const server = await startWorkbench(c); t.after(server.close);
  await c.page.goto(server.url); await c.page.locator('#canvas-review-open').waitFor();
  await c.page.locator('#canvas-review-open').click();
  await c.page.locator('[data-approve]').waitFor();
  await c.page.locator('#canvas-review-close').click();
  await server.close(); await c.page.locator('#canvas-review-open').click();
  await c.page.locator('[data-approve]').waitFor();
  await c.page.getByText('事实与依据', {exact:true}).click();
  assert.match(await c.page.locator('.canvas-review-body').innerText(), /Synthetic supported claim/);
  await fillReview(c.page); await c.page.getByRole('button', { name: '提交确认', exact: true }).click();
  const file = await save(c), page = await c.context.newPage(); await c.context.setOffline(true);
  assert.equal((await readMaterialState(file,c.root,c.runId)).submission.operation.type,'approve-review');
  await page.goto(pathToFileURL(file).href); await page.locator('#canvas-review-open').click();
  assert.equal(await page.locator('[data-check="research"]').isChecked(), true);
  assert.equal(await page.locator('#live-status').count(), 0);
  assert(!(await fs.readFile(file, 'utf8')).includes(new URL(server.url).hash.slice(1)));
  assert.deepEqual(c.errors, []);
});

test('material: saving a served page captures the latest Run instead of its initial review snapshot', async t => {
  const c=await setup(t);await c.context.setOffline(false);
  const server=await startWorkbench(c);t.after(server.close);
  await c.page.goto(server.url);await c.page.locator('#material-save').waitFor();
  c.tracks[0].gaps.push({gap_id:'latest',question_id:'question-one',severity:'non-critical',description:'页面打开之后补充的最新限制',safer_wording:'限定当前样本'});
  const changed=evaluateEvidence(await readJson(c.root,'research-plan.json'),c.tracks);
  await writeJson(c.root,'research/tracks/facts.json',c.tracks[0]);await writeJson(c.root,'research-gaps.json',changed.gaps);await writeJson(c.root,'research-coverage.json',changed.coverage);
  const file=await save(c);await server.close();await c.context.setOffline(true);
  await c.page.goto(pathToFileURL(file).href);await c.page.locator('#canvas-review-open').click();
  assert.match(await c.page.locator('#canvas-limitations-title').innerText(),/1 条记录/);
  await fillReview(c.page);await c.page.getByRole('button',{name:'提交确认',exact:true}).click();
  const approved=await save(c);assert.equal((await applyMaterial(c.workspace,c.runId,approved)).status,'material-applied');
  assert.equal((await validateResearchLocks(c.workspace,c.runId)).valid,true);
  assert.deepEqual(c.errors,[]);
});

test('confirmation redesign: one named entry, optional note, cancel preservation, keyboard submit and durable pending receipt',async t=>{
  const c=await setup(t,{planOnly:true});await open(c);
  const page=c.page,entry=page.getByRole('button',{name:'确认研究计划…',exact:true});
  assert.equal(await entry.count(),1);assert.equal(await page.getByRole('button',{name:'批准本环节',exact:true}).count(),0);
  await entry.click();
  assert.equal(await page.locator('.canvas-review-actions').isVisible(),false);
  assert.equal(await page.locator('.canvas-review-footer button.primary:visible').count(),1);
  assert.equal(await page.locator('#canvas-confirmation-title').innerText(),'研究计划');
  assert.match(await page.locator('#canvas-confirmation-effect').innerText(),/研究成果完成后另行确认/);
  const submit=page.getByRole('button',{name:'提交确认',exact:true});
  await submit.click();assert.match(await page.locator('#canvas-submit-feedback').innerText(),/未勾选/);
  assert.equal(JSON.parse(await page.locator('#workbench-session-state').textContent()).submission,null);
  await page.locator('#canvas-review-note').fill('先保留这条说明');await page.getByRole('button',{name:'返回查看',exact:true}).click();
  assert.equal(await page.locator('.review-composer').isVisible(),false);assert.equal(await entry.isVisible(),true);
  await entry.press('Enter');assert.equal(await page.locator('#canvas-review-note').inputValue(),'先保留这条说明');
  await page.locator('#canvas-review-note').fill('');await page.locator('[data-check="plan"]').check();
  for(const width of [1280,390,320]){
    await page.setViewportSize({width,height:900});
    assert(await page.locator('#canvas-review').evaluate(e=>e.scrollWidth<=e.clientWidth));
    assert(await submit.evaluate(e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&r.right<=innerWidth;}));
    if(process.env.PPT_AGENT_MATERIAL_EVIDENCE){await fs.mkdir(process.env.PPT_AGENT_MATERIAL_EVIDENCE,{recursive:true});await page.screenshot({path:path.join(process.env.PPT_AGENT_MATERIAL_EVIDENCE,'confirmation-'+width+'.png')});}
  }
  await submit.press('Enter');await page.keyboard.press('Enter');
  assert.equal(await page.locator('.review-composer').isVisible(),false);assert.equal(await page.locator('.canvas-review-actions').isVisible(),false);
  assert.match(await page.locator('.review-decision-receipt').innerText(),/确认已记录[\s\S]*尚未送达助手[\s\S]*等待助手/);
  assert.equal(await page.locator('.canvas-review-footer button.primary:visible').count(),0);
  const pending=JSON.parse(await page.locator('#workbench-session-state').textContent()).submission;assert(pending);assert.equal(pending.operation.input.note,'');
  await page.reload();await page.locator('#canvas-review-open').click();
  assert.equal(JSON.parse(await page.locator('#workbench-session-state').textContent()).submission.id,pending.id);
  assert.equal(await page.locator('.review-decision-receipt').isVisible(),true);assert.equal(await page.locator('.review-composer').isVisible(),false);
  if(process.env.PPT_AGENT_MATERIAL_EVIDENCE)await page.screenshot({path:path.join(process.env.PPT_AGENT_MATERIAL_EVIDENCE,'confirmation-submitted.png')});
  const file=await save(c);await applyMaterial(c.workspace,c.runId,file);
  assert.equal((await readJson(c.root,'research-state.json')).status,'researching');
  for(const name of ['research-lock.json','requirements-lock.json'])await assert.rejects(fs.stat(path.join(c.root,name)),{code:'ENOENT'});
  assert.deepEqual(c.errors,[]);assert.deepEqual(c.network,[]);
});

test('confirmation redesign: response without a receipt remains unknown and cannot be retried; an empty note is valid on a fresh explicit approval',async t=>{
  const c=await setup(t);await c.context.setOffline(false);const server=await startWorkbench(c);t.after(server.close);
  const page=c.page;await page.goto(server.url);await page.locator('#canvas-review-open').click();await page.locator('[data-approve]').click();
  for(const box of await page.locator('#canvas-review input[type=checkbox]').all())await box.check();
  let calls=0;await page.route('**/material-operation',async route=>{calls++;await route.fulfill({status:409,contentType:'application/json',body:JSON.stringify({error:'canvas-review-not-ready'})});});
  await page.getByRole('button',{name:'提交确认',exact:true}).click();
  await page.waitForFunction(()=>window.pptWorkbenchMaterial.pendingSubmission('research')?.status==='outcome-unknown');
  assert.equal(calls,1);assert.equal(await page.locator('.review-composer').isVisible(),false);
  await assert.rejects(fs.stat(path.join(c.root,'research-lock.json')),{code:'ENOENT'});
  const fresh=await setup(t);await fresh.context.setOffline(false);const freshServer=await startWorkbench(fresh);t.after(freshServer.close);
  await fresh.page.goto(freshServer.url);await fresh.page.locator('#canvas-review-open').click();await fresh.page.locator('[data-approve]').click();
  for(const box of await fresh.page.locator('#canvas-review input[type=checkbox]').all())await box.check();
  assert.equal(await fresh.page.locator('#canvas-review-note').inputValue(),'');
  await fresh.page.getByRole('button',{name:'提交确认',exact:true}).click();await fresh.page.locator('.canvas-review-status[data-state="approved"]').waitFor();
  assert((await validateResearchLocks(fresh.workspace,fresh.runId)).valid);
  await fresh.page.getByRole('button',{name:'退回修改',exact:true}).click();await fresh.page.getByRole('button',{name:'提交修改要求',exact:true}).click();
  assert.match(await fresh.page.locator('#canvas-submit-feedback').innerText(),/修改原因/);
  assert.deepEqual(c.errors,[]);assert.deepEqual(fresh.errors,[]);
});

test('research time display: estimate overrun stays reviewable, explicit time limit disables confirmation',async t=>{
  const c=await setup(t,{elapsed:3517});await open(c);
  assert.equal(await c.page.locator('[data-approve]').isEnabled(),true);
  assert.match(await c.page.locator('.review-time-notice').innerText(),/超过估算，可继续评审/);
  assert.match(await c.page.locator('.review-time-notice').innerText(),/30 分钟[\s\S]*58.6 分钟/);
  if(process.env.PPT_AGENT_MATERIAL_EVIDENCE)await c.page.screenshot({path:path.join(process.env.PPT_AGENT_MATERIAL_EVIDENCE,'research-time-estimate.png')});
  const strict=await setup(t,{elapsed:3517,hardLimit:1800});await open(strict);
  assert.equal(await strict.page.locator('[data-approve]').isEnabled(),false);
  assert.match(await strict.page.locator('.review-time-notice[data-state=blocked]').innerText(),/用户明确时限/);
  assert.deepEqual(c.errors,[]);assert.deepEqual(strict.errors,[]);
});
