import { assert, hash, record, runDirectory, optionalJson, writeJson, withWriter, rejectCredentials } from '../../_shared/scripts/run-files.mjs';
import { INTAKE_FIELDS, validateBrief } from '../../ppt-research/scripts/research.mjs';

// Editing user requirements is separate from accepting research or approving a deck.
export async function briefEditor(root) {
  const brief=await optionalJson(root,'brief-draft.json');
  const locked=Boolean(await optionalJson(root,'research-lock.json'))||Boolean(await optionalJson(root,'requirements-lock.json'));
  const planned=Boolean(await optionalJson(root,'research-plan.json'));
  return {kind:'brief',enabled:!locked&&!planned,reason:locked?'需求已有批准记录，修改需先评估研究与后续页面的影响。':planned?'当前需求已纳入研究计划，修改需先评估对计划的影响。':null,
    fields:Object.entries(INTAKE_FIELDS).sort(([a],[b])=>{const priority=['audience','use_context','purpose'];return (priority.includes(a)?priority.indexOf(a):3)-(priority.includes(b)?priority.indexOf(b):3);}).map(([name,spec])=>({...spec,name,value:brief?.fields?.[name]?.value??''}))};
}
export async function editCanvasBrief(workspace,runId,input) {
  rejectCredentials(input);
  assert(record(input)&&Object.keys(input).every(k=>['stage','content_hash','fields'].includes(k))&&input.stage==='research'&&record(input.fields)&&Object.keys(input.fields).length,'invalid-canvas-brief-edit');
  const root=await runDirectory(workspace,runId);
  return withWriter(root,async()=>{
    const editor=await briefEditor(root);assert(editor.enabled,'brief-edit-requires-research-revision');
    const {canvasReview}=await import('./canvas-review.mjs');
    const view=await canvasReview(workspace,runId,'research');assert(input.content_hash===view.content_hash,'stale-canvas-review');
    const before=await optionalJson(root,'brief-draft.json')??{schema_version:1,fields:{}};
    const after=structuredClone(before),changed=[];
    for(const [name,raw] of Object.entries(input.fields)){
      const spec=INTAKE_FIELDS[name];assert(spec,'unknown-brief-edit-field');let value=raw;
      if(!spec.required&&typeof value==='string'&&!value.trim()){
        if(Object.hasOwn(after.fields,name)){delete after.fields[name];changed.push(name);}continue;
      }
      if(spec.kind==='number')assert(Number.isInteger(value)&&value>0&&value<=1000,'invalid-presentation-budget');
      else if(spec.kind==='select')assert(spec.options.includes(value),'invalid-confidentiality');
      else {assert(typeof value==='string'&&value.trim()&&value.length<=2000,'invalid-brief-edit-value');value=value.trim();}
      if(hash(before.fields[name]?.value??null)===hash(value))continue;
      after.fields[name]={value,origin:'user_explicit'};changed.push(name);
    }
    assert(changed.length,'no-brief-changes');validateBrief(after);
    const revision={schema_version:1,actor:'user',stage:'research',before,after,changed_fields:changed,source_hash:view.content_hash,edited_at:new Date().toISOString(),approvals_written:0};
    const revisionId=hash(revision);
    // Write immutable history first; feedback stays open until the user verifies the result.
    await writeJson(root,'workbench/brief-edits/'+revisionId+'.json',revision);
    await writeJson(root,'workbench/brief-edit-state.json',{schema_version:1,revision_id:revisionId,brief_hash:hash(after)});
    await writeJson(root,'brief-draft.json',after);
    return {status:'brief-edited',revision_id:revisionId,changed_fields:changed,approvals_written:0};
  });
}

export async function confirmCanvasBrief(workspace,runId,input) {
  const root=await runDirectory(workspace,runId);
  return withWriter(root,async()=>{
    const {assertNoCanvasRejections}=await import('../../_shared/scripts/workbench-feedback.mjs');await assertNoCanvasRejections(root);
    const {canvasReview}=await import('./canvas-review.mjs');const view=await canvasReview(workspace,runId,'research');
    assert(view.phase==='brief'&&view.can_approve&&view.content_hash===input.content_hash,'stale-canvas-review');
    assert(input.decision==='approve'&&(input.note===undefined||typeof input.note==='string'&&input.note.length<=2000),'explicit-canvas-approval-required');
    assert(input.checks?.brief===true&&Object.keys(input.checks).length===1,'canvas-observations-required');
    const brief=await optionalJson(root,'brief-draft.json');
    const confirmed=structuredClone(brief);
    for(const field of Object.values(confirmed.fields))if(field.origin==='model_suggestion')field.origin='user_explicit';
    const confirmation={schema_version:1,source_brief_hash:hash(brief),scope:'initial-brief',decision:'confirm',approved_by:'user',brief_hash:hash(confirmed),user_message_ref:'canvas:'+hash(input),note:input.note?.trim()??'',confirmed_at:new Date().toISOString()};
    await writeJson(root,'workbench/brief-confirmations/'+hash(confirmation)+'.json',{...confirmation,before:brief,after:confirmed});
    const editState=await optionalJson(root,'workbench/brief-edit-state.json');
    if(editState)await writeJson(root,'workbench/brief-edit-state.json',{...editState,brief_hash:hash(confirmed)});
    await writeJson(root,'brief-draft.json',confirmed);
    await writeJson(root,'brief-confirmation.json',confirmation);
    return {status:'brief-confirmed',next_step:'flow-02-research-prepare',research_approvals_written:0};
  });
}
