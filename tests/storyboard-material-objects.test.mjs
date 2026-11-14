import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { storyboardScene } from '../skills/_shared/scripts/storyboard-scene.mjs';
import { structuredScene, renderStructuredScene } from '../skills/_shared/scripts/structured-scene.mjs';
import { canvasStoryboard } from '../skills/ppt/scripts/canvas-storyboard.mjs';
import { buildRunWorkbench } from '../skills/ppt/scripts/workbench.mjs';
import { layoutFixture, system } from './fixtures/layout.mjs';
import { readJson } from '../skills/_shared/scripts/run-files.mjs';

const line = {id:'line',type:'chart',label:'折线数据',chart_type:'line',dataset_id:'metrics',category_column:'name',series:[{column:'value'}],x:720,y:120,width:512,height:400};
const bar = {...line,id:'bar',label:'柱状数据',chart_type:'bar'};
const boundTable = {id:'bound-table',type:'table',label:'数据表',dataset_id:'metrics',columns:['name','value'],x:720,y:120,width:512,height:200};
const picture = {id:'photo',type:'picture',label:'真实照片区域',asset_id:'public',x:720,y:120,width:512,height:400};
const table = {id:'table',type:'table',label:'原始文字表格',columns:['名称','数值'],rows:[['零值','0'],['范围','12 m']],x:720,y:120,width:512,height:200};
const formula = {id:'formula',type:'formula',label:'可编辑公式',expression:'距离 = 速度 × 时间',x:720,y:340,width:512,height:160};

test('storyboard projects unbound materials honestly and preserves static table cells and formula text', async () => {
  for (const object of [line,bar,boundTable,picture]) {
    assert.throws(()=>structuredScene([object],system), /binding-required/);
    const scene=storyboardScene([object],system);
    assert.equal(scene.illustrative_only,true);assert.equal(scene.placeholders.length,1);
    assert.deepEqual(scene.shapes[0].box,{x:object.x,y:object.y,width:object.width,height:object.height});
    assert(scene.texts.some(t=>t.text.includes('位置示意 · 待解析')));
    assert.equal(scene.charts.length,0);assert.equal(scene.pictures.length,0);assert.equal(scene.tables.length,0);
    await assert.rejects(renderStructuredScene(scene,null,system,null),/scene-hash/,'UI sketch must fail the production scene seal');
  }
  const scene=storyboardScene([table,formula],system);
  assert.deepEqual(scene.tables[0].rows,[['名称','数值'],['零值','0'],['范围','12 m']]);
  assert.equal(scene.formulas[0].text,formula.expression);assert.deepEqual(scene.placeholders,[]);
});

test('canonical workbench build and browser storyboard support line, bar, dataset table, photo, table and formula designs', {
  skip: !process.env.PPT_AGENT_NODE_MODULES ? 'Explicit browser runtime required' : false,
}, async t => {
  const objects=[[line],[bar],[boundTable],[picture],[table,formula]];
  const c=await layoutFixture(t,pages=>{pages.slice(0,3).forEach(p=>{p.dataset_ids=['metrics'];p.quantitative=true;});pages[3].asset_ids=['public'];},async()=>{},pages=>{
    pages.forEach((page,index)=>{page.visual_plan.structured_objects=objects[index];});
  });
  const narrative=await readJson(c.root,'narrative/narrative-plan.json'),specs=await readJson(c.root,'narrative/page-specs.json');
  const board=canvasStoryboard(narrative,specs);
  assert(board.pages.slice(0,4).every(page=>page.structured_scene.placeholders.length===1));
  const options={node_modules:process.env.PPT_AGENT_NODE_MODULES,font_file:process.env.PPT_AGENT_TEST_FONT,python:process.env.PPT_AGENT_PYTHON};
  const output=await buildRunWorkbench(c.workspace,c.runId,options);
  const {chromium}=createRequire(path.join(options.node_modules,'.storyboard-material-browser.cjs'))('playwright');
  const browser=await chromium.launch({headless:true,channel:process.env.PPT_AGENT_TEST_BROWSER_CHANNEL??'chrome'});t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:1600,height:1000},offline:true}),page=await context.newPage(),errors=[],external=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))external.push(r.url());});
  await page.goto(pathToFileURL(output.output).href);await page.locator('[data-node-id="page-page-1"]').waitFor();
  assert.match(await page.locator('[data-node-id="page-page-1"] .story-object-layer').textContent(),/折线图位置示意 · 待解析数据/);
  await page.locator('#canvas-review-open').click();await page.locator('#canvas-review [data-stage="pages"]').click();
  await page.locator('.story-card[data-story-page="page-1"]').click();
  assert.match(await page.locator('.canvas-storyboard .story-object-layer').textContent(),/折线图位置示意 · 待解析数据/);
  assert.match(await page.locator('.canvas-storyboard > p.story-hint').first().textContent(),/未正式渲染/);
  for (const [id,expected] of [['page-2','柱状图位置示意'],['page-3','数据表位置示意'],['page-4','照片位置示意']]) {
    await page.locator('.story-page-strip button').nth(Number(id.at(-1))-1).click();
    assert((await page.locator('.canvas-storyboard .story-object-layer').textContent()).includes(expected));
  }
  await page.locator('.story-page-strip button').last().click();
  assert.deepEqual(await page.locator('.canvas-storyboard [data-table-id="table"] td').allTextContents(),['零值','0','范围','12 m']);
  assert.equal(await page.locator('.canvas-storyboard [data-text-object-id="formula"]').textContent(),formula.expression);
  assert.equal(await page.locator('#canvas-image-mark').isVisible(),false);
  assert.equal(await page.locator('.canvas-storyboard img').count(),0,'a design sketch must not impersonate a decoded photo');
  if(process.env.PPT_AGENT_MATERIAL_EVIDENCE){const evidence=path.join(process.env.PPT_AGENT_MATERIAL_EVIDENCE,'storyboard-objects');await fs.mkdir(evidence,{recursive:true});await page.screenshot({path:path.join(evidence,'table-and-formula.png')});}
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
});
