import test from 'node:test';
import assert from 'node:assert/strict';
import { validateVisualPlan, visualPlanPrompt } from '../skills/_shared/scripts/page-visual-plan.mjs';

const system={colors:{paper:'#163FD2',ink:'#FFFFFF',accent:'#DFFF42'}};
const design={schema_version:1,intent:'对比闭合与展开',visual_direction:'左右两态，右侧展开主体更大',negative_prompt:['文字','No text, letters or numbers','禁止文字','logo'],structured_objects:[{type:'flow-node',id:'input',label:'输入',x:520,y:550,width:120,height:50}],copy:{title:'展开',conclusion:'展开',body:'说明',caption:'概念示意'},regions:[
 {region_id:'title',role:'title',x:64,y:50,width:400,height:80,description:'标题区',content_refs:['title','conclusion']},
 {region_id:'body',role:'body',x:64,y:160,width:300,height:180,description:'正文区',content_refs:['body']},
 {region_id:'visual',role:'visual',x:500,y:60,width:700,height:450,description:'左右两态折叠设备图解',content_refs:[]},
 {region_id:'caption',role:'source',x:64,y:560,width:500,height:24,description:'图注区',content_refs:['caption']}
]};
test('page visual plans validate geometry and produce page-specific prompts',()=>{validateVisualPlan(design,'展开');const prompt=visualPlanPrompt(design,system,{name:'几何海报',imagery:'二维图解',allowed:[],forbidden:[]});assert.match(prompt,/左右两态/);assert.match(prompt,/500/);assert.match(prompt,/finished 16:9 presentation page/);assert.match(prompt,/说明/);assert.doesNotMatch(prompt,/Do not generate any text/);assert.doesNotMatch(prompt,/exclusions[^\n]*文字/);assert.doesNotMatch(prompt,/No text, letters or numbers/);});
test('page visual plans reject overlap and missing visual regions',()=>{assert.throws(()=>validateVisualPlan({...design,regions:design.regions.map(r=>r.region_id==='visual'?{...r,x:100,y:100}:r)},'展开'),/overlap/);assert.throws(()=>validateVisualPlan({...design,regions:design.regions.filter(r=>r.role!=='visual')},'展开'),/visual/);});

test('fixed reference font settings are not promoted into final approved style rules',()=>{
 const prompt=visualPlanPrompt(design,system,{name:'海报',system:{font_family:'ReferenceFontOnly',font_sizes:{title:40}},composition:'大标题'});
 assert(!prompt.includes('ReferenceFontOnly'));assert(prompt.includes('大标题'));
});
