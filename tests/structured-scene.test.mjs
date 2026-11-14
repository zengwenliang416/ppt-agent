import test from 'node:test';
import assert from 'node:assert/strict';
import { structuredScene, renderStructuredScene } from '../skills/_shared/scripts/structured-scene.mjs';
import { validateStructuredObjects } from '../skills/_shared/scripts/page-visual-plan.mjs';
import { loadImageDecoder } from '../skills/ppt-imagegen/scripts/images-provider.mjs';
import { system } from './fixtures/layout.mjs';

const objects=[
  {id:'input',type:'flow-node',label:'读取源代码',x:80,y:200,width:240,height:90},
  {id:'output',type:'architecture-node',label:'生成迁移方案',x:440,y:200,width:300,height:90},
  {id:'edge',type:'connector',from:'input',to:'output'},
  {id:'metric',type:'metric',label:'处理状态',value:'待人工核验',x:820,y:180,width:360,height:140},
  {id:'table',type:'table',label:'交付检查',columns:['输入','结果'],rows:[['页面方案','可编辑对象'],['原文与引用','逐项保留']],x:80,y:360,width:660,height:180}
];
test('one scene preserves node labels, metric values, table cells and connected geometry',()=>{
  const scene=structuredScene(objects,system);
  assert.deepEqual(scene.shapes.find(s=>s.id==='edge').points,[320,245,440,245]);
  assert.equal(scene.shapes.find(s=>s.id==='edge').end_arrow,'triangle');
  for(const value of ['读取源代码','生成迁移方案','待人工核验','交付检查'])assert(scene.texts.some(t=>t.text===value));
  assert.deepEqual(scene.tables[0].rows,[['输入','结果'],['页面方案','可编辑对象'],['原文与引用','逐项保留']]);
  assert.equal(scene.shapes.filter(s=>s.id.startsWith('table-cell-')).length,0);
  assert(scene.texts.every(t=>t.box.x>=0&&t.box.y+t.box.height<=608));
});
test('object contracts reject dangling connectors, connector chains, ignored style and malformed data',()=>{
  for(const extra of [
    {id:'bad',type:'connector',from:'input',to:'edge'},
    {id:'bad',type:'connector',from:'input',to:'input'},
    {...objects[3],id:'bad',value:undefined},
    {...objects[0],id:'bad',style:{font_size:1}},
    {...objects[4],id:'bad',rows:[['missing-cell']]}
  ])assert.throws(()=>validateStructuredObjects([...objects,extra]));
});
test('downward and reverse connectors retain their actual direction',()=>{
  const a={...objects[0],x:500,y:80,width:180,height:80};
  const b={...objects[1],x:500,y:400,width:180,height:80};
  assert.deepEqual(structuredScene([a,b,objects[2]],system).shapes[0].points,[590,160,590,400]);
  assert.deepEqual(structuredScene([a,b,{...objects[2],from:'output',to:'input'}],system).shapes[0].points,[590,400,590,160]);
  const diagonal=structuredScene([{...a,width:340,height:90,x:470,y:240},{...b,width:300,height:100,x:100,y:380},objects[2]],system).shapes[0];
  assert.deepEqual([diagonal.from_site,diagonal.to_site],[2,0]);
});
test('structured text is rendered at output resolution and overflow is a hard error',{
  skip:!process.env.PPT_AGENT_NODE_MODULES||!process.env.PPT_AGENT_TEST_FONT?'Explicit sharp and font required':false
},async()=>{
  const sharp=loadImageDecoder(process.env.PPT_AGENT_NODE_MODULES),scene=structuredScene(objects,system);
  const small=await renderStructuredScene(scene,sharp,system,process.env.PPT_AGENT_TEST_FONT);
  const large=await renderStructuredScene(scene,sharp,system,process.env.PPT_AGENT_TEST_FONT,3);
  const metadata=await sharp(Buffer.from(large.svg)).metadata();assert.equal(metadata.width,3840);assert.equal(metadata.height,2160);
  assert(large.measured[0].height>small.measured[0].height*2);
  const overflow=structuredScene([{...objects[0],label:'长'.repeat(200)}],system);
  await assert.rejects(renderStructuredScene(overflow,sharp,system,process.env.PPT_AGENT_TEST_FONT),/structured-text-overflow/);
  await assert.rejects(renderStructuredScene({...scene,scene_hash:'0'.repeat(64)},sharp,system,process.env.PPT_AGENT_TEST_FONT),/scene-hash/);
});
