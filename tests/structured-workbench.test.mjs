import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { renderWorkbench } from '../skills/_shared/scripts/render-workbench.mjs';
import { system } from './fixtures/layout.mjs';

test('offline workbench displays shared diagram arrows and values at desktop, mobile and 320px',{
  skip:!process.env.PPT_AGENT_NODE_MODULES?'Explicit browser runtime required':false
},async t=>{
  const require=createRequire(path.join(process.env.PPT_AGENT_NODE_MODULES,'.ppt-structured-browser.cjs'));
  const {chromium}=require('playwright'),browser=await chromium.launch({headless:true,channel:process.env.PPT_AGENT_TEST_BROWSER_CHANNEL??'chrome'});
  t.after(()=>browser.close());
  const output=await fs.mkdtemp(path.join(os.tmpdir(),'ppt-structured-ui-'));
  const model=JSON.parse(await fs.readFile(new URL('../skills/_shared/assets/workbench-example.json',import.meta.url)));
  const page=model.chapters[0].pages[0];page.title='从需求到可编辑交付';
  page.visual_plan={schema_version:1,intent:'核对流程结构完整保留',visual_direction:'Quiet neutral background',negative_prompt:['text'],
    copy:{title:page.title,conclusion:'结构、连线和文字保持一致'},regions:[
      {region_id:'title',role:'title',x:64,y:60,width:1152,height:70,description:'标题',content_refs:['title']},
      {region_id:'conclusion',role:'conclusion',x:64,y:145,width:1152,height:50,description:'结论',content_refs:['conclusion']},
      {region_id:'visual',role:'visual',x:64,y:220,width:1152,height:360,description:'流程结构',content_refs:[]}
    ],structured_objects:[
      {id:'read',type:'flow-node',label:'读取源代码',x:80,y:270,width:260,height:100},
      {id:'design',type:'architecture-node',label:'生成迁移方案',x:460,y:270,width:300,height:100},
      {id:'edge',type:'connector',from:'read',to:'design'},
      {id:'metric',type:'metric',label:'验证状态',value:'待人工确认',x:840,y:250,width:350,height:150}
    ]};page.layout_system=system;
  await fs.writeFile(path.join(output,'index.html'),await renderWorkbench(model));
  const tab=await browser.newPage(),errors=[],remote=[];tab.on('pageerror',e=>errors.push(e.message));tab.on('request',r=>{if(/^https?:/.test(r.url()))remote.push(r.url());});
  await tab.goto(pathToFileURL(path.join(output,'index.html')).href);
  for(const width of [1600,390,320]){
    await tab.setViewportSize({width,height:width===1600?1000:844});await tab.keyboard.press('f');
    assert.equal(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    const card=tab.locator('[data-node-id="page-'+page.id+'"]');
    assert.equal(await card.locator('[data-object-id="edge"]').getAttribute('x1'),'340');
    assert.equal(await card.locator('[data-object-id="edge"]').getAttribute('x2'),'460');
    assert.equal(await card.getByText('待人工确认',{exact:true}).count(),1);
    await tab.screenshot({path:path.join(output,'viewport-'+width+'.png')});
  }
  await tab.locator('[data-node-id="page-'+page.id+'"]').focus();await tab.keyboard.press('Enter');
  assert.equal(await tab.locator('#edit-dialog').isVisible(),true);
  assert.equal(await tab.locator('#edit-node-title').inputValue(),page.title);
  await tab.keyboard.press('Escape');assert.equal(await tab.locator('#edit-dialog').isVisible(),false);
  assert.deepEqual(errors,[]);assert.deepEqual(remote,[]);
  console.log(JSON.stringify({structured_browser:true,viewports:[1600,390,320],errors,remote_requests:remote,screenshots:output}));
});
