import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setup } from './fixtures/material.mjs';
import { system } from './fixtures/layout.mjs';
import { canvasReview, approveCanvasReview, canvasStages, canvasSubstages } from '../skills/ppt/scripts/canvas-review.mjs';
import { workbenchSnapshot } from '../skills/ppt/scripts/workbench-model.mjs';
import { planStyles, executeStyleCandidate } from '../skills/ppt-imagegen/scripts/style-preview.mjs';
import { buildMaterialPack } from '../skills/ppt-content/scripts/material-pack.mjs';
import { loadImageDecoder } from '../skills/ppt-imagegen/scripts/images-provider.mjs';
import { hash, readJson, writeJson } from '../skills/_shared/scripts/run-files.mjs';

const options={node_modules:process.env.PPT_AGENT_NODE_MODULES??path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules'),env:{PPT_AGENT_IMAGE_API_KEY:'synthetic-test-value'}};
const request=()=>({answers:{tone:'工程说明',density:'适中',imagery:'比较四个不同方向'},user_message_ref:'synthetic:style-flow-preferences',
  sample:{title:'合成风格测试',body:'只用于回归测试，没有真实作品验收。'},provider:{base_url:'https://example.invalid/v1'},max_cost:1,
  capability:{model:'synthetic-style',qualities:['low'],native_size:'640x360',sizes:['640x360'],cost_per_image:0.1,pricing_ref:'synthetic:price',evidence_ref:'synthetic:capability'},
  candidates:['atlas','photo','diagram','illustration'].map((name,i)=>({candidate_id:name,name,rationale:'Synthetic comparison '+name,
    composition:['Columns','Photo focus','Diagram center','Full illustration'][i],imagery:['Paper','Architecture','Geometry','Painting'][i],density:'medium',
    allowed:['Independent visual layer'],forbidden:['Logos'],system:structuredClone(system)}))});
const decide=(scope,fields)=>({scope,decision:'approve',approved_by:'user',approved_at:new Date().toISOString(),user_message_ref:'synthetic:explicit-test-decision',...fields});
const input=v=>({stage:v.stage,content_hash:v.content_hash,decision:'approve',checks:Object.fromEntries(v.checks.map(c=>[c.id,true])),accepted:v.accept.map(x=>x.id),choice:v.choices[0]?.id??null,note:'Synthetic regression decision, not a real PPT approval.'});
async function planned(t){const c=await setup(t,false),p=await planStyles(c.workspace,c.runId,request());return {...c,plan:await readJson(c.root,'imagegen/style/plan.json'),planHash:p.plan_hash};}
const exactDecision=c=>decide('style-preview-execution',{plan_hash:c.planHash,max_requests:c.plan.max_requests,max_cost:c.plan.max_cost,data_scope:c.plan.data_scope});

test('stage flow: style requests have an independent entry and exact authorization; page requests exclude them',async t=>{
  const c=await setup(t,false);
  assert.equal(Object.keys(canvasStages).length,10);assert.equal(canvasSubstages['style-requests'],'风格候选生成请求');
  const empty=await canvasReview(c.workspace,c.runId,'style',options);
  assert.equal(empty.next_actions[0].stage,'style-requests');
  assert.equal((await canvasReview(c.workspace,c.runId,'style-requests',options)).generation_summary.status,'unplanned');
  const planned=await planStyles(c.workspace,c.runId,request());
  const view=await canvasReview(c.workspace,c.runId,'style-requests',options);
  assert.equal(view.can_approve,true);assert.equal(view.decision_context.kind,'style-execution');
  assert.equal(view.generation_summary.status,'awaiting-authorization');
  assert.deepEqual(view.request_hashes,[planned.plan_hash]);
  const details=view.blocks.find(b=>b.title==='当前风格候选生成请求').data;
  assert.equal(details.候选数量,4);assert.equal(details.候选[0].模型,'synthetic-style');
  assert.equal(details.候选[0].画质,'low');assert.equal(details.候选[0].尺寸,'640x360');
  assert.match(details.候选[0].完整提示词,/Locked candidate direction/);assert.match(details.费用说明,/未强制执行扣费上限/);
  const pageRequests=await canvasReview(c.workspace,c.runId,'requests',options);
  assert.equal(pageRequests.choices.length,0);assert.equal(pageRequests.can_approve,false);
  const applied=await approveCanvasReview(c.workspace,c.runId,input(view),options);
  assert.equal(applied.result.provider_requests,0);
  const authorized=await canvasReview(c.workspace,c.runId,'style-requests',options);
  assert.equal(authorized.generation_summary.status,'authorized');assert.equal(authorized.locked,true);
  assert.equal(authorized.choices.length,0);assert.deepEqual(authorized.request_hashes,[planned.plan_hash]);
  await assert.rejects(fs.stat(path.join(c.root,'style-lock.json')),{code:'ENOENT'});
});

test('stage flow: chat authorization and generated results remain visible while style choice stays independent',async t=>{
  const c=await planned(t),auth=exactDecision(c),sharp=loadImageDecoder(options.node_modules);let calls=0;
  t.mock.method(globalThis,'fetch',async url=>{
    assert.equal(url,'https://example.invalid/v1/images/generations');
    const png=await sharp({create:{width:640,height:360,channels:3,background:['#334455','#774433','#338844','#885599'][calls++]}}).png().toBuffer();
    return new Response(JSON.stringify({data:[{b64_json:png.toString('base64')}]}),{headers:{'Content-Type':'application/json'}});
  });
  for(const candidate of c.plan.candidates)await executeStyleCandidate(c.workspace,c.runId,candidate.direction.candidate_id,auth,options);
  const file='workbench/execution-approvals/'+c.planHash+'.json';
  await writeJson(c.root,file,{decision:auth,request_hash:c.planHash,stage:'style',recorded_from:'direct-user-chat-and-verified-execution-receipts',canvas_submission:false});
  await writeJson(c.root,'workbench/execution-authorizations.json',{schema_version:1,items:[{request_hash:c.planHash,stage:'style',file}]});
  const generated=await canvasReview(c.workspace,c.runId,'style-requests',options);
  assert.equal(generated.generation_summary.status,'generated');assert.equal(generated.can_approve,false);
  assert.equal(generated.generation_summary.ready_count,4);assert.equal(generated.choices.length,0);
  assert.match(JSON.stringify(generated.blocks),/聊天明确授权（不是浏览器提交）/);
  const style=await canvasReview(c.workspace,c.runId,'style',options);
  assert.equal(style.can_approve,true);assert.equal(style.generation_summary.status,'generated');assert.equal(style.checks.length,5);
  await approveCanvasReview(c.workspace,c.runId,input(style),options);
  const selected=await canvasReview(c.workspace,c.runId,'style',options);
  assert.equal(selected.generation_summary.status,'selected');assert.equal(selected.locked,true);assert.equal(selected.can_approve,false);
  await assert.rejects(fs.stat(path.join(c.root,'materials/material-freeze.json')),{code:'ENOENT'});
  assert.equal(calls,4,'only the four synthetic transport responses were consumed');
});

test('stage flow: uncertain candidates and conflicting authorizations never become new generation requests',async t=>{
  const c=await planned(t),auth=exactDecision(c),folder='imagegen/style/candidates/atlas';
  await writeJson(c.root,folder+'/authorization.json',auth);
  await writeJson(c.root,folder+'/state.json',{status:'requires-review',plan_hash:c.planHash,authorization_hash:hash(auth),automatic_retry:false});
  const uncertain=await canvasReview(c.workspace,c.runId,'style-requests',options);
  assert.equal(uncertain.generation_summary.status,'outcome-unknown');assert.equal(uncertain.can_approve,false);assert.equal(uncertain.choices.length,0);
  assert.match(uncertain.blockers.join(' '),/不得自动重发/);assert.equal(uncertain.generation_summary.automatic_retry,false);
  const file='workbench/execution-approvals/'+c.planHash+'.json';
  await writeJson(c.root,file,{decision:{...auth,max_requests:99},request_hash:c.planHash,stage:'style'});
  await writeJson(c.root,'workbench/execution-authorizations.json',{schema_version:1,items:[{request_hash:c.planHash,stage:'style',file}]});
  const conflict=await canvasReview(c.workspace,c.runId,'style-requests',options);
  assert.equal(conflict.can_approve,false);assert(conflict.blockers.includes('invalid-style-execution-authorization'));
  assert.deepEqual(conflict.request_hashes,[c.planHash]);
});

test('stage flow: material drafts remain readable before style freeze and expose a Chinese next step',async t=>{
  const c=await setup(t,false);
  const empty=await canvasReview(c.workspace,c.runId,'materials',options);
  assert.match(JSON.stringify(empty.blocks),/草案尚未登记/);assert.equal(empty.can_approve,false);
  await buildMaterialPack(c.workspace,c.runId,c.input);
  const view=await canvasReview(c.workspace,c.runId,'materials',options);
  assert.equal(view.locked,false);assert.equal(view.can_approve,false);
  assert.equal(view.blocks.find(b=>b.title==='内容模块').data.length,1);
  assert.equal(view.blocks.find(b=>b.title==='数据').data.length,1);
  assert.match(view.blockers.join(' '),/请先确认风格方向/);
  assert.equal(view.next_actions[0].stage,'style');assert.match(view.next_actions[0].reason,/编号仅用于导航/);
  const before=await workbenchSnapshot(c.workspace,c.runId);
  const draft=await readJson(c.root,'materials/material-review-data.json');draft.input.modules[0].message='Updated synthetic draft';
  await writeJson(c.root,'materials/material-review-data.json',draft);
  assert.notEqual((await workbenchSnapshot(c.workspace,c.runId)).snapshot_hash,before.snapshot_hash);
  await assert.rejects(fs.stat(path.join(c.root,'materials/material-freeze.json')),{code:'ENOENT'});
});
