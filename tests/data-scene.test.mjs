import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { hash } from '../skills/_shared/scripts/run-files.mjs';
import { pageStructuredScene, assertSceneMaterialCoverage } from '../skills/_shared/scripts/page-data-scene.mjs';
import { renderStructuredScene } from '../skills/_shared/scripts/structured-scene.mjs';
import { renderFinalLayers } from '../skills/ppt-imagegen/scripts/final-compose.mjs';
import { system, layoutFixture } from './fixtures/layout.mjs';
import { createDataSceneFixture } from './fixtures/data-scene.mjs';
import { prepareLayoutCalibration, renderPage, runtime } from '../skills/ppt-imagegen/scripts/layout-preview.mjs';
import { planLayoutVisual } from '../skills/ppt-imagegen/scripts/layout-visual.mjs';

const runtimeRequired={skip:!process.env.PPT_AGENT_NODE_MODULES||!process.env.PPT_AGENT_TEST_FONT?'Explicit sharp and font required':false};
async function dataSceneFixture(t){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'ppt-data-scene-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  return createDataSceneFixture(root);
}

test('explicit dataset bindings preserve zero, missing values and column units through preview and final 4K',runtimeRequired,async t=>{
  const c=await dataSceneFixture(t),{scene,issues}=await pageStructuredScene(c.ctx,c.page,system,c.rt);
  assert.deepEqual(issues,[]);assert.deepEqual(scene.charts.map(x=>x.type),['line','bar']);
  assert.deepEqual(scene.charts[0].series[0].values,[0,12,null,24]);assert.equal(scene.charts[0].value_axis.min,0);
  assert.equal(scene.charts[0].value_axis.title,'距离 (m)');assert.deepEqual(scene.tables[0].rows,[['样本','距离 (m)'],['A','0'],['B','12'],['D','24']]);
  assert.equal(scene.shapes.some(s=>s.id.startsWith('values-cell')),false);assert.equal(scene.pictures.length,1);assert.deepEqual(scene.pictures[0].source_dimensions,{width:400,height:300});
  assert.equal(scene.pictures[0].upscaled_at_4k,true);assert.equal(scene.formulas[0].text,'均值 = (0 + 12 + 24) / 3 = 12 m');
  const preview=await renderStructuredScene(scene,c.rt.sharp,system,c.rt.font_file,1,{root:c.ctx.root});
  assert.equal((await c.rt.sharp(Buffer.from(preview.svg)).metadata()).width,1280);assert(preview.measured.every(x=>!x.overflow));
  const recipe={canvas:{width:1280,height:720},regions:[],dataset_ids:c.page.dataset_ids,asset_ids:c.page.asset_ids,structured_scene:scene,text_layers:[{id:'citations',text:'来源 [s]',font_size:16,box:{x:48,y:630,width:1184,height:40},overflow:false}]};
  assertSceneMaterialCoverage(recipe);
  const visual=await c.rt.sharp({create:{width:3840,height:2160,channels:3,background:system.colors.paper}}).png().toBuffer();
  const final=await renderFinalLayers(visual,recipe,system,.9,c.rt.sharp,c.rt.font_file,{root:c.ctx.root});
  const meta=await c.rt.sharp(final.files.composite).metadata();assert.equal(meta.width,3840);assert.equal(meta.height,2160);
  if(process.env.PPT_AGENT_DATA_EVIDENCE){await fs.mkdir(process.env.PPT_AGENT_DATA_EVIDENCE,{recursive:true});await fs.writeFile(path.join(process.env.PPT_AGENT_DATA_EVIDENCE,'scene.json'),JSON.stringify(scene,null,2));await fs.writeFile(path.join(process.env.PPT_AGENT_DATA_EVIDENCE,'preview.png'),await c.rt.sharp(Buffer.from(preview.svg)).png().toBuffer());await fs.writeFile(path.join(process.env.PPT_AGENT_DATA_EVIDENCE,'final.png'),final.files.composite);}
});

test('unbound, mixed-unit, changed-data and changed-photo inputs cannot become renderable scenes',runtimeRequired,async t=>{
  const c=await dataSceneFixture(t);
  const missing=await pageStructuredScene(c.ctx,{...c.page,visual_plan:{structured_objects:[]}},system,c.rt);
  assert.deepEqual(missing.issues,['dataset-binding-required:measures','asset-binding-required:photo']);
  assert.throws(()=>assertSceneMaterialCoverage({...c.page,structured_scene:missing.scene}),/dataset-binding-required/);
  const mixed=structuredClone(c.page);mixed.visual_plan.structured_objects[0].series.push({column:'duration',label:'时间'});
  await assert.rejects(pageStructuredScene(c.ctx,mixed,system,c.rt),/chart-series-unit-mismatch/);
  const strings=structuredClone(c.ctx);strings.pack.datasets[0].rows[0].distance='0';strings.pack.datasets[0].output_hash=hash(strings.pack.datasets[0].rows);
  await assert.rejects(pageStructuredScene(strings,c.page,system,c.rt),/chart-numeric-values-required/);
  const changed=structuredClone(c.ctx);changed.pack.datasets[0].rows[0].distance=1;
  await assert.rejects(pageStructuredScene(changed,c.page,system,c.rt),/structured-dataset-changed/);
  await fs.writeFile(path.join(c.ctx.root,c.source_file),'changed');
  await assert.rejects(pageStructuredScene(c.ctx,c.page,system,c.rt),/picture-source-changed/);
});

test('explicit metric references verify actual values without treating a dataset ID as a chart specification',runtimeRequired,async t=>{
  const c=await dataSceneFixture(t),metric={id:'zero',type:'metric',label:'保留零值',value:'0 m',data_ref:{dataset_id:'measures',row_index:0,column:'distance'},x:40,y:100,width:300,height:120};
  const page={dataset_ids:['measures'],asset_ids:[],quantitative:true,visual_plan:{structured_objects:[metric]}};
  const result=await pageStructuredScene(c.ctx,page,system,c.rt);assert.deepEqual(result.issues,[]);assertSceneMaterialCoverage({...page,structured_scene:result.scene});
  await assert.rejects(pageStructuredScene(c.ctx,{...page,visual_plan:{structured_objects:[{...metric,value:'1 m'}]}},system,c.rt),/metric-value-does-not-match-dataset/);
});

test('unbound data and assets stop visual planning before any Provider request or authorization artifact',runtimeRequired,async t=>{
  const c=await layoutFixture(t,pages=>{pages[0].dataset_ids=['metrics'];pages[0].quantitative=true;pages[1].asset_ids=['public'];});
  const options={font_file:process.env.PPT_AGENT_TEST_FONT,node_modules:process.env.PPT_AGENT_NODE_MODULES,fixture:true};
  const prepared=await prepareLayoutCalibration(c.workspace,c.runId,system,options);
  let calls=0;t.mock.method(globalThis,'fetch',async()=>{calls++;throw new Error('provider-must-not-be-called');});
  for(const [page_id,error] of [['page-1',/dataset-binding-required/],['page-2',/asset-binding-required/]]){
    assert(prepared.calibration.page_ids.includes(page_id));
    await assert.rejects(planLayoutVisual(c.workspace,c.runId,{page_id,attempt_id:'unbound-must-not-execute',visual_direction:'Synthetic quiet background',max_cost:1,provider:{base_url:'http://127.0.0.1:9/v1'}},options),error);
  }
  assert.equal(calls,0);
  await assert.rejects(fs.stat(path.join(c.root,'imagegen/layout/visual-jobs')),{code:'ENOENT'});
});

test('Flow05 page recipe passes all bound materials unchanged into Flow06 final layers',runtimeRequired,async t=>{
  const c=await dataSceneFixture(t),page=structuredClone(c.page);
  page.page_id='bound-data';page.claim_ids=['c'];page.conflicting_claim_ids=[];
  page.copy={title:'数据与照片测试',conclusion:'零值、空值与单位均保留'};
  for(const object of page.visual_plan.structured_objects){if(object.type==='chart'){object.y=170;object.height=260;}else{object.y=450;object.height=150;}if(object.type==='table')object.row_indices=[0,3];}
  page.visual_plan={...page.visual_plan,schema_version:1,intent:'Synthetic integration evidence',visual_direction:'A quiet synthetic background',negative_prompt:['text'],copy:page.copy,regions:[
    {region_id:'title',role:'title',x:40,y:52,width:1180,height:60,description:'标题',content_refs:['title']},
    {region_id:'conclusion',role:'conclusion',x:40,y:116,width:1180,height:42,description:'结论',content_refs:['conclusion']},
    {region_id:'visual',role:'visual',x:40,y:170,width:1180,height:438,description:'精确数据与本地照片',content_refs:[]}
  ]};
  c.ctx.claims=[{claim_id:'c',supporting:['s'],contradicting:[]}];c.ctx.sources=[{source_id:'s',title:'合成测试数据来源',location:'synthetic:test-only',publisher:'测试'}];
  const rt=await runtime({font_file:c.rt.font_file,node_modules:process.env.PPT_AGENT_NODE_MODULES});
  const prepared=await renderPage(c.ctx,page,system,rt);
  assert.deepEqual(prepared.recipe.issues,['visual-layer-placeholder','style-and-font-coverage-review-required']);
  assert.equal(prepared.recipe.structured_scene.charts.length,2);assert.equal(prepared.recipe.structured_scene.pictures.length,1);
  assert.deepEqual(prepared.recipe.source_evidence[0].dataset_ids,['measures']);
  const visual=await rt.sharp({create:{width:3840,height:2160,channels:3,background:system.colors.paper}}).png().toBuffer();
  const composed=await renderFinalLayers(visual,prepared.recipe,system,.9,rt.sharp,rt.font_file,{root:c.ctx.root});
  const decoded=await rt.sharp(composed.files.composite).metadata();assert.equal(decoded.width,3840);assert.equal(decoded.height,2160);
  assert.deepEqual(composed.measured.map(l=>l.id),['title','conclusion','citations']);
});
