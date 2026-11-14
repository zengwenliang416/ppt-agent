import { assert, hash, record, optionalJson } from '../../_shared/scripts/run-files.mjs';
import { narrativeContext, readNarrativeDraft, applyNarrativeOperation } from '../../ppt-content/scripts/narrative.mjs';
import { validateVisualPlan } from '../../_shared/scripts/page-visual-plan.mjs';
import { previewNarrativeRevision, writeRevisionReview } from './amend-narrative.mjs';

export async function editPageDesign(workspace,runId,input){
  assert(record(input)&&Object.keys(input).every(k=>['before_hash','page_id','design'].includes(k)),'invalid-page-design-edit');
  const ctx=await narrativeContext(workspace,runId),{plan}=await readNarrativeDraft(ctx);
  assert(hash(plan)===input.before_hash,'stale-page-design');
  const page=plan.pages.find(p=>p.page_id===input.page_id);assert(page,'unknown-page-id');
  validateVisualPlan(input.design,page.conclusion);
  const operation={schema_version:1,type:'edit-narrative-page',actor:'user',reason:'用户在总画布修改逐页生成方案',timestamp:new Date().toISOString(),before_hash:input.before_hash,page_id:page.page_id,value:{...page,visual_plan:input.design}};
  if(await optionalJson(ctx.root,'narrative/narrative-lock.json')){
    const proposal=await previewNarrativeRevision(workspace,runId,{schema_version:1,kind:'narrative',operation});
    await writeRevisionReview(workspace,runId,proposal);
    return {status:'revision-preview-ready',stage:'narrative-revision',review_hash:proposal.review_hash,impact:proposal.review.impact,approvals_written:0,provider_requests:0};
  }
  return applyNarrativeOperation(workspace,runId,operation);
}

// A display change is a narrative edit: it never authorizes an image or approves a page.
export async function editSourceDisplay(workspace, runId, input) {
  assert(record(input) && Object.keys(input).every(k => ['before_hash', 'source_display', 'annotations'].includes(k)) &&
    ['show', 'hide'].includes(input.source_display) && (!Object.hasOwn(input, 'annotations') || record(input.annotations)), 'invalid-source-display-edit');
  const ctx = await narrativeContext(workspace, runId), { plan } = await readNarrativeDraft(ctx);
  assert(hash(plan) === input.before_hash, 'stale-source-display');
  const operation = { schema_version: 1, type: 'set-source-display', actor: 'user',
    reason: '用户在叙事工作台修改整套来源显示方式与语义标记', timestamp: new Date().toISOString(), before_hash: input.before_hash,
    value: { source_display: input.source_display, ...(Object.hasOwn(input, 'annotations') ? { annotations: input.annotations } : {}) } };
  if (await optionalJson(ctx.root, 'narrative/narrative-lock.json')) {
    const proposal = await previewNarrativeRevision(workspace, runId, { schema_version: 1, kind: 'narrative', operation });
    await writeRevisionReview(workspace, runId, proposal);
    return { status: 'revision-preview-ready', stage: 'narrative-revision', review_hash: proposal.review_hash,
      impact: proposal.review.impact, approvals_written: 0, provider_requests: 0 };
  }
  return { ...await applyNarrativeOperation(workspace, runId, operation), approvals_written: 0, provider_requests: 0 };
}
