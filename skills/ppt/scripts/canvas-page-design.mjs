import { assert, hash, record } from '../../_shared/scripts/run-files.mjs';
import { narrativeContext, readNarrativeDraft, applyNarrativeOperation } from '../../ppt-content/scripts/narrative.mjs';
import { validateVisualPlan } from '../../_shared/scripts/page-visual-plan.mjs';

export async function editPageDesign(workspace,runId,input){
  assert(record(input)&&Object.keys(input).every(k=>['before_hash','page_id','design'].includes(k)),'invalid-page-design-edit');
  const ctx=await narrativeContext(workspace,runId),{plan}=await readNarrativeDraft(ctx);
  assert(hash(plan)===input.before_hash,'stale-page-design');
  const page=plan.pages.find(p=>p.page_id===input.page_id);assert(page,'unknown-page-id');
  validateVisualPlan(input.design,page.conclusion);
  return applyNarrativeOperation(workspace,runId,{schema_version:1,type:'edit-narrative-page',actor:'user',reason:'用户在总画布修改逐页生成方案',timestamp:new Date().toISOString(),before_hash:input.before_hash,page_id:page.page_id,value:{...page,visual_plan:input.design}});
}
