import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { layoutFixture } from './fixtures/layout.mjs';
import { hash, readJson, writeJson, optionalJson } from '../skills/_shared/scripts/run-files.mjs';
import { readRevisionSnapshot } from '../skills/ppt-content/scripts/narrative-revision-files.mjs';
import { previewNarrativeRevision, writeRevisionReview, recoverNarrativeRevision, applyNarrativeRevision } from '../skills/ppt/scripts/amend-narrative.mjs';
import { canvasReview, canvasOpinion } from '../skills/ppt/scripts/canvas-review.mjs';
import { editPageDesign } from '../skills/ppt/scripts/canvas-page-design.mjs';
import { workbenchSnapshot } from '../skills/ppt/scripts/workbench-model.mjs';
import { startWorkbench } from '../skills/ppt/scripts/workbench.mjs';
import { materialIdentity, captureMaterial, applyMaterial, applyMaterialSubmission } from '../skills/ppt/scripts/workbench-material.mjs';

const approvedFiles = ['narrative/narrative-plan.json', 'narrative/narrative-lock.json', 'narrative/page-specs.json', 'narrative/page-spec-lock.json'];
const upstreamFiles = ['research-lock.json', 'requirements-lock.json', 'style-lock.json', 'materials/material-freeze.json'];
const bytes = async (c, files) => Object.fromEntries(await Promise.all(files.map(async f => [f, await fs.readFile(path.join(c.root, f), 'utf8').catch(e => { if(e.code==='ENOENT')return null;throw e; })])));
const read = (c, name) => optionalJson(c.root, 'narrative/' + name);
const receipt = (c, id) => readJson(c.root, 'workbench/material-receipts/' + id + '.json');

async function setup(t) {
  const c = await layoutFixture(t, () => {}, async () => {}, pages => {
    pages[0].visual_plan.structured_objects.push({id:'existing-formula',type:'formula',label:'既有公式',expression:'a = b + c',x:720,y:88,width:512,height:50});
  });
  c.root=await fs.realpath(c.root);
  return c;
}

async function request(c, label = '候选绑定数据表') {
  const plan = await read(c, 'narrative-plan.json'), page = structuredClone(plan.pages[0]);
  page.visual_plan.structured_objects.push({id:'bound-table',type:'table',label,dataset_id:'metrics',columns:['name','value'],
    column_labels:['样本','数值'],row_indices:[0],x:720,y:160,width:512,height:180});
  return {schema_version:1,kind:'narrative',operation:{schema_version:1,type:'edit-narrative-page',actor:'user',
    before_hash:hash(plan),page_id:page.page_id,value:page,timestamp:new Date().toISOString(),reason:'Synthetic controlled binding revision; no business approval'}};
}

async function preview(c, r = null) {
  const proposal = await previewNarrativeRevision(c.workspace,c.runId,r ?? await request(c));
  await writeRevisionReview(c.workspace,c.runId,proposal);
  return proposal;
}

async function submission(c) {
  const view=await canvasReview(c.workspace,c.runId,'narrative-revision');
  assert.equal(view.can_approve,true,JSON.stringify(view.blockers));
  return {id:crypto.randomUUID(),operation:{schema_version:1,run_id:c.runId,actor:'user',submitted_at:new Date().toISOString(),
    base_snapshot_hash:view.snapshot_hash,type:'approve-review',input:{stage:'narrative-revision',content_hash:view.content_hash,
      decision:'approve',checks:Object.fromEntries(view.checks.map(c=>[c.id,true])),accepted:[],choice:view.revision.review_hash,note:'Synthetic user confirmation only'}}};
}

async function save(c, s, drafts = {}, extra = {}) {
  const state={schema_version:1,run_id:c.runId,material_id:materialIdentity(c.root),updated_at:new Date().toISOString(),drafts,submission:s,...extra};
  const file=path.join(c.workspace,crypto.randomUUID()+'.json');await fs.writeFile(file,JSON.stringify(state));return file;
}

test('workbench revision: official preview changes the canvas snapshot and exposes full binding diff while approved bytes remain unchanged', async t => {
  const c=await setup(t), before=await bytes(c,approvedFiles), snapshot=await workbenchSnapshot(c.workspace,c.runId);
  const p=await preview(c), view=await canvasReview(c.workspace,c.runId,'narrative-revision');
  assert.notEqual((await workbenchSnapshot(c.workspace,c.runId)).snapshot_hash,snapshot.snapshot_hash);
  assert.equal(view.snapshot_hash,(await workbenchSnapshot(c.workspace,c.runId)).snapshot_hash);
  assert.equal(view.can_approve,true);assert.equal(view.revision.review_hash,p.review_hash);assert.equal(view.revision.request_hash,p.review.request_hash);
  assert.deepEqual(view.revision.impact.invalidated_locks,['narrative','page-specs']);
  assert.deepEqual(view.revision.impact.changed_page_ids,['page-1']);
  assert.deepEqual(view.revision.impact.reusable_page_ids,['page-2','page-3','page-4','page-5']);
  assert.deepEqual(view.revision.preserved.unchanged_page_ids,['page-2','page-3','page-4','page-5']);
  assert.deepEqual(view.revision.changes[0].changed_fields,['visual_plan']);
  assert.deepEqual(view.revision.changes[0].before,p.source['narrative-plan.json'].pages[0]);
  assert.deepEqual(view.revision.changes[0].after,p.target['narrative-plan.json'].pages[0]);
  const objects=view.revision.changes[0].after.visual_plan.structured_objects;
  assert.deepEqual(objects[0],view.revision.changes[0].before.visual_plan.structured_objects[0]);
  assert.deepEqual(objects[1],p.request.operation.value.visual_plan.structured_objects[1]);
  for(const stage of ['narrative','pages'])assert((await canvasReview(c.workspace,c.runId,stage)).next_actions.some(a=>a.stage==='narrative-revision'));
  assert.deepEqual(await bytes(c,approvedFiles),before);
});

test('workbench revision: draft capture cannot approve; exact submitted proposal reopens only its locks and retains source, upstream and idempotent receipt', async t => {
  const c=await setup(t), source=await readRevisionSnapshot(c.root), upstream=await bytes(c,upstreamFiles);
  const p=await preview(c), view=await canvasReview(c.workspace,c.runId,'narrative-revision');
  const draft=await save(c,null,{['narrative-revision/'+view.content_hash]:{checks:{'revision-changes':true,'revision-impact':true}}});
  await captureMaterial(c.workspace,c.runId,draft);
  assert.equal((await applyMaterial(c.workspace,c.runId,draft)).status,'drafts-captured');
  assert.deepEqual(await readRevisionSnapshot(c.root),source);
  const s=await submission(c), file=await save(c,s), applied=await applyMaterial(c.workspace,c.runId,file);
  assert.equal(applied.status,'material-applied');
  const state=await read(c,'revision-state.json'), record=await read(c,'revisions/'+state.revision_hash+'.json');
  assert.equal(state.status,'complete');assert.deepEqual(record.source,source);
  assert.equal(record.decision.review_hash,p.review_hash);assert.equal(record.decision.scope,'narrative-revision');
  assert.deepEqual(await readRevisionSnapshot(c.root),p.target);
  assert.equal(await read(c,'narrative-lock.json'),null);assert.equal(await read(c,'page-spec-lock.json'),null);
  assert.equal(await read(c,'page-specs.json'),null);
  assert.deepEqual(await bytes(c,upstreamFiles),upstream);
  assert.deepEqual(await read(c,'history/plan-'+hash(source['narrative-plan.json'])+'.json'),source['narrative-plan.json']);
  const recorded=await receipt(c,s.id);
  assert.equal((await applyMaterial(c.workspace,c.runId,file)).status,'already-applied');
  assert.deepEqual(await receipt(c,s.id),recorded);
  assert.deepEqual(await readRevisionSnapshot(c.root),p.target);
  assert.equal((await canvasReview(c.workspace,c.runId,'narrative-revision')).revision.status,'applied');
});

test('workbench revision: replacing the official proposal invalidates prior confirmation and preserves both proposal histories', async t => {
  const c=await setup(t), source=await bytes(c,approvedFiles), first=await preview(c), s=await submission(c);
  const second=await preview(c,await request(c,'另一个需要明确确认的绑定表'));
  assert.notEqual(second.review_hash,first.review_hash);
  await assert.rejects(applyMaterial(c.workspace,c.runId,await save(c,s)),/stale-workbench-operation/);
  const r=await receipt(c,s.id);assert.equal(r.status,'stale');assert.equal(r.dispatched,false);
  assert.deepEqual(await read(c,'revision-proposals/'+hash(first)+'.json'),first);
  assert.deepEqual(await read(c,'revision-proposals/'+hash(second)+'.json'),second);
  assert.deepEqual(await bytes(c,approvedFiles),source);
});

test('workbench revision: self-consistent forged target and cross-run proposal are blocked rather than trusted as approved previews', async t => {
  const c=await setup(t), source=await bytes(c,approvedFiles), p=await preview(c);
  // Disk JSON has no shared object references between request and target.
  const forged=JSON.parse(JSON.stringify(p));forged.target['narrative-plan.json'].pages[0].visual_plan.intent='Undisclosed extra edit';
  forged.review.target_hash=hash(forged.target);forged.review_hash=hash(forged.review);
  await writeJson(c.root,'narrative/revision-review.json',forged);
  let view=await canvasReview(c.workspace,c.runId,'narrative-revision');
  assert.equal(view.can_approve,false);assert.equal(view.revision.status,'blocked');assert.match(view.blockers.join(','),/stale-revision-preview/);
  const foreign=structuredClone(p);foreign.review.run_id='different-run';foreign.review_hash=hash(foreign.review);
  await writeJson(c.root,'narrative/revision-review.json',foreign);
  view=await canvasReview(c.workspace,c.runId,'narrative-revision');
  assert.equal(view.can_approve,false);assert.match(view.blockers.join(','),/revision-run-mismatch/);
  await writeJson(c.root,'narrative/revision-review.json',p);
  const s=await submission(c);s.operation.run_id='different-run';
  await assert.rejects(applyMaterialSubmission(c.workspace,c.runId,s),/invalid-material-operation/);
  assert.deepEqual(await bytes(c,approvedFiles),source);
});

test('workbench revision: service submission requires exact proposal hash and original snapshot; payload conflicts cannot overwrite receipts', async t => {
  const c=await setup(t);await preview(c);const source=await bytes(c,approvedFiles);
  const wrong=await submission(c);wrong.operation.input.choice='0'.repeat(64);
  await assert.rejects(applyMaterialSubmission(c.workspace,c.runId,wrong),/stale-revision-decision/);
  assert.equal((await receipt(c,wrong.id)).dispatched,false);
  assert.deepEqual(await bytes(c,approvedFiles),source);
  const stale=await submission(c);stale.operation.base_snapshot_hash='1'.repeat(64);
  await assert.rejects(applyMaterialSubmission(c.workspace,c.runId,stale),/stale-workbench-operation/);
  const s=await submission(c), result=await applyMaterialSubmission(c.workspace,c.runId,s);
  assert.equal(result.status,'material-applied');assert.equal(result.receipt.operation_hash,hash(s.operation));assert.deepEqual(result.receipt.operation,s.operation);
  const replay=await applyMaterialSubmission(c.workspace,c.runId,s);
  assert.equal(replay.status,'already-applied');assert.deepEqual(replay.receipt,result.receipt);
  const variant=structuredClone(s);variant.operation.input.note='Changed after confirmation';
  await assert.rejects(applyMaterialSubmission(c.workspace,c.runId,variant),/material-submission-changed/);
  assert.deepEqual(await receipt(c,s.id),result.receipt);
});

test('workbench revision: approved page design edit prepares the same official proposal without mutating approved artifacts', async t => {
  const c=await setup(t), before=await bytes(c,approvedFiles), r=await request(c);
  const result=await editPageDesign(c.workspace,c.runId,{before_hash:r.operation.before_hash,page_id:r.operation.page_id,design:r.operation.value.visual_plan});
  assert.equal(result.status,'revision-preview-ready');assert.equal(result.stage,'narrative-revision');assert.equal(result.approvals_written,0);assert.equal(result.provider_requests,0);
  const p=await read(c,'revision-review.json');assert.equal(p.review_hash,result.review_hash);
  assert.deepEqual(p.target['narrative-plan.json'].pages[0].visual_plan,r.operation.value.visual_plan);
  assert.equal((await canvasReview(c.workspace,c.runId,'narrative-revision')).can_approve,true);
  assert.deepEqual(await bytes(c,approvedFiles),before);
});

test('workbench revision: a complete set of designs is reviewed and applied as one hash-bound transaction', async t => {
  const c=await setup(t), source=await readRevisionSnapshot(c.root), plan=await read(c,'narrative-plan.json');
  const designs=plan.pages.map((page,index)=>({page_id:page.page_id,design:{
    ...structuredClone(page.visual_plan),intent:'Synthetic revised design '+index
  }}));
  const request={schema_version:1,kind:'narrative',operation:{schema_version:1,type:'set-page-designs',actor:'user',
    before_hash:hash(plan),value:designs,timestamp:new Date().toISOString(),reason:'Synthetic batch revision'}};
  for(const value of [designs.slice(1),[designs[0],designs[0],...designs.slice(2)]]) {
    await assert.rejects(previewNarrativeRevision(c.workspace,c.runId,{...request,operation:{...request.operation,value}}),/complete-page-designs-required/);
  }
  const invalid=structuredClone(request);invalid.operation.value[0].design.copy.conclusion='Changed conclusion';
  await assert.rejects(previewNarrativeRevision(c.workspace,c.runId,invalid),/visual-plan-copy-mismatch/);
  const p=await preview(c,request), view=await canvasReview(c.workspace,c.runId,'narrative-revision');
  assert.equal(view.can_approve,true);
  assert.deepEqual(view.revision.impact.changed_page_ids,plan.pages.map(page=>page.page_id));
  assert.equal(view.revision.changes.length,plan.pages.length);
  assert.equal(view.storyboard.pages.length,plan.pages.length);
  assert.equal(view.storyboard.pages[0].design.intent,designs[0].design.intent);
  assert.deepEqual(await readRevisionSnapshot(c.root),source);
  const s=await submission(c), result=await applyMaterialSubmission(c.workspace,c.runId,s);
  assert.equal(result.status,'material-applied');
  const state=await read(c,'revision-state.json'), record=await read(c,'revisions/'+state.revision_hash+'.json');
  assert.deepEqual(record.source,source);
  assert.deepEqual((await read(c,'narrative-plan.json')).pages.map(page=>page.visual_plan),designs.map(item=>item.design));
  assert.equal(await read(c,'narrative-lock.json'),null);
  assert.equal(await read(c,'page-specs.json'),null);
  assert.equal(record.decision.review_hash,p.review_hash);
  assert.equal((await applyMaterialSubmission(c.workspace,c.runId,s)).status,'already-applied');
});

test('workbench revision: interrupted canonical write uses original recovery journal and blocks same-proposal replay even under a new submission id', async t => {
  const c=await setup(t), upstream=await bytes(c,upstreamFiles), p=await preview(c), s=await submission(c), file=await save(c,s);
  const rename=fs.rename, target=path.join(c.root,'narrative/page-specs.json');
  const fault=t.mock.method(fs,'rename',async(from,to)=>{if(to===target)throw Object.assign(Error('synthetic-revision-write-failure'),{code:'EIO'});return rename(from,to);});
  await assert.rejects(applyMaterial(c.workspace,c.runId,file),{code:'EIO'});fault.mock.restore();
  const r=await receipt(c,s.id);assert.equal(r.status,'outcome-unknown');assert.equal(r.automatic_retry,false);
  assert.equal((await read(c,'revision-state.json')).status,'pending');
  const view=await canvasReview(c.workspace,c.runId,'narrative-revision');assert.equal(view.can_approve,false);assert.match(view.blockers.join(','),/narrative-revision-recovery-required/);
  const replay={...s,id:crypto.randomUUID()};
  await assert.rejects(applyMaterialSubmission(c.workspace,c.runId,replay),/material-submission-outcome-unknown/);
  const recovered=await recoverNarrativeRevision(c.workspace,c.runId);assert.equal(recovered.status,'narrative_review');
  assert.deepEqual(await readRevisionSnapshot(c.root),p.target);assert.deepEqual(await bytes(c,upstreamFiles),upstream);
  assert.equal((await recoverNarrativeRevision(c.workspace,c.runId)).already_complete,true);
  await assert.rejects(applyMaterial(c.workspace,c.runId,file),/material-submission-outcome-unknown/);
  await assert.rejects(applyMaterialSubmission(c.workspace,c.runId,{...s,id:crypto.randomUUID()}),/material-submission-outcome-unknown/);
  assert.deepEqual(await receipt(c,s.id),r);
});

test('workbench revision: writer rechecks rejection and full snapshot after the proposal was reviewed', async t => {
  const c=await setup(t), p=await preview(c), view=await canvasReview(c.workspace,c.runId,'narrative-revision');
  const before=await bytes(c,approvedFiles), d={scope:'narrative-revision',decision:'approve',approved_by:'user',
    approved_at:new Date().toISOString(),user_message_ref:'synthetic:writer-preflight-race',review_hash:p.review_hash};
  const options={review_file_hash:hash(p),snapshot_hash:view.snapshot_hash};
  await canvasOpinion(c.workspace,c.runId,{stage:'narrative-revision',content_hash:view.content_hash,decision:'comment',note:'Synthetic intervening comment'});
  await assert.rejects(applyNarrativeRevision(c.workspace,c.runId,p.request,d,options),/stale-workbench-operation/);
  const current=await canvasReview(c.workspace,c.runId,'narrative-revision');
  await canvasOpinion(c.workspace,c.runId,{stage:'narrative-revision',content_hash:current.content_hash,decision:'request-changes',note:'Synthetic request to revise the shown proposal'});
  assert.equal((await read(c,'revision-review.json')).review_hash,p.review_hash);
  await assert.rejects(applyNarrativeRevision(c.workspace,c.runId,p.request,d,options),/canvas-changes-requested/);
  assert.deepEqual(await bytes(c,approvedFiles),before);
});

test('workbench revision: portable unknown-result history without a server receipt blocks replay with either original or fresh id', async t => {
  const c=await setup(t);await preview(c);const s=await submission(c), before=await bytes(c,approvedFiles);
  const history={...s,status:'outcome-unknown',error:'synthetic-network-result-unknown',recorded_at:new Date().toISOString()};
  const file=await save(c,s,{}, {submission_history:[history]});
  await assert.rejects(applyMaterial(c.workspace,c.runId,file),/material-submission-outcome-unknown/);
  assert.equal(await optionalJson(c.root,'workbench/material-receipts/'+s.id+'.json'),null);
  await assert.rejects(applyMaterialSubmission(c.workspace,c.runId,{...s,id:crypto.randomUUID()}),/material-submission-outcome-unknown/);
  assert.deepEqual(await bytes(c,approvedFiles),before);
});

test('workbench revision: HTTP rejects another material identity and bare approval without dispatch',async t=>{
  const c=await setup(t);await preview(c);const s=await submission(c),before=await bytes(c,approvedFiles);
  const server=await startWorkbench({workspace:c.workspace,runId:c.runId});t.after(()=>server.close());
  const url=new URL(server.url),headers={'Content-Type':'application/json',Origin:url.origin,Authorization:'Bearer '+url.hash.slice(1)};
  const foreign=await fetch(url.origin+'/material-operation',{method:'POST',headers,body:JSON.stringify({material_id:'0'.repeat(64),submission:s})});
  assert.equal(foreign.status,409);assert.equal((await foreign.json()).error,'wrong-workbench-material');
  const bare=await fetch(url.origin+'/operation',{method:'POST',headers,body:JSON.stringify({type:'approve-review',input:s.operation.input})});
  assert.equal(bare.status,409);assert.equal((await bare.json()).error,'material-submission-required');
  assert.equal(await optionalJson(c.root,'workbench/material-receipts/'+s.id+'.json'),null);
  assert.deepEqual(await bytes(c,approvedFiles),before);
});
