import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { setup } from './fixtures/material.mjs';
import { layoutFixture } from './fixtures/layout.mjs';
import { buildMaterialPack } from '../skills/ppt-content/scripts/material-pack.mjs';
import { saveNarrative } from '../skills/ppt-content/scripts/narrative.mjs';
import { editSourceDisplay } from '../skills/ppt/scripts/canvas-page-design.mjs';
import { workbenchSnapshot } from '../skills/ppt/scripts/workbench-model.mjs';
import { canvasStoryboard } from '../skills/ppt/scripts/canvas-storyboard.mjs';
import { canvasReview, approveCanvasReview } from '../skills/ppt/scripts/canvas-review.mjs';
import { materialIdentity, applyMaterial, readMaterialState, captureMaterial } from '../skills/ppt/scripts/workbench-material.mjs';
import { renderWorkbench } from '../skills/_shared/scripts/render-workbench.mjs';
import { buildRunWorkbench } from '../skills/ppt/scripts/workbench.mjs';
import { hash, readJson } from '../skills/_shared/scripts/run-files.mjs';

const annotations = { copy: { caption: { kind: 'mixed', visible_text: '单位：次' } } };
function design(conclusion) {
  return {schema_version:1,intent:'Synthetic display fixture',visual_direction:'Quiet visual',negative_prompt:[],structured_objects:[],
    copy:{title:conclusion,conclusion,caption:'单位：次；来源：合成参考资料'},regions:[
      {region_id:'heading',role:'title',x:48,y:40,width:600,height:60,description:'Title',content_refs:['title']},
      {region_id:'body',role:'conclusion',x:48,y:120,width:600,height:80,description:'Conclusion',content_refs:['conclusion']},
      {region_id:'visual',role:'visual',x:720,y:88,width:500,height:450,description:'Visual',content_refs:[]},
      {region_id:'source',role:'source',x:48,y:610,width:1000,height:25,description:'Source note',content_refs:['caption']}]};
}
async function unlocked(t, amend = () => {}) {
  const c=await setup(t);c.root=await fs.realpath(c.root);await buildMaterialPack(c.workspace,c.runId,c.input);
  const plan={candidate_id:'main',framework:'pyramid',rationale:'Synthetic test',core_message:'Synthetic',sections:[{section_id:'main',title:'main'}],
    pages:['setup','climax','resolution','action'].map((role,i)=>({page_id:'p'+i,section_id:'main',role,conclusion:'Conclusion '+i,seconds:60,module_ids:['core'],visual_plan:design('Conclusion '+i)}))};
  amend(plan);
  await saveNarrative(c.workspace,c.runId,{candidates:[plan],selected_candidate_id:'main'});return c;
}
const planOf=c=>readJson(c.root,'narrative/narrative-plan.json');
const allAnnotations=plan=>Object.fromEntries(plan.pages.map(p=>[p.page_id,annotations]));
async function materialFile(c,input) {
  const operation={schema_version:1,run_id:c.runId,base_snapshot_hash:(await workbenchSnapshot(c.workspace,c.runId)).snapshot_hash,
    actor:'user',submitted_at:new Date().toISOString(),type:'edit-source-display',input};
  const file=path.join(c.workspace,crypto.randomUUID()+'.json');
  await fs.writeFile(file,JSON.stringify({schema_version:1,material_id:materialIdentity(await fs.realpath(c.root)),run_id:c.runId,updated_at:new Date().toISOString(),drafts:{},submission:{id:crypto.randomUUID(),operation}}));return file;
}

test('source display: offline submission updates every page, retains evidence text, changes hashes and rejects stale replay',async t=>{
  const c=await unlocked(t),before=await planOf(c);
  await assert.rejects(editSourceDisplay(c.workspace,c.runId,{before_hash:hash(before),source_display:'hide'}));
  assert.deepEqual(await planOf(c),before);
  const file=await materialFile(c,{before_hash:hash(before),source_display:'hide',annotations:allAnnotations(before)});
  const result=await applyMaterial(c.workspace,c.runId,file);assert.equal(result.status,'material-applied');assert.equal(result.result.approvals_written,0);
  const after=await planOf(c);assert.notEqual(hash(after),hash(before));
  for(const page of after.pages){assert.equal(page.visual_plan.source_display,'hide');assert.equal(page.visual_plan.copy.caption,'单位：次；来源：合成参考资料');assert.deepEqual(page.visual_plan.source_annotations,annotations);}
  const board=canvasStoryboard(after,null,null);assert.equal(board.pages[0].copy.caption,'单位：次');assert.equal(board.pages[0].design.copy.caption,before.pages[0].visual_plan.copy.caption);assert(!board.pages[0].prompt.includes('合成参考资料'));
  assert.equal((await applyMaterial(c.workspace,c.runId,file)).status,'already-applied');
  await assert.rejects(editSourceDisplay(c.workspace,c.runId,{before_hash:hash(before),source_display:'show'}),/stale-source-display/);
  const staleFile=await materialFile(c,{before_hash:hash(after),source_display:'hide'});
  await editSourceDisplay(c.workspace,c.runId,{before_hash:hash(after),source_display:'show'});
  await assert.rejects(applyMaterial(c.workspace,c.runId,staleFile),/stale-workbench-operation/);
  const restored=await planOf(c);assert.deepEqual(restored.pages[0].visual_plan.source_annotations,annotations);
  assert.equal(canvasStoryboard(restored,null,null).pages[0].copy.caption,before.pages[0].visual_plan.copy.caption);
  await assert.rejects(fs.stat(path.join(c.root,'narrative/narrative-lock.json')),{code:'ENOENT'});
});

test('source display: approved narrative yields a reviewable revision and only explicit confirmation reopens approval',async t=>{
  const c=await layoutFixture(t,()=>{},async()=>{},pages=>{for(const page of pages){page.copy.caption='来源：合成参考资料';page.layout.regions.push({region_id:'source',role:'source',weight:1,content_refs:['caption']});page.visual_plan.copy.caption=page.copy.caption;page.visual_plan.regions.push({region_id:'source',role:'source',x:48,y:610,width:1000,height:25,description:'Source',content_refs:['caption']});}});
  const before=await planOf(c),lock=await readJson(c.root,'narrative/narrative-lock.json'),pagesLock=await readJson(c.root,'narrative/page-spec-lock.json');
  const sourceAnnotations=Object.fromEntries(before.pages.map(p=>[p.page_id,{copy:{caption:{kind:'source'}}}]));
  const result=await applyMaterial(c.workspace,c.runId,await materialFile(c,{before_hash:hash(before),source_display:'hide',annotations:sourceAnnotations}));
  assert.equal(result.result.status,'revision-preview-ready');assert.equal(result.result.approvals_written,0);
  assert.deepEqual(await planOf(c),before);assert.deepEqual(await readJson(c.root,'narrative/narrative-lock.json'),lock);assert.deepEqual(await readJson(c.root,'narrative/page-spec-lock.json'),pagesLock);
  const proposal=await readJson(c.root,'narrative/revision-review.json');assert.equal(proposal.request.operation.type,'set-source-display');assert.equal(proposal.review.impact.changed_page_ids.length,before.pages.length);
  const view=await canvasReview(c.workspace,c.runId,'narrative-revision');
  await approveCanvasReview(c.workspace,c.runId,{stage:view.stage,content_hash:view.content_hash,decision:'approve',checks:Object.fromEntries(view.checks.map(c=>[c.id,true])),accepted:view.accept.map(a=>a.id),choice:view.revision.review_hash,note:'Synthetic revision confirmation; no real artwork approval'});
  assert.equal(await readJson(c.root,'narrative/narrative-lock.json'),null);assert.equal(await readJson(c.root,'narrative/page-spec-lock.json'),null);
  assert((await planOf(c)).pages.every(p=>p.visual_plan.source_display==='hide'));
  const historical=await readJson(c.root,'narrative/history/plan-'+hash(before)+'.json');assert.deepEqual(historical,before);
});

test('source display: offline workbench persists semantic drafts and queues a narrative-scoped operation without approval',async t=>{
  const {createRequire}=await import('node:module'),{pathToFileURL}=await import('node:url'),os=await import('node:os');
  const modules=process.env.PPT_AGENT_NODE_MODULES??path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules');
  const {chromium}=createRequire(path.join(modules,'.source-display-browser.cjs'))('playwright');
  const {buildRunWorkbench}=await import('../skills/ppt/scripts/workbench.mjs');
  const c=await unlocked(t),before=await planOf(c),built=await buildRunWorkbench(c.workspace,c.runId);
  const browser=await chromium.launch({headless:true,channel:'chrome'});t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:1280,height:1000},offline:true}),page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));await page.goto(pathToFileURL(built.output).href);
  const open=async()=>{await page.locator('#canvas-review-open').click();await page.locator('.canvas-review-nav [data-stage="narrative"]').click();};
  await open();await page.getByLabel('整套来源显示方式').selectOption('hide');
  await page.getByRole('button',{name:'保存整套来源显示',exact:true}).click();
  assert.match(await page.locator('.story-source-display [role="status"]').textContent(),/图注尚未分类/);
  assert.equal(JSON.parse(await page.locator('#workbench-session-state').textContent()).submission,null);
  for(const [index,p] of before.pages.entries()){
    const details=page.locator('[data-source-page="'+p.page_id+'"]');if(await details.getAttribute('open')===null)await details.locator('summary').first().click();
    const kind=page.getByLabel('第 '+(index+1)+' 页 图注内容类型'),visible=page.getByLabel('第 '+(index+1)+' 页 图注保留文字');
    assert.equal(await kind.inputValue(),'');assert.equal(await visible.isVisible(),false);
    await kind.selectOption('mixed');await visible.fill('单位：次');
  }
  await page.reload();await open();assert.equal(await page.getByLabel('整套来源显示方式').inputValue(),'hide');
  for(const [index,p] of before.pages.entries()){
    assert.equal(await page.getByLabel('第 '+(index+1)+' 页 图注内容类型').inputValue(),'mixed');
    assert.equal(await page.getByLabel('第 '+(index+1)+' 页 图注保留文字').inputValue(),'单位：次');
  }
  assert.equal(await page.getByRole('textbox',{name:/JSON/}).count(),0);
  await page.getByRole('button',{name:'保存整套来源显示',exact:true}).click();
  const state=JSON.parse(await page.locator('#workbench-session-state').textContent());
  assert.equal(state.submission.operation.type,'edit-source-display');assert.equal(state.submission.operation.input.source_display,'hide');assert.equal(state.submission.operation.input.before_hash,hash(before));assert.deepEqual(state.submission.operation.input.annotations,allAnnotations(before));
  assert.deepEqual(await planOf(c),before);assert.deepEqual(errors,[]);
});

const embeddedModel = html => JSON.parse(html.match(/<script id="workbench-data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
function projectionCases(plan) {
  for (const [index, page] of plan.pages.entries()) {
    const d = page.visual_plan;
    d.source_display = index % 2 ? 'hide' : 'show';
    d.copy.caption = index < 2 ? '单位：次；截止2024-12-31；来源：合成参考资料' : '来源：合成参考资料';
    d.source_annotations = {copy:{caption:index < 2 ? {kind:'mixed',visible_text:'单位：次；截止2024-12-31'} : {kind:'source'}},
      objects:{'source-list':{kind:'source'}},table_columns:{table:[2]}};
    d.structured_objects = [
      {id:'table',type:'table',label:'口径比较',columns:['值','口径','出处'],rows:[['72','累计飞行','合成参考资料']],x:48,y:330,width:700,height:160},
      {id:'source-list',type:'flow-node',label:'合成来源对象',x:780,y:330,width:400,height:160},
      {id:'source-edge',type:'connector',from:'source-list',to:'table'}];
  }
}
function checkProjection(model, canonical) {
  const pages = model.chapters.flatMap(c=>c.pages);
  for (const [index, page] of pages.entries()) {
    const original = canonical.pages[index].visual_plan, shown = original.source_display === 'show';
    assert.equal(page.visual_plan.source_display, original.source_display);
    assert.equal(page.visual_plan.copy.caption, shown ? original.copy.caption : index < 2 ? '单位：次；截止2024-12-31' : undefined);
    assert.equal(page.visual_plan.structured_objects.some(o=>o.id==='source-list'), shown);
    assert.equal(page.visual_plan.structured_objects.some(o=>o.id==='source-edge'), shown);
    assert.deepEqual(page.visual_plan.structured_objects[0].columns, shown ? ['值','口径','出处'] : ['值','口径']);
    assert.deepEqual(page.structured_scene.tables[0].rows[1], shown ? ['72','累计飞行','合成参考资料'] : ['72','累计飞行']);
    assert.equal(page.structured_scene.texts.some(o=>o.text==='合成来源对象'), shown);
    assert.equal(page.visual_plan.regions.some(r=>r.content_refs.includes('caption')),shown || index < 2);
    assert.equal(Object.hasOwn(page.visual_plan,'source_annotations'),false);
  }
}

test('source display: canonical snapshot validates before projection across render and real material build',async t=>{
  const c=await unlocked(t,projectionCases),before=await planOf(c),snapshot=await workbenchSnapshot(c.workspace,c.runId);
  assert.deepEqual(snapshot.model.chapters[0].pages.map(p=>p.visual_plan),before.pages.map(p=>p.visual_plan));
  const input=structuredClone(snapshot.model);
  checkProjection(embeddedModel(await renderWorkbench(snapshot.model)),before);
  assert.deepEqual(snapshot.model,input);
  const invalid=structuredClone(input);delete invalid.chapters[0].pages[1].visual_plan.source_annotations;
  await assert.rejects(renderWorkbench(invalid),/source-semantics-required:caption/);
  snapshot.model.chapters[0].pages[1].visual_plan.copy.caption='local model mutation';
  assert.deepEqual(snapshot.narrative,before);
  const built=await buildRunWorkbench(c.workspace,c.runId),model=embeddedModel(await fs.readFile(built.output,'utf8'));
  checkProjection(model,before);
  const board=model.material.reviews.narrative.storyboard;
  assert.deepEqual(board.pages.map(p=>p.design),before.pages.map(p=>p.visual_plan));
  assert.equal(board.pages[1].copy.caption,'单位：次；截止2024-12-31');
  assert(!board.pages[1].prompt.includes('合成参考资料'));
  assert.equal(board.pages[3].copy.caption,undefined);
  assert(model.sources.length>0);
  assert.deepEqual(await planOf(c),before);
  assert.equal(built.approvals_written,0);assert.equal(built.provider_requests,0);
  await assert.rejects(fs.stat(path.join(c.root,'narrative/narrative-lock.json')),{code:'ENOENT'});
});

test('source display: page-spec-backed hidden canonical designs build without revalidating their projections',async t=>{
  const c=await layoutFixture(t,()=>{},async()=>{},pages=>{
    for(const p of pages){const d=p.visual_plan;d.copy.caption='事实截止2024-12-31；来源：合成参考资料';
      p.copy.caption=d.copy.caption;d.source_display='hide';d.source_annotations={copy:{caption:{kind:'mixed',visible_text:'事实截止2024-12-31'}}};
      d.regions.push({region_id:'source',role:'source',x:48,y:610,width:1000,height:25,description:'Source',content_refs:['caption']});
      p.layout.regions.push({region_id:'source',role:'source',weight:1,content_refs:['caption']});}
  });
  const specs=await readJson(c.root,'narrative/page-specs.json'),lock=await readJson(c.root,'narrative/page-spec-lock.json');
  const snapshot=await workbenchSnapshot(c.workspace,c.runId);
  assert.deepEqual(snapshot.model.chapters.flatMap(c=>c.pages).map(p=>p.visual_plan),specs.pages.map(p=>p.visual_plan));
  const built=await buildRunWorkbench(c.workspace,c.runId),model=embeddedModel(await fs.readFile(built.output,'utf8'));
  assert(model.chapters.flatMap(c=>c.pages).every(p=>p.visual_plan.copy.caption==='事实截止2024-12-31'));
  assert.deepEqual(await readJson(c.root,'narrative/page-specs.json'),specs);
  assert.deepEqual(await readJson(c.root,'narrative/page-spec-lock.json'),lock);
});


test('source display: hidden workbench keeps semantic forms, portable drafts and applied receipt through offline round trip',async t=>{
  const {createRequire}=await import('node:module'),{pathToFileURL}=await import('node:url'),os=await import('node:os');
  const modules=process.env.PPT_AGENT_NODE_MODULES??path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules');
  const {chromium}=createRequire(path.join(modules,'.projection-browser.cjs'))('playwright');
  const c=await unlocked(t,projectionCases),before=await planOf(c),built=await buildRunWorkbench(c.workspace,c.runId);
  const browser=await chromium.launch({headless:true,channel:'chrome'});t.after(()=>browser.close());
  const context=await browser.newContext({offline:true}),page=await context.newPage(),errors=[],network=[];
  page.on('pageerror',error=>errors.push(error.message));page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url());});
  await page.goto(pathToFileURL(built.output).href);
  assert.equal(await page.locator('[data-node-id="page-p1"] [data-object-id="source-list"]').count(),0);
  assert.equal(await page.locator('[data-node-id="page-p0"] [data-object-id="source-list"]').count(),1);
  const open=async tab=>{await tab.locator('#canvas-review-open').click();await tab.locator('.canvas-review-nav [data-stage="narrative"]').click();};
  await open(page);
  assert.equal(await page.getByLabel('第 2 页 图注内容类型').inputValue(),'mixed');
  assert.equal(await page.getByLabel('第 2 页 图注保留文字').inputValue(),'单位：次；截止2024-12-31');
  assert.equal(await page.getByLabel('第 4 页 图注内容类型').inputValue(),'source');
  assert.equal(await page.getByLabel('第 2 页 合成来源对象对象用途').inputValue(),'source');
  assert.equal(await page.getByLabel('第 2 页 口径比较 来源列 出处').isChecked(),true);
  await page.getByLabel('整套来源显示方式').selectOption('hide');
  await page.locator('[data-source-page="p1"] > summary').click();
  await page.getByLabel('第 2 页 图注保留文字').fill('单位：次；截止2024-12-31；合成草稿');
  await page.locator('#canvas-review-close').click();
  const download=page.waitForEvent('download');await page.locator('#material-save').click();
  const draftFile=path.join(c.workspace,'portable-draft.html');await (await download).saveAs(draftFile);
  const draft=await readMaterialState(draftFile,c.root,c.runId);assert.equal(draft.submission,null);
  const clean=await browser.newContext({offline:true}),portable=await clean.newPage();
  portable.on('pageerror',error=>errors.push(error.message));
  await portable.goto(pathToFileURL(draftFile).href);await open(portable);
  assert.equal(await portable.getByLabel('第 2 页 图注保留文字').inputValue(),'单位：次；截止2024-12-31；合成草稿');
  assert.equal(await portable.getByLabel('第 2 页 口径比较 来源列 出处').isChecked(),true);
  await portable.getByRole('button',{name:'保存整套来源显示',exact:true}).click();
  await portable.locator('#canvas-review-close').click();
  const submitted=portable.waitForEvent('download');await portable.locator('#material-save').click();
  const file=path.join(c.workspace,'portable-submission.html');await (await submitted).saveAs(file);
  const state=await readMaterialState(file,c.root,c.runId);assert.equal(state.submission.operation.type,'edit-source-display');
  assert.deepEqual(await planOf(c),before);
  await captureMaterial(c.workspace,c.runId,file);
  assert.equal((await applyMaterial(c.workspace,c.runId,file)).status,'material-applied');
  const after=await planOf(c);assert(after.pages.every(p=>p.visual_plan.source_display==='hide'));
  assert.deepEqual(after.pages.map(p=>p.visual_plan.copy),before.pages.map(p=>p.visual_plan.copy));
  const restored=await buildRunWorkbench(c.workspace,c.runId),model=embeddedModel(await fs.readFile(restored.output,'utf8'));
  assert.equal(model.chapters[0].pages[1].visual_plan.copy.caption,'单位：次；截止2024-12-31；合成草稿');
  assert.equal(model.runtime.narrative_locked,false);
  const receipt=await readJson(c.root,'workbench/material-receipts/'+state.submission.id+'.json');
  assert.equal(receipt.status,'applied');assert.deepEqual(receipt.operation,state.submission.operation);
  assert.equal((await applyMaterial(c.workspace,c.runId,file)).status,'already-applied');
  await portable.goto(pathToFileURL(restored.output).href);
  assert.equal(await portable.locator('[data-node-id="page-p0"] [data-object-id="source-list"]').count(),0);
  assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
});
