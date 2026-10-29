import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fixture } from './fixtures/research.mjs';
import { initializeRun } from '../skills/ppt/scripts/intake.mjs';
import { readJson, writeJson, hash } from '../skills/_shared/scripts/run-files.mjs';
import { evidenceBasis } from '../skills/ppt-research/scripts/evidence-assessment.mjs';
import { prepareResearch, saveTrack, trackRequestHash, aggregateResearch, assessEvidence, evaluateEvidence, researchReadiness, reviewInput, lockResearch, validateResearchLocks } from '../skills/ppt-research/scripts/research.mjs';
import { canvasReview } from '../skills/ppt/scripts/canvas-review.mjs';
import { inspectCheckpoint } from '../skills/ppt/scripts/checkpoint.mjs';

function sample() {
  const c = fixture();
  c.tracks[0].claims[0].supporting = ['primary-one'];
  return c;
}
function assessment(c) {
  return { schema_version: 1, ...evidenceBasis(c.plan, c.tracks), claims: [{ claim_id: 'claim-one', kind: 'primary_record', risk: 'standard',
    source_ids: ['primary-one'], rationale: 'Synthetic first-party dated measurement, not an independent risk estimate',
    attribution: 'According to the primary record', limitations: ['Single originating measurement'], allowed_usage: ['Only as an attributed recorded value'] }], questions: [] };
}
async function setup(t) {
  const c = sample(); c.workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'ppt-evidence-')); c.runId = 'sample';
  c.root = path.join(c.workspace, 'openspec/changes/sample'); t.after(()=>fs.rm(c.workspace,{recursive:true,force:true}));
  await initializeRun({workspace:c.workspace,runId:c.runId,input:{intent:'new-deck',text:'Synthetic evidence regression',reason:'test'}});
  await prepareResearch(c.workspace,c.runId,c.brief,c.plan);
  c.plan = await readJson(c.root,'research-plan.json');
  await saveTrack(c.workspace,c.runId,c.tracks[0],trackRequestHash(c.plan,'facts'));
  await aggregateResearch(c.workspace,c.runId);
  return c;
}

test('single primary source requires a bounded assessment and mandatory downstream restrictions',()=>{
  const c=sample(); assert.equal(evaluateEvidence(c.plan,c.tracks).coverage.ready_for_review,false);
  const doc=assessment(c),result=evaluateEvidence(c.plan,c.tracks,{assessment:doc});
  assert.equal(result.coverage.ready_for_review,true);
  assert.deepEqual(result.coverage.accepted_gaps_required,['verification-claim-one']);
  assert.deepEqual(result.claims[0].allowed_usage,doc.claims[0].allowed_usage);
  assert(result.claims[0].limitations.includes('Single originating measurement'));
  assert.deepEqual(c.tracks[0].claims[0].limitations,[]);
  for(const kind of ['primary_record','attributed_report']){doc.claims[0].kind=kind;assert(evaluateEvidence(c.plan,c.tracks,{assessment:doc}).coverage.ready_for_review);}
});

test('high risk, an explicit independent-source policy and unresolved core claims cannot be waived',()=>{
  for(const mutate of [
    (c,d)=>{d.claims[0].risk='high';},
    (c,d)=>{d.claims[0].kind='independent';},
    (c,d)=>{c.plan.source_policy.critical_verification='independent_required';Object.assign(d,evidenceBasis(c.plan,c.tracks));},
    (c,d)=>{c.tracks[0].claims[0].status='insufficient';Object.assign(d,evidenceBasis(c.plan,c.tracks));},
    (c,d)=>{c.tracks[0].claims[0].status='conflicted';c.tracks[0].claims[0].contradicting=['quality-two'];Object.assign(d,evidenceBasis(c.plan,c.tracks));}
  ]){const c=sample(),d=assessment(c);mutate(c,d);assert.equal(evaluateEvidence(c.plan,c.tracks,{assessment:d}).coverage.ready_for_review,false);}
});

test('assessments reject stale inputs, missing limitations, absent attribution and unsupported source claims',()=>{
  for(const [mutate,code] of [
    [(c,d)=>{c.tracks[0].claims[0].statement='changed';},/stale-evidence/],
    [(c,d)=>{d.claims[0].limitations=[];},/verification-limits/],
    [(c,d)=>{delete d.claims[0].attribution;},/primary-attribution/],
    [(c,d)=>{d.claims[0].source_ids=['quality-two'];},/invalid-verification-sources/]
  ]){const c=sample(),d=assessment(c);mutate(c,d);assert.throws(()=>evaluateEvidence(c.plan,c.tracks,{assessment:d}),code);}
});

test('critical questions may include verified supporting context without inflating its criticality',()=>{
  const c=fixture(),t=c.tracks[0];t.claims.push({...t.claims[0],claim_id:'context',criticality:'context'});t.outcomes[0].claim_ids.push('context');
  assert.equal(evaluateEvidence(c.plan,c.tracks).coverage.ready_for_review,true);
  t.claims[0].criticality='important';assert.equal(evaluateEvidence(c.plan,c.tracks).coverage.ready_for_review,false);
});

test('a bounded noncritical conflict needs a named scope assessment; core conflicts remain blocking',()=>{
  const c=sample(),t=c.tracks[0];t.claims.push({...t.claims[0],claim_id:'difference',criticality:'important',status:'conflicted',contradicting:['quality-two']});
  t.outcomes[0].claim_ids.push('difference');t.outcomes[0].status='conflicted';
  t.gaps.push({gap_id:'measurement-difference',question_id:'question-one',severity:'non-critical',description:'Source values differ by one metre',safer_wording:'Show both dated records without claiming the cause'});
  const doc=assessment(c);assert.equal(evaluateEvidence(c.plan,c.tracks,{assessment:doc}).coverage.ready_for_review,false);
  doc.questions=[{question_id:'question-one',claim_ids:['difference'],gap_ids:['measurement-difference'],rationale:'The difference does not affect the verified total; both records remain visible'}];
  const result=evaluateEvidence(c.plan,c.tracks,{assessment:doc});assert(result.coverage.ready_for_review);assert.equal(result.coverage.outcomes[0].status,'conflicted');assert.equal(result.conflicts.length,1);
  t.claims[1].criticality='critical';Object.assign(doc,evidenceBasis(c.plan,c.tracks));
  assert.throws(()=>evaluateEvidence(c.plan,c.tracks,{assessment:doc}),/critical-claim-cannot-be-waived/);
});

test('live checkpoint and canvas expose real issues, ignore forged ready coverage, and require reaggregation',async t=>{
  const c=await setup(t);
  let checkpoint=await inspectCheckpoint(c.workspace,c.runId);assert.equal(checkpoint.stage,'research-blocked');assert.deepEqual(checkpoint.blockers,['critical-claim-unverified:claim-one']);
  await writeJson(c.root,'research-coverage.json',{ready_for_review:true,issues:[]});
  let view=await canvasReview(c.workspace,c.runId,'research');assert.equal(view.can_approve,false);assert(view.blockers.includes('critical-claim-unverified:claim-one'));
  await assessEvidence(c.workspace,c.runId,assessment(c));
  assert.equal((await researchReadiness(c.workspace,c.runId)).state,'aggregate-required');
  await aggregateResearch(c.workspace,c.runId);
  checkpoint=await inspectCheckpoint(c.workspace,c.runId);assert.equal(checkpoint.stage,'research-review');assert.equal(checkpoint.valid,true);
  view=await canvasReview(c.workspace,c.runId,'research');assert(view.can_approve);assert.equal(view.accept[0].id,'verification-claim-one');assert.match(view.accept[0].label,/Single originating/);
  await assert.rejects(fs.stat(path.join(c.root,'research-lock.json')),{code:'ENOENT'});
});

test('assessment retains failures and source tracks; explicit limitations and dual approval are still mandatory',async t=>{
  const c=await setup(t),before=await fs.readFile(path.join(c.root,'research/tracks/facts.json'));
  const failed=await readJson(c.root,'research-coverage.json');
  const saved=await assessEvidence(c.workspace,c.runId,assessment(c));assert.equal(saved.approvals_written,0);
  assert.deepEqual(await readJson(c.root,'research/history/evaluations/'+hash(failed)+'-research-coverage.json'),failed);
  await aggregateResearch(c.workspace,c.runId);
  assert.deepEqual(await fs.readFile(path.join(c.root,'research/tracks/facts.json')),before);
  const reviewed=await reviewInput(c.workspace,c.runId,c.brief);
  const decision={scope:'research-and-requirements',approved_by:'user',decision:'approve',user_message_ref:'synthetic:user',approved_at:new Date().toISOString(),...reviewed,approve_research:true,approve_requirements:true,accepted_gap_ids:[]};
  await assert.rejects(lockResearch(c.workspace,c.runId,c.brief,decision),/gap-acceptance-required/);
  decision.accepted_gap_ids=reviewed.required_gap_ids;await lockResearch(c.workspace,c.runId,c.brief,decision);
  assert((await validateResearchLocks(c.workspace,c.runId)).valid);
  await assert.rejects(assessEvidence(c.workspace,c.runId,assessment(c)),/research-already-locked/);
});

test('derived results bind original data, calculation and result bytes, and refuse drift or path escapes',async t=>{
  const c=sample();c.workspace=await fs.mkdtemp(path.join(os.tmpdir(),'ppt-calculation-'));c.runId='sample';c.root=path.join(c.workspace,'openspec/changes/sample');t.after(()=>fs.rm(c.workspace,{recursive:true,force:true}));
  await initializeRun({workspace:c.workspace,runId:c.runId,input:{intent:'new-deck',text:'Synthetic calculation',reason:'test'}});
  const artifacts=[];
  for(const [role,file,content] of [['data','sample.csv','value\n2\n3\n'],['method','sum.py','print(2+3)\n'],['result','result.json','{"sum":5}\n']]){
    await fs.writeFile(path.join(c.root,file),content);artifacts.push({role,file,sha256:crypto.createHash('sha256').update(content).digest('hex')});
  }
  c.tracks[0].sources[0].content_hash=artifacts[0].sha256;
  await prepareResearch(c.workspace,c.runId,c.brief,c.plan);c.plan=await readJson(c.root,'research-plan.json');await saveTrack(c.workspace,c.runId,c.tracks[0],trackRequestHash(c.plan,'facts'));await aggregateResearch(c.workspace,c.runId);
  const doc=assessment(c);Object.assign(doc.claims[0],{kind:'derived_calculation',method:'Sum the value column',artifacts});
  const bad=structuredClone(doc);bad.claims[0].artifacts[0].sha256='0'.repeat(64);
  await assert.rejects(assessEvidence(c.workspace,c.runId,bad),/calculation-source-binding/);
  const traversal=structuredClone(doc);traversal.claims[0].artifacts[0].file='../sample.csv';
  await assert.rejects(assessEvidence(c.workspace,c.runId,traversal),/invalid-artifact-path/);
  await assessEvidence(c.workspace,c.runId,doc);await aggregateResearch(c.workspace,c.runId);
  assert((await researchReadiness(c.workspace,c.runId)).ready_for_review);
  await fs.writeFile(path.join(c.root,'result.json'),'{"sum":999}\n');
  await assert.rejects(reviewInput(c.workspace,c.runId,c.brief),/calculation-evidence-changed/);
  assert((await inspectCheckpoint(c.workspace,c.runId)).blockers.includes('calculation-evidence-changed:claim-one'));
});
