import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { renderWorkbench } from '../skills/_shared/scripts/render-workbench.mjs';
import { hash } from '../skills/_shared/scripts/run-files.mjs';
import { materialIdentity, readMaterialState } from '../skills/ppt/scripts/workbench-material.mjs';
import { canvasDecisionContext } from '../skills/ppt/scripts/canvas-review.mjs';

const modules=process.env.PPT_AGENT_NODE_MODULES??path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules');
const require=createRequire(path.join(modules,'.marker-browser.cjs'));
const {chromium}=require('playwright'),sharp=require('sharp');
const snapshot=hash({synthetic:'marker-browser'}),runId='synthetic-marker';
const observed=async page=>JSON.parse(await page.locator('#workbench-session-state').textContent());
const draft=async page=>(await observed(page)).drafts['canvas/'+snapshot];
const marks=async page=>(await draft(page)).marks;
const submissions=state=>[state.submission,...(state.submissions??[])].filter(Boolean);

async function setup(t){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'ppt-marker-browser-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const pages=['page-1','page-2','page-3'].map((id,i)=>({id,title:'合成标注页 '+(i+1),summary:'只测试标记交互，不是作品验收'}));
  const previews={layout:[],final:[],editable:[]};
  for(const stage of ['layout','final'])for(const [i,p] of pages.entries()){
    const file=stage+'-'+p.id+'.png';
    await sharp({create:{width:1280,height:720,channels:3,background:{r:210-i*20,g:220,b:stage==='layout'?240:200}}}).png().toFile(path.join(root,file));
    previews[stage].push({page_id:p.id,image:file,...(p.id==='page-3'&&stage==='layout'?{placeholder:true}:{}),note:'工程合成图'});
  }
  const reviews=Object.fromEntries(['layout','final'].map(stage=>[stage,{
    stage,phase:stage,title:stage==='layout'?'低画质校准':'最终画面',content_hash:hash({stage,snapshot}),
    blocks:[],images:previews[stage].map(p=>({page_id:p.page_id,file:p.image,title:p.page_id,placeholder:p.placeholder})),
    checks:[],choices:[],accept:[],limitations:null,locked:false,blockers:['composition-missing:page-3'],approval_blocked:false,can_approve:false,feedback:[],decision_context:canvasDecisionContext(stage),
  }]));
  const model={schema_version:1,title:'合成标注交互回归',summary:'无真实 Provider 请求、无业务批准',demo:false,brief:[],sources:[],styles:[],
    chapters:[{id:'chapter-1',title:'合成章节',pages}],previews,deliverables:[],
    runtime:{run_id:runId,snapshot_hash:snapshot,narrative_locked:true,style_locked:true,reviews:[],feedback:[],stage:'layout'}};
  const material={id:materialIdentity(root),reviews,state:{schema_version:1,run_id:runId,material_id:materialIdentity(root),updated_at:'2026-10-31T00:00:00.000Z',drafts:{},submission:null,submissions:[],submission_history:[]},receipts:{}};
  const file=path.join(root,'index.html');await fs.writeFile(file,await renderWorkbench(model,{assetRoot:root,material}));
  const browser=await chromium.launch({headless:true,channel:process.env.PPT_AGENT_TEST_BROWSER_CHANNEL??'chrome'});t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:1440,height:1000},offline:true}),page=await context.newPage(),errors=[],network=[];
  context.on('page',p=>watch(p));
  function watch(p){p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url());});}
  watch(page);await page.goto(pathToFileURL(file).href);
  return {root,file,browser,context,page,errors,network};
}
async function open(page,id='page-1',stage='layout'){
  if(await page.locator('#mark-dialog').isVisible())await page.getByRole('button',{name:'关闭画面标记',exact:true}).click();
  if(await page.locator('#canvas-review').isVisible())await page.locator('#canvas-review-close').click();
  await page.locator('.image-slot[data-stage="'+stage+'"][data-page-id="'+id+'"]').click();
  await page.locator('#canvas-image-mark').click();await page.locator('#mark-dialog').waitFor();
  await page.locator('#mark-content img').evaluate(img=>img.decode());
}
async function box(page,start=[.1,.15],end=[.4,.5]){
  const rect=await page.locator('#mark-content').boundingBox();assert(rect&&rect.width>0&&rect.height>0);
  await page.mouse.move(rect.x+rect.width*start[0],rect.y+rect.height*start[1]);await page.mouse.down();
  await page.mouse.move(rect.x+rect.width*end[0],rect.y+rect.height*end[1],{steps:5});await page.mouse.up();
}
async function save(c,page=c.page){
  if(await page.locator('#mark-dialog').isVisible())await page.getByRole('button',{name:'关闭画面标记',exact:true}).click();
  if(await page.locator('#canvas-review').isVisible())await page.locator('#canvas-review-close').click();
  const download=page.waitForEvent('download');await page.locator('#material-save').click();
  const file=path.join(c.root,'saved-'+Date.now()+'.html');await(await download).saveAs(file);return file;
}
async function screenshot(page,name){
  const directory=process.env.PPT_AGENT_MARKER_EVIDENCE??(process.env.PPT_AGENT_MATERIAL_EVIDENCE?path.join(process.env.PPT_AGENT_MATERIAL_EVIDENCE,'marker'):null);
  if(directory){await fs.mkdir(directory,{recursive:true});await page.screenshot({path:path.join(directory,name+'.png')});}
}

test('marker: typing before or after drawing edits the selected box; deleting and reopening preserve the unsubmitted draft',async t=>{
  const c=await setup(t),p=c.page;await open(p);
  await p.locator('#mark-comment').fill('先写说明：标题字体加粗');await box(p);
  assert.equal((await marks(p))[0].note,'先写说明：标题字体加粗');assert.equal(await p.locator('#mark-comment').inputValue(),'先写说明：标题字体加粗');
  await p.locator('#mark-new').click();await box(p,[.55,.1],[.85,.3]);
  assert.equal((await marks(p))[1].note,'');await p.locator('#mark-comment').fill('后写说明：引用字号增大');
  assert.equal((await marks(p))[1].note,'后写说明：引用字号增大');
  assert.match(await p.locator('#mark-list').innerText(),/后写说明：引用字号增大/);
  await p.getByRole('button',{name:'编辑框 1 说明',exact:true}).click();await p.locator('#mark-comment').fill('已编辑框一，不改变框二');
  assert.deepEqual((await marks(p)).map(m=>m.note),['已编辑框一，不改变框二','后写说明：引用字号增大']);
  await p.locator('#mark-list li').nth(1).getByRole('button',{name:'删除',exact:true}).click();
  assert.equal(await p.locator('#mark-comment').inputValue(),'已编辑框一，不改变框二');
  await p.locator('#mark-list li').first().getByRole('button',{name:'删除',exact:true}).click();
  assert.equal((await marks(p)).length,0);assert.equal(await p.locator('#mark-comment').inputValue(),'已编辑框一，不改变框二');
  await box(p,[.2,.2],[.6,.55]);assert.equal((await marks(p))[0].note,'已编辑框一，不改变框二');
  const saved=await save(c),state=await readMaterialState(saved,c.root,runId);assert.equal(state.submission,null);
  const fresh=await c.browser.newContext({viewport:{width:1440,height:1000},offline:true});t.after(()=>fresh.close());const reopened=await fresh.newPage();
  await reopened.goto(pathToFileURL(saved).href);await open(reopened);
  assert.equal(await reopened.locator('#mark-comment').inputValue(),'已编辑框一，不改变框二');
  await reopened.locator('#mark-comment').fill('保存材料后重开并继续编辑');assert.equal((await marks(reopened))[0].note,'保存材料后重开并继续编辑');
  await screenshot(reopened,'selected-note-desktop');
  for(const width of [390,320]){
    await reopened.setViewportSize({width,height:844});await screenshot(reopened,'selected-note-mobile-'+width);
    const bounds=await reopened.locator('#mark-dialog').evaluate(n=>({client:n.clientWidth,scroll:n.scrollWidth}));
    assert(bounds.scroll<=bounds.client,JSON.stringify(bounds));
  }
  assert.deepEqual(c.errors,[]);assert.deepEqual(c.network,[]);
});

test('marker: modal validation finds the exact empty box across pages and stages, then explicit offline submission preserves image bindings',async t=>{
  const c=await setup(t),p=c.page;await open(p);await box(p);
  await p.locator('#mark-done').click();assert.equal(await p.locator('#mark-dialog').isVisible(),true);
  assert.match(await p.locator('#mark-error').innerText(),/低画质 · page-1 的框 1 未写说明/);assert.equal((await observed(p)).submission,null);
  await open(p,'page-2');await p.locator('#mark-comment').fill('页面二独立草稿');await box(p);
  await open(p,'page-1','final');assert.equal(await p.locator('#mark-comment').inputValue(),'');
  await p.locator('#mark-comment').fill('高画质同页独立说明');await box(p);
  await p.locator('#mark-done').click();assert.match(await p.locator('#mark-title').innerText(),/低画质 · page-1/);
  assert.equal(await p.locator('#mark-comment').inputValue(),'');assert.match(await p.locator('#mark-error').innerText(),/page-1 的框 1/);
  await screenshot(p,'cross-page-empty-note');await p.locator('#mark-comment').fill('补齐页面一低画质说明');
  await open(p,'page-2');assert.equal(await p.locator('#mark-comment').inputValue(),'页面二独立草稿');
  await p.locator('#mark-done').click();await p.locator('#mark-dialog').waitFor({state:'hidden'});
  const state=await observed(p);assert.equal(submissions(state).length,1);const submitted=state.submission.operation;
  assert.equal(submitted.type,'feedback-marks');assert.equal(submitted.actor,'user');assert.equal(submitted.input.review_hash,snapshot);
  assert.deepEqual(submitted.input.marks.map(m=>[m.page_id,m.stage,m.note]),[['page-1','layout','补齐页面一低画质说明'],['page-2','layout','页面二独立草稿'],['page-1','final','高画质同页独立说明']]);
  assert(submitted.input.marks.every(m=>/^[a-f0-9]{64}$/.test(m.image_hash)&&m.box.width>0&&m.box.width<1));
  assert.notEqual(submitted.input.marks[0].image_hash,submitted.input.marks[2].image_hash);
  const saved=await save(c);const restored=await readMaterialState(saved,c.root,runId);assert.deepEqual(restored.submission,state.submission);
  const fresh=await c.browser.newContext({viewport:{width:1440,height:1000},offline:true});t.after(()=>fresh.close());const reopened=await fresh.newPage();await reopened.goto(pathToFileURL(saved).href);
  assert.deepEqual((await observed(reopened)).submission,state.submission);
  assert.deepEqual(c.errors,[]);assert.deepEqual(c.network,[]);
});

test('marker: same-page multiple empty boxes point to the first incomplete note; missing-page approval and placeholder restrictions remain',async t=>{
  const c=await setup(t),p=c.page;
  await p.locator('.image-slot[data-stage="layout"][data-page-id="page-3"]').click();
  assert.equal(await p.locator('#canvas-image-mark').isVisible(),false);assert.equal(await p.locator('[data-approve]').isDisabled(),true);
  assert.match(await p.locator('.canvas-review-status').innerText(),/composition-missing:page-3/);
  await open(p);await box(p);await p.locator('#mark-new').click();await box(p,[.6,.2],[.9,.55]);
  await p.locator('#mark-comment').fill('框二已有说明');await p.locator('#mark-done').click();
  assert.match(await p.locator('#mark-error').innerText(),/框 1 未写说明/);
  assert.equal(await p.getByRole('button',{name:'编辑框 1 说明',exact:true}).getAttribute('aria-pressed'),'true');
  await p.locator('#mark-comment').fill('框一补齐');await p.locator('#mark-done').click();await p.locator('#mark-dialog').waitFor({state:'hidden'});
  await open(p);await p.locator('#mark-done').click();assert.equal(await p.locator('#mark-dialog').isVisible(),true);
  assert.match(await p.locator('#mark-error').innerText(),/已有待处理提交/);assert.equal(submissions(await observed(p)).length,1);
  await p.getByRole('button',{name:'关闭画面标记',exact:true}).click();
  await p.locator('.image-slot[data-stage="layout"][data-page-id="page-3"]').click();await p.locator('#canvas-review').waitFor();
  assert.equal(await p.locator('#canvas-image-mark').isVisible(),false);assert.equal(await p.locator('[data-approve]').isDisabled(),true);
  assert.equal(await p.locator('.canvas-review-footer [data-approve]').isDisabled(),true);
  assert.deepEqual(c.errors,[]);assert.deepEqual(c.network,[]);
});
