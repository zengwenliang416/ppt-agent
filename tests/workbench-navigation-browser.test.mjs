import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { renderWorkbench } from '../skills/_shared/scripts/render-workbench.mjs';
import { hash } from '../skills/_shared/scripts/run-files.mjs';
import { materialIdentity } from '../skills/ppt/scripts/workbench-material.mjs';
import { canvasDecisionContext } from '../skills/ppt/scripts/canvas-review.mjs';

const modules=process.env.PPT_AGENT_NODE_MODULES??path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules');
const require=createRequire(path.join(modules,'.navigation-browser.cjs')),{chromium}=require('playwright'),sharp=require('sharp');
const snapshot=hash({synthetic:'navigation-browser'}),runId='synthetic-navigation';
async function setup(t){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'ppt-navigation-browser-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const pages=Array.from({length:3},(_,i)=>({id:'page-'+(i+1),title:'合成导航页 '+(i+1),summary:'仅测试交互，不是作品验收'}));
  const previews={layout:[],final:[],editable:[]};
  for(const [i,p]of pages.entries()){
    const file=p.id+'.png';await sharp({create:{width:1280,height:720,channels:3,background:{r:210-i*20,g:220,b:240}}}).png().toFile(path.join(root,file));
    previews.layout.push({page_id:p.id,image:file,...(i===2?{placeholder:true}:{}),note:'工程合成图'});
  }
  const review=(stage,extra={})=>({stage,phase:stage,title:'合成 '+stage,content_hash:hash({stage,snapshot}),blocks:[],images:[],checks:[],choices:[],accept:[],limitations:null,locked:false,blockers:[],approval_blocked:false,can_approve:true,feedback:[],decision_context:canvasDecisionContext(stage),...extra});
  const board={width:1280,height:720,style_name:'合成风格',kind:'layout-sketch',plan_hash:hash({synthetic:'plan'}),system:{colors:{paper:'#f6f1e8',ink:'#24323c',accent:'#c35c43'},font_family:'sans-serif'},pages:pages.map((p,i)=>{
    const design={intent:'合成目的',visual_direction:'Synthetic navigation fixture',negative_prompt:['watermark'],copy:{title:p.title,conclusion:p.summary},regions:[{region_id:'title',role:'title',x:48,y:64,width:1100,height:120,description:'合成标题',content_refs:['title']}],structured_objects:[]};
    return {page_id:p.id,number:i+1,title:p.title,conclusion:p.summary,label:'第 '+(i+1)+' 页',section:'合成章节',role:'body',seconds:60,regions:[{...design.regions[0],text:p.title}],design,copy:design.copy,prompt:'Synthetic prompt only'};
  })};
  const reviews={pages:review('pages',{storyboard:board}),layout:review('layout',{images:previews.layout.map(p=>({page_id:p.page_id,file:p.image,title:pages.find(page=>page.id===p.page_id).title,placeholder:p.placeholder}))})};
  const model={schema_version:1,title:'合成导航测试',summary:'无 Provider 请求与业务批准',demo:false,brief:[],sources:[],styles:[],chapters:[{id:'chapter-1',title:'合成章节',pages}],previews,deliverables:[],runtime:{run_id:runId,snapshot_hash:snapshot,narrative_locked:true,style_locked:true,reviews:[],feedback:[],stage:'layout'}};
  const material={id:materialIdentity(root),reviews,state:{schema_version:1,run_id:runId,material_id:materialIdentity(root),updated_at:'2026-11-02T00:00:00.000Z',drafts:{},submission:null,submissions:[],submission_history:[]},receipts:{}};
  const file=path.join(root,'index.html');await fs.writeFile(file,await renderWorkbench(model,{assetRoot:root,material}));
  const browser=await chromium.launch({headless:true,channel:process.env.PPT_AGENT_TEST_BROWSER_CHANNEL??'chrome'});t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:1440,height:1000},offline:true}),page=await context.newPage(),errors=[],network=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url());});await page.goto(pathToFileURL(file).href);
  t.after(()=>{assert.deepEqual(errors,[]);assert.deepEqual(network,[]);});return {root,page};
}
const selected=page=>page.locator('.story-slide:not(.story-slide-mini)').getAttribute('data-page-id');
const imagePage=page=>page.locator('.canvas-filmstrip [aria-current="page"]').getAttribute('data-page-id');
const state=async page=>JSON.parse(await page.locator('#workbench-session-state').textContent());
async function shiftClick(page,selector,button){await page.keyboard.down('Shift');await page.locator(selector).click({button});await page.keyboard.up('Shift');}
async function openLayout(page){await page.locator('.image-slot[data-stage="layout"][data-page-id="page-1"]').click();await page.locator('.canvas-page-view img').evaluate(img=>img.decode());}

test('page navigation: story view, expanded view, boundaries and editing target share the selected page',async t=>{
  const {page:p}=await setup(t);
  await p.locator('[data-node-id="page-page-1"]').focus();await p.keyboard.press('Enter');
  assert.equal(await selected(p),'page-1');assert.equal(await p.locator('#canvas-review [data-page-nav="previous"]').isDisabled(),true);
  await p.keyboard.press('ArrowRight');assert.equal(await selected(p),'page-2');
  await p.locator('#canvas-view-expand').click();assert.equal(await p.locator('#canvas-view-expand').getAttribute('aria-pressed'),'true');
  await shiftClick(p,'.story-slide:not(.story-slide-mini)','right');assert.equal(await selected(p),'page-3');
  await p.keyboard.press('ArrowRight');assert.equal(await selected(p),'page-3');assert.equal(await p.locator('#canvas-review [data-page-nav="next"]').isDisabled(),true);
  await shiftClick(p,'.story-slide:not(.story-slide-mini)','left');assert.equal(await selected(p),'page-2');
  await p.locator('.story-design-editor > summary').click();await p.getByRole('textbox',{name:'本页设计目的',exact:true}).fill('尚未提交的设计说明');
  await p.keyboard.press('ArrowRight');assert.equal(await selected(p),'page-2');
  await p.locator('.story-slide:not(.story-slide-mini)').focus();await p.keyboard.press('ArrowRight');assert.equal(await selected(p),'page-2');
  await p.locator('#canvas-review [data-page-nav="previous"]').click();assert.equal(await selected(p),'page-2');
  assert.equal(await p.getByRole('textbox',{name:'本页设计目的',exact:true}).inputValue(),'尚未提交的设计说明');
  await p.locator('.story-design-editor > summary').click();await p.locator('#canvas-review [data-page-nav="previous"]').click();assert.equal(await selected(p),'page-1');
  await p.locator('#canvas-review [data-page-nav="next"]').click();await p.locator('#canvas-node-edit').click();
  assert.equal(await p.locator('#edit-node-title').inputValue(),'合成导航页 2');
  await p.keyboard.press('ArrowRight');assert.equal(await p.locator('#edit-node-title').inputValue(),'合成导航页 2');
  assert.equal((await state(p)).submission,null);
});

test('page navigation: layout arrows and Shift clicks work in expanded view without intercepting native controls or context menu',async t=>{
  const {page:p}=await setup(t);await openLayout(p);
  await p.evaluate(()=>{window.navigationMenus=[];document.addEventListener('contextmenu',event=>window.navigationMenus.push({prevented:event.defaultPrevented,target:event.target.id}));});
  await p.keyboard.press('ArrowRight');assert.equal(await imagePage(p),'page-2');
  await p.locator('#canvas-view-expand').click();await shiftClick(p,'.canvas-page-view figure','right');assert.equal(await imagePage(p),'page-3');
  assert.equal(await p.evaluate(()=>window.navigationMenus.at(-1)?.prevented),true);
  assert.equal(await p.locator('#canvas-image-mark').isVisible(),false);
  await p.keyboard.press('ArrowRight');assert.equal(await imagePage(p),'page-3');
  await shiftClick(p,'.canvas-page-view figure','left');assert.equal(await imagePage(p),'page-2');
  assert.equal(await p.locator('#canvas-image-mark').isVisible(),true);
  const menu=await p.locator('.canvas-page-view figure').evaluate(node=>{
    const ordinary=new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2});node.dispatchEvent(ordinary);
    const shifted=new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2,shiftKey:true});node.dispatchEvent(shifted);
    return {ordinary:ordinary.defaultPrevented,shifted:shifted.defaultPrevented};
  });assert.deepEqual(menu,{ordinary:false,shifted:true});
  await p.getByRole('button',{name:'提意见',exact:true}).click();await p.locator('#canvas-review textarea').fill('输入时不应翻页');await p.keyboard.press('ArrowLeft');assert.equal(await imagePage(p),'page-2');
  await p.locator('.canvas-page-view figure').focus();await p.keyboard.press('ArrowLeft');assert.equal(await imagePage(p),'page-2');
  await p.getByRole('button',{name:'返回查看',exact:true}).click();await p.locator('.canvas-page-view figure').focus();await p.keyboard.press('ArrowLeft');assert.equal(await imagePage(p),'page-1');
  for(const width of [390,320]){await p.setViewportSize({width,height:844});assert.equal(await p.locator('#canvas-review').evaluate(n=>n.scrollWidth<=n.clientWidth),true);}
  await p.locator('#canvas-review-close').click();await p.locator('#viewport').focus();const before=await p.locator('#world').getAttribute('style');await p.keyboard.press('ArrowRight');assert.notEqual(await p.locator('#world').getAttribute('style'),before);
});

test('page navigation: enlarged marker preserves per-image notes, does not flip during drags, and skips placeholders',async t=>{
  const {page:p}=await setup(t);await openLayout(p);await p.locator('#canvas-image-mark').click();await p.locator('#mark-content img').evaluate(img=>img.decode());
  await p.locator('#mark-comment').fill('第一页独立说明');await p.keyboard.press('ArrowRight');assert.match(await p.locator('#mark-title').innerText(),/page-1/);
  await p.locator('#mark-stage').focus();await p.keyboard.press('ArrowRight');assert.match(await p.locator('#mark-title').innerText(),/page-2/);assert.equal(await p.locator('#mark-comment').inputValue(),'');
  assert.equal(await p.locator('#mark-page-navigation [data-page-nav="next"]').isDisabled(),true);
  await p.locator('#mark-comment').fill('第二页独立说明');await shiftClick(p,'#mark-content','left');assert.match(await p.locator('#mark-title').innerText(),/page-1/);assert.equal(await p.locator('#mark-comment').inputValue(),'第一页独立说明');
  const bounds=await p.locator('#mark-content').boundingBox();
  await p.keyboard.down('Shift');await p.mouse.move(bounds.x+20,bounds.y+20);await p.mouse.down({button:'right'});await p.mouse.move(bounds.x+100,bounds.y+70,{steps:4});await p.mouse.up({button:'right'});await p.keyboard.up('Shift');
  assert.match(await p.locator('#mark-title').innerText(),/page-1/);assert.equal((await state(p)).drafts['canvas/'+snapshot].marks.length,0);
  await p.mouse.move(bounds.x+20,bounds.y+20);await p.mouse.down();await p.mouse.move(bounds.x+150,bounds.y+100,{steps:4});await p.keyboard.press('ArrowRight');assert.match(await p.locator('#mark-title').innerText(),/page-1/);await p.mouse.up();
  const marks=(await state(p)).drafts['canvas/'+snapshot].marks;assert.equal(marks.length,1);assert.equal(marks[0].page_id,'page-1');assert.equal(marks[0].note,'第一页独立说明');assert.match(marks[0].image_hash,/^[a-f0-9]{64}$/);
  await shiftClick(p,'#mark-content','right');assert.match(await p.locator('#mark-title').innerText(),/page-2/);assert.equal(await p.locator('#mark-comment').inputValue(),'第二页独立说明');
  for(const width of [390,320]){await p.setViewportSize({width,height:844});assert.equal(await p.locator('#mark-dialog').evaluate(n=>n.scrollWidth<=n.clientWidth),true);}
  assert.equal((await state(p)).submission,null);
});
