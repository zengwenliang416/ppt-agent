import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fixture } from './fixtures/research.mjs';
import { setup } from './fixtures/material.mjs';
import { initializeRun } from '../skills/ppt/scripts/intake.mjs';
import { prepareResearch, aggregateResearch, validateResearchLocks, lockResearch } from '../skills/ppt-research/scripts/research.mjs';
import { canvasReview, canvasDecisionContext, approveCanvasReview, canvasOpinion, resolveCanvasOpinion } from '../skills/ppt/scripts/canvas-review.mjs';
import { inspectCheckpoint } from '../skills/ppt/scripts/checkpoint.mjs';
import { editCanvasBrief } from '../skills/ppt/scripts/canvas-brief-edit.mjs';
import { startWorkbench } from '../skills/ppt/scripts/workbench.mjs';
import { readJson, writeJson, hash } from '../skills/_shared/scripts/run-files.mjs';
import { buildMaterialPack } from '../skills/ppt-content/scripts/material-pack.mjs';
import { saveNarrative, validateNarrativeLock } from '../skills/ppt-content/scripts/narrative.mjs';
import { layoutFixture, system } from './fixtures/layout.mjs';
import { layoutRegions } from '../skills/ppt-imagegen/scripts/layout-preview.mjs';

export const approvalInput = view => ({stage:view.stage,content_hash:view.content_hash,decision:'approve',checks:Object.fromEntries(view.checks.map(c=>[c.id,true])),accepted:view.accept.map(g=>g.id),choice:view.choices[0]?.id??null,note:'Synthetic explicit user review; no real business approval'});
async function research(t){const workspace=await fs.mkdtemp(path.join(os.tmpdir(),'ppt-canvas-review-'));t.after(()=>fs.rm(workspace,{recursive:true,force:true}));const c={...fixture(),workspace,runId:'sample',root:path.join(workspace,'openspec/changes/sample')};await initializeRun({workspace,runId:c.runId,input:{intent:'new-deck',text:'合成画布评审测试',reason:'fixture'}});await prepareResearch(workspace,c.runId,c.brief,c.plan);await aggregateResearch(workspace,c.runId,c.tracks);return c;}

test('research review and dual approval are native canvas data, without a standalone HTML',async t=>{
 const c=await research(t),view=await canvasReview(c.workspace,c.runId,'research');assert.equal(view.can_approve,true);assert(view.blocks.some(b=>b.title==='事实与依据'));
 await assert.rejects(fs.stat(path.join(c.root,'research-review.html')),{code:'ENOENT'});
 await approveCanvasReview(c.workspace,c.runId,approvalInput(view));assert.equal((await validateResearchLocks(c.workspace,c.runId)).valid,true);
 assert.equal((await canvasReview(c.workspace,c.runId,'research')).locked,true);
 await assert.rejects(approveCanvasReview(c.workspace,c.runId,approvalInput(view)),/stale/);
 await assert.rejects(fs.stat(path.join(c.root,'research-review.html')),{code:'ENOENT'});
});

test('approval explanation is optional while explicit decision, observations and current contents remain required',async t=>{
 const c=await research(t),v=await canvasReview(c.workspace,c.runId,'research');
 const input={...approvalInput(v),note:''};
 await assert.rejects(approveCanvasReview(c.workspace,c.runId,{...input,decision:'comment'}),/explicit-canvas-approval/);
 await assert.rejects(approveCanvasReview(c.workspace,c.runId,{...input,checks:{}}),/observations/);
 await assert.rejects(approveCanvasReview(c.workspace,c.runId,{...input,note:42}),/explicit-canvas-approval/);
 await assert.rejects(canvasOpinion(c.workspace,c.runId,{stage:'research',content_hash:v.content_hash,decision:'request-changes',note:''}),/invalid-canvas-opinion/);
 await approveCanvasReview(c.workspace,c.runId,input);
 const audit=await readJson(c.root,'workbench/approvals/'+hash(input)+'.json');assert.equal(audit.input.note,'');assert.equal(audit.explanation_provided,false);assert.match(audit.confirmation_summary,/未填写补充说明/);
 assert((await validateResearchLocks(c.workspace,c.runId)).valid);
});

test('decision labels distinguish the research plan and every calibration from final acceptance',async t=>{
 const workspace=await fs.mkdtemp(path.join(os.tmpdir(),'ppt-decision-'));t.after(()=>fs.rm(workspace,{recursive:true,force:true}));
 const c=fixture();c.plan.risks.long_running=true;
 await initializeRun({workspace,runId:'sample',input:{intent:'new-deck',text:'计划确认测试',reason:'synthetic'}});await prepareResearch(workspace,'sample',c.brief,c.plan);
 const v=await canvasReview(workspace,'sample','research');assert.equal(v.decision_context.label,'研究计划');assert.equal(v.phase,'research-plan');assert.match(v.decision_context.effect,/研究成果完成后另行确认/);
 await approveCanvasReview(workspace,'sample',{...approvalInput(v),note:''});
 const root=path.join(workspace,'openspec/changes/sample');await assert.rejects(fs.stat(path.join(root,'research-lock.json')),{code:'ENOENT'});
 const expected={'layout-calibration':'布局校准',layout:'整套布局','final-calibration':'最终画面校准',final:'整套最终画面','editable-page':'本页重建',editable:'整套可编辑稿',delivery:'交付文件',execution:'本次生成请求'};
 for(const[k,label]of Object.entries(expected)){const context=canvasDecisionContext(k);assert.equal(context.label,label);assert(context.entry_label.endsWith('…'));assert(!/本环节/.test(context.entry_label));}
});

test('missing observations, stale data and forged stage never write approval',async t=>{
 const c=await research(t),view=await canvasReview(c.workspace,c.runId,'research');
 await assert.rejects(approveCanvasReview(c.workspace,c.runId,{...approvalInput(view),checks:{}}),/observations/);
 await assert.rejects(canvasReview(c.workspace,c.runId,'../secrets'),/unknown-canvas-stage/);
 const brief=await readJson(c.root,'brief-draft.json');brief.fields.page_budget.value=9;await writeJson(c.root,'brief-draft.json',brief);
 await assert.rejects(approveCanvasReview(c.workspace,c.runId,approvalInput(view)),/stale/);
 await assert.rejects(fs.stat(path.join(c.root,'research-lock.json')),{code:'ENOENT'});
});

test('reject blocks canonical approval, preserved opinion needs changed content or explicit withdrawal',async t=>{
 const c=await research(t),v=await canvasReview(c.workspace,c.runId,'research');const result=await canvasOpinion(c.workspace,c.runId,{stage:'research',content_hash:v.content_hash,decision:'request-changes',note:'受众说明需要修改'});
 await assert.rejects(approveCanvasReview(c.workspace,c.runId,approvalInput(v)),/changes-requested/);
 await assert.rejects(lockResearch(c.workspace,c.runId,c.brief,{scope:'research-and-requirements',decision:'approve',approved_by:'user',approved_at:new Date().toISOString(),user_message_ref:'test',approve_research:true,approve_requirements:true,...v.approval}),/changes-requested/);
 const now=await canvasReview(c.workspace,c.runId,'research');assert.equal(now.content_hash,v.content_hash);
 await assert.rejects(resolveCanvasOpinion(c.workspace,c.runId,{id:result.id,stage:'research',content_hash:now.content_hash,decision:'resolve',note:'still unchanged'}),/new-version/);
 await resolveCanvasOpinion(c.workspace,c.runId,{id:result.id,stage:'research',content_hash:now.content_hash,decision:'withdraw',note:'用户撤回该要求'});
 await approveCanvasReview(c.workspace,c.runId,approvalInput(await canvasReview(c.workspace,c.runId,'research')));
 const state=await readJson(c.root,'workbench/feedback.json');assert.equal(state.items[0].status,'resolved');assert.equal(state.items[0].note,'受众说明需要修改');
});

test('narrative approval binds the selected canonical plan and does not approve page specs',async t=>{
 const c=await setup(t);await buildMaterialPack(c.workspace,c.runId,c.input);
 const plan={candidate_id:'main',framework:'pyramid',rationale:'fixture',core_message:'review',sections:[{section_id:'main',title:'main'}],pages:['setup','proof','climax','resolution','action'].map((role,i)=>({page_id:'p'+i,section_id:'main',role,conclusion:'Conclusion '+i,seconds:60,module_ids:['core']}))};
 await saveNarrative(c.workspace,c.runId,{candidates:[plan],selected_candidate_id:'main'});
 const v=await canvasReview(c.workspace,c.runId,'narrative');assert(v.can_approve);
 assert.equal(v.storyboard.kind,'narrative-storyboard');assert.equal(v.storyboard.pages.length,5);assert.equal(v.storyboard.pages[0].title,'Conclusion 0');assert.match(v.storyboard.pages[0].label,/尚未定稿/);assert.equal(v.images.length,0);
 await assert.rejects(fs.stat(path.join(c.root,'narrative/page-specs.json')),{code:'ENOENT'});
 await approveCanvasReview(c.workspace,c.runId,approvalInput(v));assert((await validateNarrativeLock(c.workspace,c.runId)).lock);
 await assert.rejects(fs.stat(path.join(c.root,'narrative/page-spec-lock.json')),{code:'ENOENT'});
});

test('page sketches preserve semantic geometry and copy without manufacturing provider images',async t=>{
 const c=await layoutFixture(t,pages=>{pages[0].layout.grammar='split';pages[0].layout.regions[1].weight=2;});
 const v=await canvasReview(c.workspace,c.runId,'pages');assert.deepEqual(v.blockers,[]);
 assert.equal(v.storyboard.kind,'layout-sketch');assert.equal(v.images.length,0);
 const page=v.storyboard.pages[0];assert.match(page.label,/待生成/);assert.deepEqual(page.copy,c.pages[0].copy);
 const neutral={...system,margin:48,gap:16};
 assert.deepEqual(page.regions.filter(r=>r.role!=='visual').map(({text,description,...geometry})=>geometry),layoutRegions(c.pages[0],neutral).regions);
 assert.equal(page.regions[0].text,c.pages[0].copy.title);
 assert(page.regions[1].y>page.regions[0].y);
 await assert.rejects(fs.stat(path.join(c.root,'imagegen/layout/composition-state.json')),{code:'ENOENT'});
});

test('live canvas serves JSON review, keeps old HTML out of navigation and denies unauthenticated approval',async t=>{
 const c=await research(t),s=await startWorkbench(c);t.after(s.close);const auth={Authorization:'Bearer '+new URL(s.url).hash.slice(1)};
 assert.equal((await fetch(s.origin+'/review/research')).status,403);
 const res=await fetch(s.origin+'/review/research',{headers:auth});assert.equal(res.status,200);const v=await res.json();assert(!Object.hasOwn(v,'approval'));assert(v.can_approve);
 const html=await(await fetch(s.origin+'/view',{headers:auth})).text();assert(html.includes('canvas-review'));assert(!html.includes('a.href = \'/artifact/\' + review.file'));assert(!html.includes('<iframe'));
 const body=JSON.stringify({type:'approve-review',input:approvalInput(v)});
 assert.equal((await fetch(s.origin+'/operation',{method:'POST',headers:{'Content-Type':'application/json',Origin:s.origin},body})).status,403);
 assert.equal((await fetch(s.origin+'/operation',{method:'POST',headers:{...auth,'Content-Type':'application/json',Origin:s.origin},body})).status,200);
 assert((await readJson(c.root,'research-lock.json')).approval.user_message_ref.startsWith('canvas:'));
});

 test('pending material pack is approved from the native canvas with explicit limitations',async t=>{
 const c=await setup(t);c.input.explicit_review=true;
 assert.equal((await buildMaterialPack(c.workspace,c.runId,c.input)).status,'awaiting-material-decision');
 const v=await canvasReview(c.workspace,c.runId,'materials');assert(v.can_approve);assert(v.accept.length);
 await approveCanvasReview(c.workspace,c.runId,approvalInput(v));
 assert.equal((await canvasReview(c.workspace,c.runId,'materials')).locked,true);
 });

async function editableBrief(t){const workspace=await fs.mkdtemp(path.join(os.tmpdir(),'ppt-brief-edit-'));t.after(()=>fs.rm(workspace,{recursive:true,force:true}));const c={...fixture(),workspace,runId:'sample',root:path.join(workspace,'openspec/changes/sample')};await initializeRun({workspace,runId:c.runId,input:{intent:'new-deck',text:'合成需求修改测试',reason:'fixture'}});await writeJson(c.root,'brief-draft.json',c.brief);return c;}
test('feedback to brief edit preserves provenance/history, requires explicit resolution and no approval',async t=>{
 const c=await editableBrief(t),v=await canvasReview(c.workspace,c.runId,'research');assert(v.editor.enabled);
 const item=await canvasOpinion(c.workspace,c.runId,{stage:'research',content_hash:v.content_hash,decision:'request-changes',note:'我想修改整体的受众和场景'});
 const result=await editCanvasBrief(c.workspace,c.runId,{stage:'research',content_hash:v.content_hash,fields:{audience:'产品决策者',use_context:'内部产品评审'}});
 const after=await readJson(c.root,'brief-draft.json');assert.equal(after.fields.audience.value,'产品决策者');assert.equal(after.fields.audience.origin,'user_explicit');assert.deepEqual(after.fields.purpose,c.brief.fields.purpose);
 const history=await readJson(c.root,'workbench/brief-edits/'+result.revision_id+'.json');assert.deepEqual(history.before,c.brief);assert.equal(result.approvals_written,0);
 assert.equal((await readJson(c.root,'workbench/feedback.json')).items[0].status,'open');
 await assert.rejects(prepareResearch(c.workspace,c.runId,c.brief,c.plan),/brief-changed-since-proposal/);
 const next=await canvasReview(c.workspace,c.runId,'research');assert.notEqual(next.content_hash,v.content_hash);
 await resolveCanvasOpinion(c.workspace,c.runId,{id:item.id,stage:'research',content_hash:next.content_hash,decision:'resolve',note:'已核对受众和场景'});
 await prepareResearch(c.workspace,c.runId,after,c.plan);assert.equal((await canvasReview(c.workspace,c.runId,'research')).editor.enabled,false);
 await assert.rejects(fs.stat(path.join(c.root,'research-lock.json')),{code:'ENOENT'});
});
test('brief edits reject stale versions, forged fields and prepared research without overwriting',async t=>{
 const c=await editableBrief(t),v=await canvasReview(c.workspace,c.runId,'research');
 await assert.rejects(editCanvasBrief(c.workspace,c.runId,{stage:'research',content_hash:v.content_hash,fields:{approved:true}}),/unknown-brief-edit-field/);
 await editCanvasBrief(c.workspace,c.runId,{stage:'research',content_hash:v.content_hash,fields:{audience:'新的受众'}});
 await assert.rejects(editCanvasBrief(c.workspace,c.runId,{stage:'research',content_hash:v.content_hash,fields:{audience:'旧表单'}}),/stale-canvas-review/);
 const current=await readJson(c.root,'brief-draft.json');await prepareResearch(c.workspace,c.runId,current,c.plan);
 await assert.rejects(editCanvasBrief(c.workspace,c.runId,{stage:'research',content_hash:(await canvasReview(c.workspace,c.runId,'research')).content_hash,fields:{audience:'越过研究变更'}}),/requires-research-revision/);
 assert.deepEqual(await readJson(c.root,'brief-draft.json'),current);
});

test('empty resolution note permits explicit resolve after changes, then initial brief confirmation enables research without approving results',async t=>{
 const c=await editableBrief(t);c.brief.fields.language={value:'简体中文',origin:'user_explicit'};await writeJson(c.root,'brief-draft.json',c.brief);
 const v=await canvasReview(c.workspace,c.runId,'research');assert.equal(v.phase,'brief');assert(v.can_approve);
 const item=await canvasOpinion(c.workspace,c.runId,{stage:'research',content_hash:v.content_hash,decision:'request-changes',note:'受众填写错误'});
 await assert.rejects(resolveCanvasOpinion(c.workspace,c.runId,{id:item.id,stage:'research',content_hash:v.content_hash,decision:'resolve',note:''}),/new-version/);
 await editCanvasBrief(c.workspace,c.runId,{stage:'research',content_hash:v.content_hash,fields:{audience:'手机行业与使用者'}});
 const edited=await canvasReview(c.workspace,c.runId,'research');assert.equal(edited.can_approve,false);
 await resolveCanvasOpinion(c.workspace,c.runId,{id:item.id,stage:'research',content_hash:edited.content_hash,decision:'resolve',note:''});
 const ready=await canvasReview(c.workspace,c.runId,'research');assert(ready.can_approve);await approveCanvasReview(c.workspace,c.runId,approvalInput(ready));
 assert.equal((await inspectCheckpoint(c.workspace,c.runId)).next_step,'flow-02-research-prepare');
 for(const file of ['research-lock.json','requirements-lock.json'])await assert.rejects(fs.stat(path.join(c.root,file)),{code:'ENOENT'});
 const confirmed=await canvasReview(c.workspace,c.runId,'research');assert(confirmed.locked);assert.equal(confirmed.phase,'brief');
 await editCanvasBrief(c.workspace,c.runId,{stage:'research',content_hash:confirmed.content_hash,fields:{audience:'再次修改受众'}});
 const revised=await canvasReview(c.workspace,c.runId,'research');assert.equal(revised.locked,false);assert(revised.can_approve);
 await assert.rejects(prepareResearch(c.workspace,c.runId,await readJson(c.root,'brief-draft.json'),c.plan),/brief-confirmation-stale/);
});
test('withdrawing still requires a reason; incomplete initial brief cannot be confirmed',async t=>{
 const c=await editableBrief(t),v=await canvasReview(c.workspace,c.runId,'research');assert.equal(v.can_approve,false);assert(v.blockers.some(b=>b.includes('语言')));
 const item=await canvasOpinion(c.workspace,c.runId,{stage:'research',content_hash:v.content_hash,decision:'comment',note:'测试意见'});
 await assert.rejects(resolveCanvasOpinion(c.workspace,c.runId,{id:item.id,stage:'research',content_hash:v.content_hash,decision:'withdraw',note:''}),/withdrawal-reason-required/);
});

test('optional exclusions may be cleared while required fields stay protected',async t=>{
 const c=await editableBrief(t);c.brief.fields.exclusions={value:'旧的选填内容',origin:'user_explicit'};await writeJson(c.root,'brief-draft.json',c.brief);
 let v=await canvasReview(c.workspace,c.runId,'research');await editCanvasBrief(c.workspace,c.runId,{stage:'research',content_hash:v.content_hash,fields:{exclusions:''}});
 assert(!Object.hasOwn((await readJson(c.root,'brief-draft.json')).fields,'exclusions'));v=await canvasReview(c.workspace,c.runId,'research');
 await assert.rejects(editCanvasBrief(c.workspace,c.runId,{stage:'research',content_hash:v.content_hash,fields:{audience:''}}),/invalid-brief-edit-value/);
});
test('confirming unchanged suggestions records user acceptance and proceeds to research using latest provenance',async t=>{
 const c=await editableBrief(t);c.brief.fields.language={value:'简体中文',origin:'model_suggestion',evidence_ref:'proposal'};
 for(const field of Object.values(c.brief.fields)){field.origin='model_suggestion';field.evidence_ref='proposal';}await writeJson(c.root,'brief-draft.json',c.brief);
 let v=await canvasReview(c.workspace,c.runId,'research');await editCanvasBrief(c.workspace,c.runId,{stage:'research',content_hash:v.content_hash,fields:{audience:'已调整的受众'}});
 v=await canvasReview(c.workspace,c.runId,'research');assert(v.can_approve);await approveCanvasReview(c.workspace,c.runId,approvalInput(v));
 const latest=await readJson(c.root,'brief-draft.json');assert(Object.values(latest.fields).every(f=>f.origin==='user_explicit'));
 const confirmation=await readJson(c.root,'brief-confirmation.json');assert.equal(confirmation.brief_hash,hash(latest));
 const prepared=await prepareResearch(c.workspace,c.runId,latest,c.plan);assert.notEqual(prepared.status,'clarification-required');
 await assert.rejects(fs.stat(path.join(c.root,'research-lock.json')),{code:'ENOENT'});
});
