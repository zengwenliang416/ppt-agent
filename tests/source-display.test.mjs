import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceDisplay, displayedDesign, displayedScene } from '../skills/_shared/scripts/source-display.mjs';
import { validateVisualPlan } from '../skills/_shared/scripts/page-visual-plan.mjs';
import { structuredScene } from '../skills/_shared/scripts/structured-scene.mjs';
import { renderPage, runtime } from '../skills/ppt-imagegen/scripts/layout-preview.mjs';
import { fullPageContent, fullPagePrompt } from '../skills/_shared/scripts/full-page-contract.mjs';
import { renderFinalLayers } from '../skills/ppt-imagegen/scripts/final-compose.mjs';
import { extractContentOverlay } from '../skills/ppt-imagegen/scripts/layout-compose.mjs';
import { system } from './fixtures/layout.mjs';
const design = () => ({schema_version:1,intent:'Explain measurement limits',visual_direction:'Clean scientific page',negative_prompt:[],
 copy:{title:'测试页面',conclusion:'比较不同口径',body:'样本量 n=72；距离 17.0 km',caption:'概念示意；截止 2024-12-31；来源：[1] NASA https://example.test/source'},
 regions:[{region_id:'heading',role:'title',x:48,y:88,width:1184,height:64,description:'title',content_refs:['title']},
 {region_id:'conclusion',role:'conclusion',x:48,y:168,width:1184,height:64,description:'thesis',content_refs:['conclusion']},
 {region_id:'body',role:'body',x:48,y:248,width:1184,height:64,description:'facts',content_refs:['body']},
 {region_id:'caption',role:'source',x:48,y:550,width:1184,height:58,description:'semantic note',content_refs:['caption']},
 {region_id:'visual',role:'visual',x:48,y:330,width:1184,height:200,description:'visual',content_refs:[]}],structured_objects:[]});
const annotate = d => {d.source_display='hide';d.source_annotations={copy:{caption:{kind:'mixed',visible_text:'概念示意；截止 2024-12-31'}}};return d;};

test('source display requires explicit mixed semantics, preserves original text and rejects malformed selectors',()=>{
 const d=design();assert.equal(sourceDisplay(d),'show');d.source_display='hide';
 assert.throws(()=>validateVisualPlan(d,d.copy.conclusion),/source-semantics-required/);
 annotate(d);const before=JSON.stringify(d),visible=displayedDesign(d);
 assert.equal(visible.copy.caption,'概念示意；截止 2024-12-31');assert.equal(visible.copy.body,d.copy.body);
 assert.equal(JSON.stringify(d),before);assert(!JSON.stringify(visible).includes('https://'));
 d.source_annotations.copy.conclusion={kind:'source'};assert.throws(()=>displayedDesign(d),/cannot-rewrite-page-thesis/);
});

test('source-only appendix columns and objects hide without deleting data or semantic labels',()=>{
 const d=annotate(design());d.structured_objects=[{id:'table',type:'table',label:'口径比较',columns:['值','口径','来源'],rows:[['72','累计飞行','https://example.test/source']],x:48,y:330,width:700,height:160},
 {id:'source-list',type:'flow-node',label:'NASA / JPL [1]',x:780,y:330,width:400,height:160}];
 d.source_annotations.table_columns={table:[2]};d.source_annotations.objects={'source-list':{kind:'source'}};
 const original=structuredScene(d.structured_objects,system),visible=displayedScene(original,d);
 assert.deepEqual(visible.tables[0].rows,[['值','口径'],['72','累计飞行']]);
 assert(!visible.texts.some(t=>t.id.startsWith('source-list')));assert.equal(original.tables[0].rows[1][2],'https://example.test/source');
 assert.deepEqual(displayedDesign(d).structured_objects[0].columns,['值','口径']);
});

test('photo credit is internal while caption and content labels remain intact',()=>{
 const d=annotate(design());d.structured_objects=[{id:'photo',type:'picture',asset_id:'photo',label:'概念示意',x:48,y:330,width:600,height:200}];
 const scene=structuredScene(d.structured_objects,system,{photo:{kind:'picture',credit:'NASA/JPL',caption:'样本场景',source_dimensions:{width:640,height:360}}});
 const visible=displayedScene(scene,d);
 assert(scene.texts.some(t=>t.id==='photo-credit'));assert(!visible.texts.some(t=>t.id==='photo-credit'));
 assert.equal(visible.pictures[0].credit,'NASA/JPL');assert(visible.texts.some(t=>t.text==='概念示意'));
 const content=fullPageContent({source_display:'hide',copy:displayedDesign(d).copy,text_layers:[],structured_scene:visible,source_evidence:[{title:'NASA'}]});
 assert(!JSON.stringify(content).includes('NASA'));assert.equal(content.source_evidence.length,0);
});

const options={font_file:process.env.PPT_AGENT_TEST_FONT,node_modules:process.env.PPT_AGENT_NODE_MODULES};
test('show/hide reference PNGs, actual prompt content and low/high reference layers share the policy', {skip:!options.font_file},async()=>{
 const rt=await runtime(options),d=design(),page={page_id:'sample',copy:d.copy,visual_plan:d,claim_ids:['c'],conflicting_claim_ids:[],dataset_ids:[],asset_ids:[],quantitative:false};
 const ctx={sources:[{source_id:'s',title:'NASA evidence',publisher:'NASA',location:'https://example.test/source'}],claims:[{claim_id:'c',supporting:['s'],contradicting:[]}],pack:{datasets:[],inventory:[]}};
 const shown=await renderPage(ctx,page,system,rt);annotate(d);const hidden=await renderPage(ctx,page,system,rt);
 assert.notDeepEqual(shown.png,hidden.png);assert(shown.recipe.text_layers.some(l=>l.id==='citations'));assert(!hidden.recipe.text_layers.some(l=>l.id==='citations'));
 assert.deepEqual(hidden.recipe.source_evidence,shown.recipe.source_evidence);assert.equal(hidden.recipe.authoritative_copy.caption,page.copy.caption);
 const prompt=fullPagePrompt(hidden.recipe,system);assert(!prompt.includes('https://example.test/source'));assert(!prompt.includes('NASA'));assert(prompt.includes('n=72'));assert(prompt.includes('2024-12-31'));
 const low=extractContentOverlay(hidden.svg,hidden.recipe,system);assert(!low.glyphs.some(l=>l.id==='citations'));
 const native=await rt.sharp(hidden.png).resize(3840,2160).png().toBuffer();
 const high=await renderFinalLayers(native,hidden.recipe,system,0,rt.sharp,rt.font_file);
 assert.deepEqual(high.files.composite,native);assert(!high.measured.some(l=>l.id==='citations'));assert(high.measured.some(l=>l.text.includes('2024-12-31')));
});

test('hiding an object never removes an independent object sharing its ID prefix',()=>{
 const d=annotate(design());d.structured_objects=[{id:'node',type:'flow-node',label:'Source only',x:48,y:330,width:300,height:100},
 {id:'node-detail',type:'flow-node',label:'Keep semantic explanation',x:400,y:330,width:300,height:100}];
 d.source_annotations.objects={node:{kind:'source'}};
 const scene=displayedScene(structuredScene(d.structured_objects,system),d);
 assert(!scene.shapes.some(o=>o.id==='node'));assert(scene.shapes.some(o=>o.id==='node-detail'));
 assert(scene.texts.some(o=>o.text==='Keep semantic explanation'));
});
