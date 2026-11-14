import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { pageSourceEvidence, citationCandidates } from '../skills/_shared/scripts/source-evidence.mjs';
import { runtime, renderPage } from '../skills/ppt-imagegen/scripts/layout-preview.mjs';
import { system } from './fixtures/layout.mjs';

const page = {page_id:'sources',copy:{title:'来源测试',conclusion:'每个引用均可追溯'},claim_ids:['claim'],conflicting_claim_ids:[],dataset_ids:[],asset_ids:[],quantitative:false};
page.visual_plan={schema_version:1,intent:'Verify source provenance',visual_direction:'Quiet field',negative_prompt:['text'],copy:{...page.copy},structured_objects:[],regions:[
  {region_id:'title',role:'title',x:48,y:88,width:1184,height:64,description:'Title',content_refs:['title']},
  {region_id:'conclusion',role:'conclusion',x:48,y:168,width:1184,height:64,description:'Conclusion',content_refs:['conclusion']},
  {region_id:'visual',role:'visual',x:48,y:280,width:1184,height:280,description:'Visual',content_refs:[]}
]};
const sources = Array.from({length:40},(_,i)=>({source_id:'s-'+i,title:'完整来源标题 '+i,publisher:'合成证据机构',location:'https://example.com/very/long/evidence/'+('source-path/'.repeat(30))+i}));
const ctx = {sources,claims:[{claim_id:'claim',supporting:sources.map(s=>s.source_id),contradicting:[]}],pack:{datasets:[],inventory:[]}};
const options={font_file:process.env.PPT_AGENT_TEST_FONT,node_modules:process.env.PPT_AGENT_NODE_MODULES};
const integration={skip:!options.font_file?'Explicit font required':false};

test('compact citations retain every full source, relation and stable catalogue index',()=>{
  const evidence=pageSourceEvidence(ctx,page);
  assert.equal(evidence.length,40);
  assert.deepEqual(evidence.map(s=>s.location),sources.map(s=>s.location));
  assert(evidence.every(s=>s.claim_ids[0]==='claim'));
  assert.equal(citationCandidates(evidence)[1],'来源：[1–40]；完整题名、链接与证据映射见备注');
  assert.equal(citationCandidates([evidence[0],evidence[2],evidence[3]])[1],'来源：[1]、[3–4]；完整题名、链接与证据映射见备注');
  assert.throws(()=>pageSourceEvidence({...ctx,sources:[]},page),/citation-source-missing/);
});

test('long URLs use a readable numbered strip at the approved source font without losing evidence',integration,async()=>{
  const rt=await runtime(options),output=await renderPage(ctx,page,system,rt);
  const citation=output.recipe.text_layers.find(l=>l.id==='citations');
  assert.equal(citation.font_size,system.font_sizes.source);
  assert.equal(citation.overflow,false);
  assert.equal(citation.text,citationCandidates(pageSourceEvidence(ctx,page))[1]);
  assert.equal(output.recipe.source_evidence.length,40);
  assert.deepEqual(output.recipe.copy,page.copy);
  assert(!output.recipe.issues.includes('text-overflow:citations'));
});

test('isolated Pango process uses a real Fontconfig config without the missing-default warning',integration,()=>{
  const script=`const {runtime}=await import(${JSON.stringify(new URL('../skills/ppt-imagegen/scripts/layout-preview.mjs',import.meta.url).href)}); const rt=await runtime(${JSON.stringify(options)}); await rt.sharp({text:{text:'中文 0 kg',font:'Arial Unicode MS 16',fontfile:rt.font_file,width:1184,dpi:72,rgba:true}}).png().toBuffer(); console.log(JSON.stringify(rt.fingerprint.fontconfig));`;
  const result=spawnSync(process.execPath,['--input-type=module','-e',script],{encoding:'utf8',env:{...process.env,FONTCONFIG_FILE:''}});
  assert.equal(result.status,0,result.stderr);
  assert(!/Fontconfig error|Cannot load default config/.test(result.stderr),result.stderr);
  assert.equal(JSON.parse(result.stdout).policy,'bundled-system-font-discovery-v1');
  const invalid=spawnSync(process.execPath,['--input-type=module','-e',script],{encoding:'utf8',env:{...process.env,FONTCONFIG_FILE:'/missing/ppt-fontconfig.conf'}});
  assert.notEqual(invalid.status,0);
  assert.match(invalid.stderr,/fontconfig-config-unavailable/);
});
