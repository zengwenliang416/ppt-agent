import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setup } from './fixtures/material.mjs';
import { system } from './fixtures/layout.mjs';
import { planStyles, executeStyleCandidate, prepareStyleRetry, executeStyleRetry, styleSnapshot, reviewStyles } from '../skills/ppt-imagegen/scripts/style-preview.mjs';
import { reviseStyleDraft } from '../skills/ppt-imagegen/scripts/style-draft-revision.mjs';
import { loadImageDecoder } from '../skills/ppt-imagegen/scripts/images-provider.mjs';
import { hash } from '../skills/_shared/scripts/run-files.mjs';

const options = { node_modules: process.env.PPT_AGENT_NODE_MODULES, env: { PPT_AGENT_IMAGE_API_KEY: 'synthetic-test-value' } };
const input = () => ({ answers:{tone:'test',density:'test',imagery:'test'}, user_message_ref:'synthetic:preferences',
  sample:{title:'Synthetic',body:'Synthetic content'}, provider:{base_url:'https://example.invalid/v1'}, max_cost:null,
  capability:{model:'synthetic',qualities:['low'],native_size:'640x360',sizes:['640x360'],
    cost_per_image:null,pricing_status:'unknown',pricing_ref:'synthetic:unknown',evidence_ref:'synthetic:fixture'},
  candidates:['one','two','three','four'].map(name=>({candidate_id:name,name,rationale:'Synthetic',
    composition:'Composition '+name,imagery:'Image '+name,density:'medium',allowed:[],forbidden:[],system:structuredClone(system)})) });
const decision = (scope, fields) => ({scope,approved_by:'user',decision:'approve',approved_at:new Date().toISOString(),
  user_message_ref:'synthetic:test-only',...fields});

test('explicit retry binds original attempts, preserves history and integrates with style review', async t => {
  const c=await setup(t,false), planned=await planStyles(c.workspace,c.runId,input());
  const originalAuth=decision('style-preview-execution',{plan_hash:planned.plan_hash,max_requests:4,max_cost:null,
    data_scope:'shared-sample-and-style-directions-only-no-attachments',acknowledge_unknown_cost:true});
  let calls=0, failing=true;
  const sharp=loadImageDecoder(options.node_modules);
  t.mock.method(globalThis,'fetch',async()=>{
    calls++;
    if(failing) throw new Error('private upstream error');
    const png=await sharp({create:{width:640,height:360,channels:3,background:['#123456','#234567'][calls%2]}}).png().toBuffer();
    return new Response(JSON.stringify({data:[{b64_json:png.toString('base64')}]}),{headers:{'Content-Type':'application/json'}});
  });
  await assert.rejects(executeStyleCandidate(c.workspace,c.runId,'one',originalAuth,options),/provider-transport-uncertain/);
  await assert.rejects(executeStyleCandidate(c.workspace,c.runId,'two',originalAuth,options),/provider-transport-uncertain/);
  const stateFile=path.join(c.root,'imagegen/style/candidates/one/state.json'),before=await fs.readFile(stateFile);
  const prepared=await prepareStyleRetry(c.workspace,c.runId,['one','two']);
  assert.equal(prepared.provider_requests,0);
  const auth=decision('style-preview-retry',{plan_hash:planned.plan_hash,retry_hash:prepared.retry_hash,
    candidate_ids:['one','two'],max_requests:2,max_cost:null,data_scope:originalAuth.data_scope,
    acknowledge_duplicate_charge:true,acknowledge_unknown_cost:true});
  await assert.rejects(executeStyleRetry(c.workspace,c.runId,'one',{...auth,acknowledge_duplicate_charge:false},options),/authorization/);
  await assert.rejects(executeStyleRetry(c.workspace,c.runId,'one',{...auth,candidate_ids:['two','one']},options),/authorization/);
  assert.equal(calls,2);
  failing=false;
  assert.equal((await executeStyleRetry(c.workspace,c.runId,'one',auth,options)).provider_requests,1);
  assert.equal((await executeStyleRetry(c.workspace,c.runId,'one',auth,options)).provider_requests,0);
  assert.equal((await executeStyleRetry(c.workspace,c.runId,'two',auth,options)).provider_requests,1);
  assert.equal(calls,4);
  assert((await fs.readFile(stateFile)).equals(before));
  const snapshot=await styleSnapshot(c.workspace,c.runId,options);
  assert.deepEqual(snapshot.snapshot.candidates.map(x=>x.status),['ready','ready','pending','pending']);
  const review=await reviewStyles(c.workspace,c.runId,options);
  assert.equal(review.ready_count,2);
  assert.match(await fs.readFile(review.review,'utf8'),/retry\/attempts\/one\/image.png/);
  const receipt=path.join(c.root,'imagegen/style/retry/attempts/one/receipt.json');
  const data=JSON.parse(await fs.readFile(receipt));data.retry_hash='a'.repeat(64);await fs.writeFile(receipt,JSON.stringify(data));
  await assert.rejects(styleSnapshot(c.workspace,c.runId,options),/style-retry-evidence-changed/);
});

test('uncertain retry is not repeated and original candidates with saved bytes cannot be retried', async t => {
  const c=await setup(t,false), planned=await planStyles(c.workspace,c.runId,input());
  const originalAuth=decision('style-preview-execution',{plan_hash:planned.plan_hash,max_requests:4,max_cost:null,
    data_scope:'shared-sample-and-style-directions-only-no-attachments',acknowledge_unknown_cost:true});
  let calls=0;t.mock.method(globalThis,'fetch',async()=>{calls++;throw new Error('private upstream error')});
  await assert.rejects(executeStyleCandidate(c.workspace,c.runId,'one',originalAuth,options),/provider-transport-uncertain/);
  const original=path.join(c.root,'imagegen/style/candidates/one/original-image.bin');
  await fs.writeFile(original,'retained bytes');
  await assert.rejects(prepareStyleRetry(c.workspace,c.runId,['one']),/style-retry-original-image-exists/);
  await fs.unlink(original);
  const prepared=await prepareStyleRetry(c.workspace,c.runId,['one']);
  const auth=decision('style-preview-retry',{plan_hash:planned.plan_hash,retry_hash:prepared.retry_hash,
    candidate_ids:['one'],max_requests:1,max_cost:null,data_scope:originalAuth.data_scope,
    acknowledge_duplicate_charge:true,acknowledge_unknown_cost:true});
  await assert.rejects(executeStyleRetry(c.workspace,c.runId,'one',auth,options),/provider-transport-uncertain/);
  await assert.rejects(executeStyleRetry(c.workspace,c.runId,'one',auth,options),/no-auto-retry/);
  assert.equal(calls,2);
});

test('explicit revision archives an unknown origin only with a validated successful retry', async t => {
  const c=await setup(t,false), original=input(), planned=await planStyles(c.workspace,c.runId,original);
  const originalAuth=decision('style-preview-execution',{plan_hash:planned.plan_hash,max_requests:4,max_cost:null,
    data_scope:'shared-sample-and-style-directions-only-no-attachments',acknowledge_unknown_cost:true});
  const sharp=loadImageDecoder(options.node_modules);
  let calls=0;
  t.mock.method(globalThis,'fetch',async()=>{
    calls++;
    if(calls===1) throw new Error('synthetic transport interruption');
    const png=await sharp({create:{width:640,height:360,channels:3,background:'#123456'}}).png().toBuffer();
    return new Response(JSON.stringify({data:[{b64_json:png.toString('base64')}]}),{headers:{'Content-Type':'application/json'}});
  });
  await assert.rejects(executeStyleCandidate(c.workspace,c.runId,'one',originalAuth,options),/provider-transport-uncertain/);
  const prepared=await prepareStyleRetry(c.workspace,c.runId,['one']);
  const retryAuth=decision('style-preview-retry',{plan_hash:planned.plan_hash,retry_hash:prepared.retry_hash,
    candidate_ids:['one'],max_requests:1,max_cost:null,data_scope:originalAuth.data_scope,
    acknowledge_duplicate_charge:true,acknowledge_unknown_cost:true});
  const next=input();next.candidates[0].composition='New visual language';
  const stateFile=path.join(c.root,'imagegen/style/candidates/one/state.json');
  const state=JSON.parse(await fs.readFile(stateFile));
  const baseAuth=decision('style-draft-revision',{previous_plan_hash:planned.plan_hash,input_hash:hash(next)});
  await assert.rejects(reviseStyleDraft(c.workspace,c.runId,next,baseAuth,options),/unsettled-style-attempt/);
  await executeStyleRetry(c.workspace,c.runId,'one',retryAuth,options);
  const retryState=JSON.parse(await fs.readFile(path.join(c.root,'imagegen/style/retry/attempts/one/state.json')));
  const unresolved=[{candidate_id:'one',original_state_hash:hash(state),retry_receipt_hash:retryState.receipt_hash}];
  await assert.rejects(reviseStyleDraft(c.workspace,c.runId,next,baseAuth,options),/acknowledgement-required/);
  const auth={...baseAuth,acknowledge_original_outcome_unknown:true,unresolved_origins:unresolved};
  await assert.rejects(reviseStyleDraft(c.workspace,c.runId,next,{...auth,unresolved_origins:[]},options),/acknowledgement-required/);
  const receiptFile=path.join(c.root,'imagegen/style/retry/attempts/one/receipt.json');
  const receipt=await fs.readFile(receiptFile);
  const changed=JSON.parse(receipt);changed.response_hash='a'.repeat(64);
  await fs.writeFile(receiptFile,JSON.stringify(changed));
  await assert.rejects(reviseStyleDraft(c.workspace,c.runId,next,auth,options),/style-retry-evidence-changed/);
  await fs.writeFile(receiptFile,receipt);
  const result=await reviseStyleDraft(c.workspace,c.runId,next,auth,options);
  assert.equal(result.provider_requests,0);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(c.root,result.archived_style,'candidates/one/state.json'))),state);
  assert((await fs.readFile(path.join(c.root,result.archived_style,'retry/attempts/one/receipt.json'))).equals(receipt));
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(c.root,'imagegen/style/revision.json'))).unresolved_origins,unresolved);
  assert.equal(calls,2);
});

test('explicit revision preserves a 524 retry and refuses replay or missing evidence', async t => {
  const c=await setup(t,false), original=input(), planned=await planStyles(c.workspace,c.runId,original);
  const originalAuth=decision('style-preview-execution',{plan_hash:planned.plan_hash,max_requests:4,max_cost:null,
    data_scope:'shared-sample-and-style-directions-only-no-attachments',acknowledge_unknown_cost:true});
  let calls=0;
  t.mock.method(globalThis,'fetch',async()=>{calls++;if(calls===1) throw new Error('synthetic interruption');return new Response('',{status:524})});
  await assert.rejects(executeStyleCandidate(c.workspace,c.runId,'one',originalAuth,options),/provider-transport-uncertain/);
  const prepared=await prepareStyleRetry(c.workspace,c.runId,['one']);
  const retryAuth=decision('style-preview-retry',{plan_hash:planned.plan_hash,retry_hash:prepared.retry_hash,
    candidate_ids:['one'],max_requests:1,max_cost:null,data_scope:originalAuth.data_scope,
    acknowledge_duplicate_charge:true,acknowledge_unknown_cost:true});
  await assert.rejects(executeStyleRetry(c.workspace,c.runId,'one',retryAuth,options),/provider-http-524/);
  const base=path.join(c.root,'imagegen/style');
  const originalState=JSON.parse(await fs.readFile(path.join(base,'candidates/one/state.json')));
  const retryFile=path.join(base,'retry/attempts/one/state.json');
  const retryState=JSON.parse(await fs.readFile(retryFile));
  const next=input();next.answers.tone='A genuinely different direction';
  const unresolved=[{candidate_id:'one',original_state_hash:hash(originalState),retry_state_hash:hash(retryState),retry_error:'provider-http-524'}];
  const auth=decision('style-draft-revision',{previous_plan_hash:planned.plan_hash,input_hash:hash(next),
    acknowledge_original_outcome_unknown:true,acknowledge_failed_retry_outcome_unknown:true,unresolved_origins:unresolved});
  await assert.rejects(reviseStyleDraft(c.workspace,c.runId,next,{...auth,acknowledge_failed_retry_outcome_unknown:false},options),/unsettled-style-attempt/);
  await assert.rejects(reviseStyleDraft(c.workspace,c.runId,next,{...auth,unresolved_origins:[]},options),/acknowledgement-required/);
  const replay=input();replay.candidates[0].composition='One changed while other requests remain identical';
  await assert.rejects(reviseStyleDraft(c.workspace,c.runId,replay,{...auth,input_hash:hash(replay)},options),/cannot-replay/);
  await fs.writeFile(path.join(base,'retry/attempts/one/original-image.bin'),'retained output');
  await assert.rejects(reviseStyleDraft(c.workspace,c.runId,next,auth,options),/retained-output/);
  await fs.unlink(path.join(base,'retry/attempts/one/original-image.bin'));
  const changed={...retryState,error:'provider-transport-uncertain'};await fs.writeFile(retryFile,JSON.stringify(changed));
  await assert.rejects(reviseStyleDraft(c.workspace,c.runId,next,auth,options),/unsettled-style-attempt/);
  await fs.writeFile(retryFile,JSON.stringify(retryState));
  const result=await reviseStyleDraft(c.workspace,c.runId,next,auth,options);
  assert.equal(result.provider_requests,0);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(c.root,result.archived_style,'candidates/one/state.json'))),originalState);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(c.root,result.archived_style,'retry/attempts/one/state.json'))),retryState);
  assert.equal(calls,2);
});
