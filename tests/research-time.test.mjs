import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fixture} from './fixtures/research.mjs';
import {hash,readJson,writeJson} from '../skills/_shared/scripts/run-files.mjs';
import {initializeRun} from '../skills/ppt/scripts/intake.mjs';
import {prepareResearch,approvePlan,evaluateEvidence,saveTrack,trackRequestHash,aggregateResearch,researchReadiness} from '../skills/ppt-research/scripts/research.mjs';
import {inspectCheckpoint} from '../skills/ppt/scripts/checkpoint.mjs';
import {canvasReview} from '../skills/ppt/scripts/canvas-review.mjs';

test('research estimate overrun is a warning and keeps the original 3517 seconds',()=>{
  const c=fixture();c.plan.budgets.seconds=1800;c.tracks[0].usage.seconds=3517;
  const result=evaluateEvidence(c.plan,c.tracks).coverage;
  assert.equal(result.ready_for_review,true);assert.deepEqual(result.issues,[]);
  assert.deepEqual(result.warnings,['research-time-estimate-exceeded']);assert.equal(result.usage.seconds,3517);
  assert.deepEqual(result.time,{estimated_seconds:1800,used_seconds:3517,hard_limit_seconds:null,estimate_exceeded:true,limit_exceeded:false});
});

test('only an explicit sourced user time limit blocks, at greater-than limit, and binds track requests',()=>{
  const c=fixture();c.plan.budgets.seconds=100;c.tracks[0].usage.seconds=1800;
  const original=trackRequestHash(c.plan,'facts');
  c.plan.time_limit={seconds:1800,origin:'user_explicit',user_message_ref:'Synthetic user: stop research at 30 minutes'};
  assert.notEqual(trackRequestHash(c.plan,'facts'),original);
  assert.equal(evaluateEvidence(c.plan,c.tracks).coverage.ready_for_review,true);
  c.tracks[0].usage.seconds=1801;const result=evaluateEvidence(c.plan,c.tracks).coverage;
  assert.equal(result.ready_for_review,false);assert(result.issues.includes('research-time-limit-exceeded'));assert.equal(result.time.hard_limit_seconds,1800);
  for(const limit of [{seconds:1800,origin:'model_suggestion',user_message_ref:'estimate'},{seconds:1800,origin:'user_explicit'}, {seconds:0,origin:'user_explicit',user_message_ref:'invalid'}]){
    assert.throws(()=>evaluateEvidence({...c.plan,time_limit:limit},c.tracks),/explicit-user-time-limit-required/);
  }
});

test('time warning never waives query/source/retry/concurrency limits or missing evidence',()=>{
  for(const mutate of [c=>{c.tracks[0].usage.queries=11;},c=>{c.tracks[0].usage.retries=3;},c=>{c.plan.budgets.sources=1;},c=>{c.tracks[0].claims[0].supporting=['primary-one'];}]){
    const c=fixture();c.tracks[0].usage.seconds=3517;mutate(c);const result=evaluateEvidence(c.plan,c.tracks).coverage;
    assert.equal(result.ready_for_review,false);assert(result.issues.length>0);assert(result.warnings.includes('research-time-estimate-exceeded'));
  }
  const c=fixture();c.tracks[0].usage.peak_concurrency=2;assert.throws(()=>evaluateEvidence(c.plan,c.tracks),/concurrency-budget-exceeded/);
});

test('reaggregating a formerly blocked corpus preserves evidence, usage and plan approval, archives failure, and needs real result approval',async t=>{
  const workspace=await fs.mkdtemp(path.join(os.tmpdir(),'ppt-research-time-'));t.after(()=>fs.rm(workspace,{recursive:true,force:true}));
  const root=path.join(workspace,'openspec/changes/sample'),c=fixture();c.plan.budgets.seconds=1800;c.plan.risks.long_running=true;c.tracks[0].usage.seconds=3517;
  await initializeRun({workspace,runId:'sample',input:{intent:'new-deck',text:'研究估时回归',reason:'synthetic'}});
  const prepared=await prepareResearch(workspace,'sample',c.brief,c.plan);
  await approvePlan(workspace,'sample',{scope:'research-plan',decision:'approve',approved_by:'user',approved_at:new Date().toISOString(),user_message_ref:'Synthetic user plan approval',plan_hash:prepared.plan_hash});
  const plan=await readJson(root,'research-plan.json');await saveTrack(workspace,'sample',c.tracks[0],trackRequestHash(plan,'facts'));await aggregateResearch(workspace,'sample');
  const failed={...await readJson(root,'research-coverage.json'),issues:['research-budget-exceeded'],ready_for_review:false};delete failed.warnings;delete failed.time;
  await writeJson(root,'research-coverage.json',failed);
  const files=['research-plan.json','research-plan-approval.json','research/tracks/facts.json','research/receipts/facts.json','research/claims.jsonl','research/sources.jsonl'];
  const before=await Promise.all(files.map(f=>fs.readFile(path.join(root,f))));
  assert.equal((await researchReadiness(workspace,'sample')).state,'aggregate-required');
  await aggregateResearch(workspace,'sample');assert.equal((await inspectCheckpoint(workspace,'sample')).stage,'research-review');
  assert.deepEqual(await readJson(root,'research/history/evaluations/'+hash(failed)+'-research-coverage.json'),failed);
  assert.deepEqual(await Promise.all(files.map(f=>fs.readFile(path.join(root,f)))),before);
  const view=await canvasReview(workspace,'sample','research');assert.equal(view.can_approve,true);assert.equal(view.research_time.used_seconds,3517);
  for(const file of ['research-lock.json','requirements-lock.json'])await assert.rejects(fs.stat(path.join(root,file)),{code:'ENOENT'});
});

test('a large assistant estimate alone is not a plan approval reason',async t=>{
  const workspace=await fs.mkdtemp(path.join(os.tmpdir(),'ppt-estimate-'));t.after(()=>fs.rm(workspace,{recursive:true,force:true}));
  const c=fixture();c.plan.budgets.seconds=7200;
  await initializeRun({workspace,runId:'sample',input:{intent:'new-deck',text:'估时不构成截止时间',reason:'synthetic'}});
  assert.equal((await prepareResearch(workspace,'sample',c.brief,c.plan)).status,'researching');
});
