import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fixture } from './fixtures/research.mjs';
import { reviewLimitations } from '../skills/ppt/scripts/review-limitations.mjs';
import { initializeRun } from '../skills/ppt/scripts/intake.mjs';
import { prepareResearch, aggregateResearch, evaluateEvidence } from '../skills/ppt-research/scripts/research.mjs';
import { canvasReview, approveCanvasReview } from '../skills/ppt/scripts/canvas-review.mjs';
import { readJson, writeJson } from '../skills/_shared/scripts/run-files.mjs';

const approval = view => ({stage:'research',content_hash:view.content_hash,decision:'approve',checks:Object.fromEntries(view.checks.map(c=>[c.id,true])),accepted:view.accept.map(g=>g.id),choice:null,note:'Synthetic review: explicitly accept the current complete list'});
async function setup(t, count=100) {
  const c=fixture(); c.workspace=await fs.mkdtemp(path.join(os.tmpdir(),'ppt-limitation-summary-'));c.runId='sample';c.root=path.join(c.workspace,'openspec/changes/sample');
  t.after(()=>fs.rm(c.workspace,{recursive:true,force:true}));
  c.tracks[0].gaps=Array.from({length:count},(_,i)=>({gap_id:'gap-'+i,question_id:'question-one',severity:'non-critical',category:['sources','data','uncertainty','assets'][i%4],description:'Limitation '+i,safer_wording:'Preserve qualification '+i}));
  await initializeRun({workspace:c.workspace,runId:c.runId,input:{intent:'new-deck',text:'Synthetic batch acceptance',reason:'test'}});
  await prepareResearch(c.workspace,c.runId,c.brief,c.plan);await aggregateResearch(c.workspace,c.runId,c.tracks);return c;
}

test('100 records become bounded category summaries without losing original IDs or different wording',()=>{
  const items=Array.from({length:100},(_,i)=>({id:'gap-'+i,category:i%2?'data':'sources',label:i%2?'Data scope':'Source scope'}));
  const result=reviewLimitations(items);assert.equal(result.record_count,100);assert.equal(result.groups.length,2);assert.equal(result.detail_count,2);
  assert.deepEqual(result.groups.flatMap(g=>g.entries.flatMap(e=>e.ids)).sort(),items.map(i=>i.id).sort());
  items[3].label='A different data qualification';assert.equal(reviewLimitations(items).detail_count,3);
  assert.equal(reviewLimitations([{id:'unclassified',label:'Do not infer a category'}]).groups[0].category,'other');
  assert.equal(reviewLimitations([]),null);
});

test('batch approval still rejects omission, duplicates, extras and false research checks',async t=>{
  const c=await setup(t),view=await canvasReview(c.workspace,c.runId,'research'),input=approval(view);
  assert.equal(view.checks.length,2);assert.equal(view.limitations.groups.length,4);assert.equal(view.accept.length,100);
  for(const accepted of [[],input.accepted.slice(1),[...input.accepted,'extra'],[...input.accepted.slice(1),input.accepted[1]]])
    await assert.rejects(approveCanvasReview(c.workspace,c.runId,{...input,accepted}),/limitations-not-accepted/);
  await assert.rejects(approveCanvasReview(c.workspace,c.runId,{...input,checks:{research:false,requirements:true}}),/observations-required/);
  await assert.rejects(fs.stat(path.join(c.root,'research-lock.json')),{code:'ENOENT'});
  await approveCanvasReview(c.workspace,c.runId,input);
  assert.deepEqual((await readJson(c.root,'research-lock.json')).approval.accepted_gap_ids,input.accepted);
});

test('changed limitation wording invalidates the old batch decision even with identical IDs',async t=>{
  const c=await setup(t,1),old=await canvasReview(c.workspace,c.runId,'research');
  // External fixture mutation models another writer publishing updated evidence; production revisions use their own workflow.
  c.tracks[0].gaps[0].safer_wording='Changed usage restriction';
  const plan=await readJson(c.root,'research-plan.json'),result=evaluateEvidence(plan,c.tracks);
  await writeJson(c.root,'research/tracks/facts.json',c.tracks[0]);await writeJson(c.root,'research-gaps.json',result.gaps);await writeJson(c.root,'research-coverage.json',result.coverage);
  const latest=await canvasReview(c.workspace,c.runId,'research');assert(latest.can_approve);assert.notEqual(latest.content_hash,old.content_hash);
  await assert.rejects(approveCanvasReview(c.workspace,c.runId,approval(old)),/stale-canvas-review/);
  await assert.rejects(fs.stat(path.join(c.root,'research-lock.json')),{code:'ENOENT'});
});

test('critical gaps remain blocking and are never turned into a batch waiver',async t=>{
  const c=fixture();c.tracks[0].gaps=[{gap_id:'core-missing',question_id:'question-one',severity:'critical',category:'data',description:'Mandatory data missing',safer_wording:'No supported replacement'}];
  const result=evaluateEvidence(c.plan,c.tracks);assert(result.coverage.issues.includes('critical-gap:core-missing'));assert.equal(result.coverage.ready_for_review,false);
});
