import { assert, record, hash, readJson, optionalJson, writeJson, withWriter, runDirectory, rejectCredentials } from '../../_shared/scripts/run-files.mjs';
import { readWorkbenchFeedback } from '../../_shared/scripts/workbench-feedback.mjs';
import { workbenchSnapshot, sha } from './workbench-model.mjs';
import { applyBriefResponse } from '../../ppt-research/scripts/research.mjs';
import { narrativeContext, readNarrativeDraft, proposeNarrativeOperation, applyNarrativeOperation } from '../../ppt-content/scripts/narrative.mjs';
import { previewNarrativeRevision, applyNarrativeRevision } from './amend-narrative.mjs';
import { validateStyleLock } from '../../ppt-imagegen/scripts/style-lock.mjs';

const keys = (v, allowed) => record(v) && Object.keys(v).every(k => allowed.includes(k));
const text = v => typeof v === 'string' && v.trim().length > 0 && v.length <= 2000;
const now = () => new Date().toISOString();
export async function canvasProposal(workspace, runId, response) {
  rejectCredentials(response);
  assert(keys(response, ['schema_version', 'stage', 'decision', 'approvals_written', 'review_hash', 'section_order', 'page_orders', 'nodes', 'style_id', 'marks', 'submitted_at']) &&
    response.schema_version === 1 && response.stage === 'narrative-canvas' && response.decision === 'adjust-structure' && response.approvals_written === false &&
    !response.style_id && !response.marks?.length && typeof response.submitted_at === 'string' && Number.isFinite(Date.parse(response.submitted_at)), 'invalid-canvas-response');
  const snapshot = await workbenchSnapshot(workspace, runId);
  assert(response.review_hash === snapshot.snapshot_hash, 'stale-workbench-response');
  const ctx = await narrativeContext(workspace, runId), { plan, candidates } = await readNarrativeDraft(ctx);
  const operation = { schema_version: 1, type: 'edit-canvas', actor: 'user', reason: '用户通过任务画布提交结构调整',
    timestamp: response.submitted_at, before_hash: hash(plan), value: {
      section_order: response.section_order, page_orders: response.page_orders ?? null, nodes: response.nodes } };
  const proposed = proposeNarrativeOperation(plan, candidates, ctx, operation);
  const request = { schema_version: 1, kind: 'narrative', operation };
  const revision = snapshot.narrativeLock ? await previewNarrativeRevision(workspace, runId, request) : null;
  return { snapshot, operation, proposed, request, revision };
}

export async function submitCanvas(workspace, runId, response, confirmation = null) {
  const p = await canvasProposal(workspace, runId, response);
  if (p.revision && !confirmation) return { status: 'revision-confirmation-required', review_hash: p.revision.review_hash, impact: p.revision.review.impact,
    message: '此修改将重开叙事及页面规格审批，保留旧稿。确认修改不等于批准新稿。', approvals_written: 0 };
  if (p.revision) {
    assert(confirmation?.review_hash === p.revision.review_hash && confirmation.decision === 'apply-revision', 'explicit-canvas-revision-confirmation-required');
    return applyNarrativeRevision(workspace, runId, p.request, { scope: 'narrative-revision', decision: 'approve', approved_by: 'user',
      approved_at: now(), user_message_ref: 'workbench:' + hash(response), review_hash: confirmation.review_hash });
  }
  return applyNarrativeOperation(workspace, runId, p.operation);
}

export async function submitFeedback(workspace, runId, input) {
  rejectCredentials(input);
  assert(keys(input, ['kind', 'review_hash', 'candidate_id', 'page_id', 'stage', 'region_id', 'image_hash', 'box', 'note']) &&
    ['style', 'mark'].includes(input.kind) && sha(input.review_hash), 'invalid-workbench-feedback-request');
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    const current = await workbenchSnapshot(workspace, runId);
    assert(input.review_hash === current.snapshot_hash, 'stale-workbench-response');
    if (input.kind === 'style') {
      assert(!current.styleLock, 'style-change-requires-downstream-revision');
      assert(current.model.styles.some(s => s.id === input.candidate_id && s.image), 'generated-style-candidate-required');
    } else {
      assert(['layout', 'final'].includes(input.stage) && input.region_id === 'visual' && text(input.note), 'invalid-workbench-mark');
      const media = current.media[input.stage + ':' + input.page_id];
      assert(media && sha(input.image_hash) && input.image_hash === media.image_hash, 'current-workbench-image-required');
      const b = input.box;
      assert(keys(b, ['x', 'y', 'width', 'height']) && ['x', 'y', 'width', 'height'].every(k => Number.isFinite(b[k])) &&
        b.x >= 0 && b.y >= 0 && b.width > 0 && b.height > 0 && b.x + b.width <= 1 && b.y + b.height <= 1, 'invalid-workbench-mark-region');
    }
    const state = await readWorkbenchFeedback(root), id = hash(input);
    assert(!state.items.some(i => i.id === id), 'workbench-feedback-already-recorded');
    if (input.kind === 'style') {
      for (const item of state.items.filter(i => i.kind === 'style' && i.status === 'open')) {
        const resolution = { item_id: item.id, replacement: id, resolved_at: now() };
        item.status = 'superseded'; item.resolution_hash = hash(resolution);
        await writeJson(root, 'workbench/resolutions/' + item.resolution_hash + '.json', resolution);
      }
    }
    await writeJson(root, 'workbench/requests/' + id + '.json', input);
    state.items.push({ id, kind: input.kind, status: 'open', request: input, note: input.note ?? '待完成风格观察和正式批准', page_id: input.page_id ?? null, stage: input.stage ?? null });
    await writeJson(root, 'workbench/feedback.json', state);
    return { status: 'feedback-recorded', id, next_step: input.kind === 'style' ? 'review-selected-style' : 'repair-marked-image', approvals_written: 0, provider_requests: 0 };
  });
}

export function validateFeedbackResolutionInput(input) {
  assert(keys(input, ['id', 'review_hash', 'decision', 'evidence']) && sha(input.id) && input.decision === 'resolve' && text(input.evidence), 'explicit-feedback-resolution-required');
}

export async function resolveFeedback(workspace, runId, input, options = {}) {
  validateFeedbackResolutionInput(input);
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    const current = await workbenchSnapshot(workspace, runId);
    assert(current.snapshot_hash === input.review_hash, 'stale-workbench-response');
    const state = await readWorkbenchFeedback(root), item = state.items.find(i => i.id === input.id);
    assert(item?.status === 'open', 'open-workbench-feedback-required');
    let target;
    if (item.kind === 'style') {
      const valid = await validateStyleLock(workspace, runId, options);
      assert(valid.lock.candidate_id === item.request.candidate_id, 'selected-style-not-approved');
      target = valid.style_lock_hash;
    } else {
      target = current.media[item.stage + ':' + item.page_id]?.image_hash;
      assert(sha(target) && target !== item.request.image_hash, 'feedback-resolution-requires-new-image');
    }
    const resolution = { item_id: item.id, target_hash: target, evidence: input.evidence, resolved_at: now(), actor: 'user' };
    item.status = 'resolved'; item.resolution_hash = hash(resolution);
    await writeJson(root, 'workbench/resolutions/' + item.resolution_hash + '.json', resolution);
    await writeJson(root, 'workbench/feedback.json', state);
    return { status: 'feedback-resolved', id: item.id, approvals_written: 0 };
  });
}

export async function workbenchAction(workspace, runId, action, options = {}) {
  assert(keys(action, ['type', 'input', 'confirmation']), 'invalid-workbench-action');
  if(action.type==='feedback-marks') {
    const input=action.input;
    assert(keys(input,['review_hash','marks'])&&Array.isArray(input.marks)&&input.marks.length>0&&input.marks.length<=100,'invalid-workbench-marks');
    const root=await runDirectory(workspace,runId);
    return withWriter(root,async()=>{
      rejectCredentials(input);const current=await workbenchSnapshot(workspace,runId);
      assert(input.review_hash===current.snapshot_hash,'stale-workbench-response');
      const state=await readWorkbenchFeedback(root), requests=[];
      for(const mark of input.marks){
        assert(keys(mark,['page_id','stage','region_id','image_hash','box','note'])&&['layout','final'].includes(mark.stage)&&mark.region_id==='visual'&&text(mark.note),'invalid-workbench-mark');
        const media=current.media[mark.stage+':'+mark.page_id],b=mark.box;
        assert(media&&sha(mark.image_hash)&&media.image_hash===mark.image_hash,'current-workbench-image-required');
        assert(keys(b,['x','y','width','height'])&&['x','y','width','height'].every(k=>Number.isFinite(b[k]))&&b.x>=0&&b.y>=0&&b.width>0&&b.height>0&&b.x+b.width<=1&&b.y+b.height<=1,'invalid-workbench-mark-region');
        const request={kind:'mark',review_hash:input.review_hash,...mark},id=hash(request);
        if(!state.items.some(i=>i.id===id)&&!requests.some(i=>i.id===id))requests.push({id,kind:'mark',status:'open',request,note:mark.note,page_id:mark.page_id,stage:mark.stage});
      }
      for(const item of requests)await writeJson(root,'workbench/requests/'+item.id+'.json',item.request);
      state.items.push(...requests);await writeJson(root,'workbench/feedback.json',state);
      return {status:'feedback-recorded',ids:requests.map(i=>i.id),approvals_written:0,provider_requests:0};
    });
  }
  if(action.type==='edit-source-display')return (await import('./canvas-page-design.mjs')).editSourceDisplay(workspace,runId,action.input);
  if(action.type==='edit-page-design')return (await import('./canvas-page-design.mjs')).editPageDesign(workspace,runId,action.input);
  if(['approve-review','review-opinion','resolve-opinion'].includes(action.type)) {
    const review=await import('./canvas-review.mjs');
    return (action.type==='approve-review'?review.approveCanvasReview:action.type==='review-opinion'?review.canvasOpinion:review.resolveCanvasOpinion)(workspace,runId,action.input,options);
  }
  if (action.type === 'edit-review') {const {editCanvasBrief}=await import('./canvas-brief-edit.mjs');return editCanvasBrief(workspace,runId,action.input);}
  if (action.type === 'brief') return applyBriefResponse(workspace, runId, action.input);
  if (action.type === 'structure') return submitCanvas(workspace, runId, action.input, action.confirmation);
  if (action.type === 'feedback') return submitFeedback(workspace, runId, action.input);
  if (action.type === 'resolve') return resolveFeedback(workspace, runId, action.input, options);
  throw new Error('unsupported-workbench-action');
}
