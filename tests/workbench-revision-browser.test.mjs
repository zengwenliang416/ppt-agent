import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { layoutFixture } from './fixtures/layout.mjs';
import { hash, readJson } from '../skills/_shared/scripts/run-files.mjs';
import { previewNarrativeRevision, writeRevisionReview } from '../skills/ppt/scripts/amend-narrative.mjs';
import { buildRunWorkbench, startWorkbench } from '../skills/ppt/scripts/workbench.mjs';
import { readMaterialState, captureMaterial, applyMaterial } from '../skills/ppt/scripts/workbench-material.mjs';

const modules=process.env.PPT_AGENT_NODE_MODULES??path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules');
const {chromium}=createRequire(path.join(modules,'.revision-browser.cjs'))('playwright');
const canonicalFiles=['narrative/narrative-plan.json','narrative/narrative-lock.json','narrative/page-specs.json','narrative/page-spec-lock.json'];
const upstreamFiles=['research-lock.json','requirements-lock.json','materials/material-freeze.json'];
const contents=async(c,files=canonicalFiles)=>Object.fromEntries(await Promise.all(files.map(async f=>[f,await fs.readFile(path.join(c.root,f),'utf8')])));
const observed=async page=>JSON.parse(await page.locator('#workbench-session-state').textContent());

async function setup(t,{live=false}={}){
  const c=await layoutFixture(t);c.root=await fs.realpath(c.root);
  const browser=await chromium.launch({headless:true,channel:process.env.PPT_AGENT_TEST_BROWSER_CHANNEL??'chrome'});t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:1440,height:1000},offline:!live}),page=await context.newPage(),errors=[],requests=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push({url:r.url(),method:r.method(),body:r.postData()});});
  return {...c,browser,context,page,errors,requests};
}
async function proposal(c){
  const plan=await readJson(c.root,'narrative/narrative-plan.json'),page=structuredClone(plan.pages[0]);
  page.visual_plan.structured_objects.push({id:'bound-metric',type:'metric',label:'合成数据绑定',value:'50%',data_ref:{dataset_id:'metrics',row_index:0,column:'value'},x:730,y:100,width:300,height:100});
  const request={schema_version:1,kind:'narrative',operation:{schema_version:1,type:'edit-narrative-page',actor:'user',timestamp:new Date().toISOString(),reason:'合成测试：补充结构对象与数据绑定',before_hash:hash(plan),page_id:page.page_id,value:page}};
  const proposed=await previewNarrativeRevision(c.workspace,c.runId,request);await writeRevisionReview(c.workspace,c.runId,proposed);return proposed;
}
async function buildOpen(c){
  const built=await buildRunWorkbench(c.workspace,c.runId);await c.page.goto(pathToFileURL(built.output).href);return built;
}
async function open(c,stage='narrative'){
  if(!await c.page.locator('#canvas-review').isVisible())await c.page.locator('#canvas-review-open').click();
  await c.page.locator('.canvas-review-nav [data-stage="'+stage+'"]').click();
}
async function openRevision(c){await open(c);await c.page.locator('[data-next-stage="narrative-revision"]').click();await c.page.locator('#canvas-narrative-revision').waitFor();}
async function checks(c){await c.page.locator('[data-approve]').click();for(const box of await c.page.locator('#canvas-review [data-check]').all())await box.check();}
async function capture(c,name='observed.json'){
  const file=path.join(c.workspace,name);await fs.writeFile(file,await c.page.locator('#workbench-session-state').textContent());return file;
}
async function screenshot(c,name){
  const folder=process.env.PPT_AGENT_REVISION_EVIDENCE??(process.env.PPT_AGENT_MATERIAL_EVIDENCE?path.join(process.env.PPT_AGENT_MATERIAL_EVIDENCE,'narrative-revision'):null);
  if(!folder)return;await fs.mkdir(folder,{recursive:true});await c.page.screenshot({path:path.join(folder,name+'.png')});
}

test('revision browser: official preview is visible in the persistent material; drafts preserve locks and exact explicit approval applies once',async t=>{
  const c=await setup(t),source=await contents(c),upstream=await contents(c,upstreamFiles),proposed=await proposal(c);
  const built=await buildOpen(c);await openRevision(c);
  assert.match(await c.page.locator('.revision-binding').innerText(),new RegExp(proposed.review_hash));
  assert.match(await c.page.locator('.revision-impact').innerText(),/可复用页[\s\S]*page-2/);
  const comparison=c.page.locator('[data-revision-page="page-1"] .revision-comparison pre');
  const before=JSON.parse(await comparison.nth(0).textContent()),after=JSON.parse(await comparison.nth(1).textContent());
  assert.deepEqual(before,proposed.source['narrative-plan.json'].pages[0]);assert.deepEqual(after,proposed.target['narrative-plan.json'].pages[0]);
  assert.deepEqual(after.visual_plan.structured_objects[0].data_ref,{dataset_id:'metrics',row_index:0,column:'value'});
  const differences=c.page.locator('.revision-field-changes');assert.match(await differences.innerText(),/structured_objects[\s\S]*metrics[\s\S]*row_index/);
  for(const width of [1440,390,320]){await c.page.setViewportSize({width,height:1000});await c.page.locator('.canvas-review-body').evaluate(n=>n.scrollTop=0);assert(await c.page.locator('#canvas-review').evaluate(n=>n.scrollWidth<=n.clientWidth));await screenshot(c,'official-preview-'+width);await differences.scrollIntoViewIfNeeded();await screenshot(c,'official-changes-'+width);}
  await checks(c);const draft=await capture(c,'draft.json');await captureMaterial(c.workspace,c.runId,draft);
  assert.deepEqual(await contents(c),source);assert.equal((await observed(c.page)).submission,null);
  await c.page.locator('#canvas-decision-submit').click();
  const file=await capture(c),state=await readMaterialState(file,c.root,c.runId);
  assert.equal(state.submission.operation.input.stage,'narrative-revision');assert.equal(state.submission.operation.input.choice,proposed.review_hash);
  assert.equal(state.submission.operation.base_snapshot_hash,built.snapshot_hash);
  await captureMaterial(c.workspace,c.runId,file);assert.deepEqual(await contents(c),source);
  assert.equal((await applyMaterial(c.workspace,c.runId,file)).status,'material-applied');
  assert.equal(await readJson(c.root,'narrative/narrative-lock.json'),null);assert.equal(await readJson(c.root,'narrative/page-spec-lock.json'),null);
  assert.deepEqual(await contents(c,upstreamFiles),upstream);
  const revised=await contents(c);assert.equal((await applyMaterial(c.workspace,c.runId,file)).status,'already-applied');assert.deepEqual(await contents(c),revised);
  const revision=await readJson(c.root,'narrative/revision-state.json');assert.equal(revision.status,'complete');
  const history=await readJson(c.root,'narrative/revisions/'+revision.revision_hash+'.json');assert.deepEqual(history.source,proposed.source);
  assert.deepEqual(c.errors,[]);assert.deepEqual(c.requests,[]);
});

test('revision browser: editing an approved page creates a proposal after offline capture, leaving the approved document intact',async t=>{
  const c=await setup(t),source=await contents(c);await buildOpen(c);await open(c,'pages');
  await c.page.locator('[data-story-page="page-3"]').click();await c.page.locator('.story-design-editor>summary').click();
  await c.page.getByLabel('本页设计目的',{exact:true}).fill('合成页面三：强调数据范围与绑定');
  await c.page.getByRole('button',{name:'准备受控修订提案',exact:true}).click();
  const file=await capture(c),state=await readMaterialState(file,c.root,c.runId);assert.equal(state.submission.operation.input.page_id,'page-3');
  assert.deepEqual(await contents(c),source);await applyMaterial(c.workspace,c.runId,file);assert.deepEqual(await contents(c),source);
  const review=await readJson(c.root,'narrative/revision-review.json');assert.equal(review.request.operation.page_id,'page-3');
  await buildOpen(c);await openRevision(c);assert.match(await c.page.locator('#canvas-narrative-revision').innerText(),/合成页面三：强调数据范围与绑定/);
  assert.deepEqual(c.errors,[]);assert.deepEqual(c.requests,[]);
});

test('revision browser: live page editing uses the same proposal and durable exact-operation approval receipt',async t=>{
  const c=await setup(t,{live:true}),source=await contents(c),server=await startWorkbench({workspace:c.workspace,runId:c.runId});t.after(()=>server.close());
  await c.page.goto(server.url);await c.page.locator('#canvas-review-open').waitFor();await open(c);
  await c.page.locator('[data-story-page="page-2"]').click();await c.page.locator('.story-design-editor>summary').click();
  await c.page.getByLabel('本页设计目的',{exact:true}).fill('合成服务模式：先核对修订影响');
  await c.page.getByRole('button',{name:'准备受控修订提案',exact:true}).click();await c.page.locator('#canvas-narrative-revision').waitFor();
  assert.deepEqual(await contents(c),source);
  const proposed=await readJson(c.root,'narrative/revision-review.json');assert.match(await c.page.locator('.revision-binding').innerText(),new RegExp(proposed.review_hash));
  await c.page.getByRole('button',{name:'提意见',exact:true}).click();await c.page.locator('#canvas-review-note').fill('合成评论：已查看候选，仅确认展示的修订');
  await c.page.locator('#canvas-decision-submit').click();await c.page.locator('#canvas-review').getByText('合成评论：已查看候选，仅确认展示的修订',{exact:true}).waitFor();
  assert(c.requests.some(r=>r.url.endsWith('/material-operation')&&JSON.parse(r.body).submission.operation.type==='review-opinion'));
  await checks(c);await c.page.locator('#canvas-decision-submit').click();
  await c.page.waitForFunction(()=>JSON.parse(document.getElementById('workbench-session-state').textContent).submission_history?.some(s=>s.status==='applied'&&s.operation.type==='approve-review'));
  const calls=c.requests.filter(r=>r.url.endsWith('/material-operation')&&JSON.parse(r.body).submission.operation.type==='approve-review');assert.equal(calls.length,1);
  assert.equal(JSON.parse(calls[0].body).material_id,(await observed(c.page)).material_id);
  const sent=JSON.parse(calls[0].body).submission,receipt=await readJson(c.root,'workbench/material-receipts/'+sent.id+'.json');
  assert.equal(receipt.status,'applied');assert.deepEqual(receipt.operation,sent.operation);assert.equal(sent.operation.input.choice,proposed.review_hash);
  assert.equal(sent.operation.run_id,c.runId);assert.equal((await observed(c.page)).submission,null);
  assert.equal(await readJson(c.root,'narrative/narrative-lock.json'),null);assert.equal(await readJson(c.root,'narrative/page-spec-lock.json'),null);
  assert.deepEqual(c.errors,[]);
});

test('revision browser: uncertain live response preserves the original submission across reload and prevents withdrawal or replay',async t=>{
  const c=await setup(t,{live:true}),source=await contents(c);await proposal(c);
  const server=await startWorkbench({workspace:c.workspace,runId:c.runId});t.after(()=>server.close());
  let dispatched=0;await c.page.route('**/material-operation',async route=>{dispatched++;await route.abort('failed');});
  await c.page.goto(server.url);await c.page.locator('#canvas-review-open').waitFor();await openRevision(c);await checks(c);await c.page.locator('#canvas-decision-submit').click();
  await c.page.waitForFunction(()=>JSON.parse(document.getElementById('workbench-session-state').textContent).submission_history?.some(s=>s.status==='outcome-unknown'));
  assert.match(await c.page.locator('.canvas-review-status').innerText(),/执行结果未知/);
  const original=(await observed(c.page)).submission;assert(original);assert.deepEqual(await contents(c),source);
  await c.page.reload();await c.page.locator('#canvas-review-open').waitFor();await openRevision(c);
  assert.deepEqual((await observed(c.page)).submission,original);assert.equal(await c.page.locator('[data-approve]').isVisible(),false);
  await c.page.getByRole('button',{name:'查看提交记录',exact:true}).click();
  assert.match(await c.page.locator('#material-submissions').innerText(),/执行结果未知/);assert.equal(await c.page.getByRole('button',{name:'撤回待处理提交',exact:true}).isDisabled(),true);
  assert.equal(dispatched,1);assert.deepEqual(c.errors,[]);
});
