import fs from 'node:fs/promises';
import { INTAKE_FIELDS, validateBrief } from '../../ppt-research/scripts/research.mjs';
import { briefEditor, confirmCanvasBrief } from './canvas-brief-edit.mjs';
import { reviewLimitations } from './review-limitations.mjs';
import path from 'node:path';
import { assert, hash, readJson, readText, optionalJson, runDirectory, failureCode, record, writeJson, withWriter, rejectCredentials } from '../../_shared/scripts/run-files.mjs';
import { readWorkbenchFeedback, assertNoCanvasRejections } from '../../_shared/scripts/workbench-feedback.mjs';
import { canvasStoryboard } from './canvas-storyboard.mjs';
import { reviewInput, lockResearch, approvePlan, researchReadiness, validDecision } from '../../ppt-research/scripts/research.mjs';
import { narrativeContext, readNarrativeDraft, validateNarrativeLock, validatePageSpecs, validatePageGeneration, approveNarrative, approvePageSpecs } from '../../ppt-content/scripts/narrative.mjs';

export const canvasStages = { research: '研究与需求', materials: '资料与素材', style: '风格选择', narrative: '叙事结构', pages: '逐页内容与布局', requests:'正式页面生成请求', layout: '低画质布局', final: '最终画面', editable: '可编辑 PPT', delivery: '最终交付' };
export const canvasSubstages = { 'style-requests': '风格候选生成请求' };
const clean = value => JSON.parse(JSON.stringify(value ?? null).replace(/\/(?:Users|Volumes|private|home)\/[^"\s]+/g, '[本地资料]'));
const has = (obj, keys) => record(obj) && Object.keys(obj).every(k => keys.includes(k));
const text = s => typeof s === 'string' && s.trim().length > 0 && s.length <= 2000;

const decisionContexts = {
  brief: ['制作需求', '确定目标、受众和表达要求，助手据此准备研究计划。'],
  'research-plan': ['研究计划', '确定研究范围、来源与预算，助手据此开展研究。研究成果完成后另行确认。'],
  research: ['研究结果与需求', '认可当前研究证据、使用限制和制作需求，后续据此准备风格与素材。'],
  materials: ['资料与素材', '确定本次采用的内容、数据和素材及其使用范围。'],
  style: ['风格方向', '确定选中的视觉方向，后续页面按此方向设计。'],
  narrative: ['整套叙事', '确定核心结论、章节顺序和讲述节奏，后续据此完善逐页内容。'],
  pages: ['整套页面规格', '确定各页文案、引用、讲稿与布局要求，后续据此准备布局预览。'],
  'layout-calibration': ['布局校准', '确认校准页面的布局效果，后续按此展开整套布局。'],
  layout: ['整套布局', '确定整套低画质布局，后续准备最高画质页面。'],
  'final-calibration': ['最终画面校准', '确认校准页面的最终画质，后续展开其余页面。'],
  final: ['整套最终画面', '锁定当前整套画面，用于对象级可编辑重建。'],
  'editable-page': ['本页重建', '确认当前页的内容与重建效果，整套稿件另行核对。'],
  editable: ['整套可编辑稿', '确定当前可编辑稿及验证范围，后续准备交付文件。'],
  delivery: ['交付文件', '接受本次文件清单、内容与已说明的验证范围。'],
  execution: ['本次生成请求', '授权所选请求的内容、模型、次数与费用范围，由助手按此执行。'],
  'style-execution': ['风格候选生成请求', '授权当前整组低画质风格候选的提示词、模型、数量与费用范围；候选生成后另行确认风格方向。'],
};

export function canvasDecisionContext(kind) {
  const spec=decisionContexts[kind];assert(spec,'unknown-canvas-decision');
  const execution=kind==='execution'||kind==='style-execution';
  return { kind, label:spec[0], effect:spec[1], entry_label:(execution?'授权':kind==='delivery'?'接受':'确认')+spec[0]+'…', submit_label:execution?'提交授权':kind==='delivery'?'接受交付':'提交确认' };
}

// Structured data rendered by the canvas itself. No HTML page, iframe or review file is created here.
export async function canvasReview(workspace, runId, stage, options = {}) {
  const editablePage=typeof stage==='string'&&stage.startsWith('editable:')?stage.slice(9):null;
  assert(Object.hasOwn(canvasStages, stage)||Object.hasOwn(canvasSubstages,stage)||(editablePage&&/^[a-z0-9][a-z0-9-]{0,79}$/.test(editablePage)), 'unknown-canvas-stage');
  const root = await runDirectory(workspace, runId);
  const blocks = [], images = [], checks = [], choices = [], accept = [];
  let approval = null, locked = false, basis = {}, blockers = [],phase=stage,storyboard=null,researchTime=null,generationSummary=null;
  const nextActions=[],requestHashes=[];
  const get = async file => { const data = await optionalJson(root, file); basis[file] = hash(data); return data; };
  const lines = async file => { try { const s = await readText(root, file); basis[file] = hash(s); return s.trim().split('\n').filter(Boolean).map(JSON.parse); } catch(e) { if(e.code !== 'ENOENT') throw e; return []; } };
  const block = (title, data) => { if (data !== null && data !== undefined) blocks.push({ title, data: clean(data) }); };
  const check = (id, label) => checks.push({ id, label });
  try {
    if(stage==='requests'){
      const requests=[],authorized=await get('workbench/execution-authorizations.json')??{items:[]};
      for(const [type,folder] of [['layout','imagegen/layout/visual-jobs'],['final','imagegen/final/jobs']]){
        let entries=[];try{const stat=await fs.lstat(path.join(root,folder));assert(stat.isDirectory()&&!stat.isSymbolicLink(),'unsafe-job-directory');entries=await fs.readdir(path.join(root,folder));}catch(e){if(e.code!=='ENOENT')throw e;}
        assert(entries.length<=1000,'too-many-generation-requests');
        for(const id of entries.sort())if(/^[a-f0-9]{64}$/.test(id)&&!authorized.items.some(i=>i.request_hash===id)){
          const state=await get(folder+'/'+id+'/state.json');if(state)continue;
          const job=await get(folder+'/'+id+'/job.json');assert(job&&hash(job)===id,'generation-job-changed');
          if(job.execution_mode==='offline-normalization')continue;
          requests.push({id,type,job});
        }
      }
      block('待授权的生成请求',requests.map(r=>({编号:r.id,阶段:r.type,页面:r.job.page_id,模型:r.job.payload?.model??r.job.candidates?.[0]?.payload.model,费用上限:r.job.max_cost??r.job.request?.max_cost,预计费用:r.job.estimated_cost,发送范围:r.job.data_scope,目标:r.job.endpoint,完整请求:r.job.payload??r.job.candidates})));
      block('已记录的页面请求授权',authorized.items.filter(i=>i.stage==='layout'||i.stage==='final'));
      for(const r of requests)choices.push({id:r.id,label:(r.type==='style'?'风格候选':r.type==='layout'?'布局页':'最终页')+' · '+(r.job.page_id??'整组')+' · '+r.id.slice(0,8)});
      if(requests.length){approval={kind:'execution',requests};check('execution','我确认所选请求的内容、目标、模型、次数和费用上限，并授权执行该请求');if(requests.some(r=>(r.job.pricing_status??r.job.request?.pricing_status)==='unknown'))check('unknown-cost','我知悉所选请求或候选组的费用不能预先确定，并接受其费用');}
    }
    if(stage==='style-requests'){
      nextActions.push({stage:'style',label:'返回风格方向评审',reason:'生成授权与风格选择分别确认。'});
      const plan=await get('imagegen/style/plan.json');
      if(!plan){
        generationSummary={status:'unplanned',label:'风格候选生成请求尚未准备'};
        block('下一步','助手需先准备整组风格候选的提示词和执行参数，再在此授权；无需到页面生成请求中操作。');
      }else{
        const planHash=hash(plan);requestHashes.push(planHash);
        block('当前风格候选生成请求',{请求编号:planHash,用途:'低画质候选比较，不是正式页面',候选数量:plan.max_requests,
          请求次数上限:plan.max_requests,预计费用:plan.estimated_cost,费用上限:plan.max_cost,
          费用说明:plan.pricing_status==='unknown'?'费用未知，授权时需明确接受；实际费用以服务方账单为准。':'费用为声明估算，服务方未强制执行扣费上限；实际费用以服务方账单为准。',
          执行方式:'按候选逐个执行；已生成的结果复用，结果不明的请求不得自动重发。',发送范围:plan.data_scope,目标:plan.endpoint,
          候选:plan.candidates.map(c=>({编号:c.direction.candidate_id,方向:c.direction.name,模型:c.payload.model,画质:c.payload.quality,
            尺寸:c.payload.size,数量:c.payload.n,完整提示词:c.payload.prompt,完整请求:c.payload}))});
        const registry=await get('workbench/execution-authorizations.json')??{items:[]};
        const entries=registry.items.filter(i=>i.request_hash===planHash);
        assert(entries.length<=1,'duplicate-style-execution-authorization');
        let recorded=null;
        if(entries.length){
          const entry=entries[0];assert(entry.stage==='style'&&entry.file==='workbench/execution-approvals/'+planHash+'.json','invalid-style-execution-authorization');
          recorded=await get(entry.file);const d=recorded?.decision;
          assert(recorded?.request_hash===planHash&&recorded.stage==='style'&&validDecision(d,'style-preview-execution')&&d.plan_hash===planHash&&
            d.max_requests===plan.max_requests&&d.max_cost===plan.max_cost&&d.data_scope===plan.data_scope&&
            (plan.pricing_status!=='unknown'||d.acknowledge_unknown_cost===true),'invalid-style-execution-authorization');
          block('已核对的生成授权',{状态:'已授权当前请求',来源:recorded.canvas_submission===false?'聊天明确授权（不是浏览器提交）':'工作台明确授权',
            请求编号:planHash,授权时间:d.approved_at,授权范围:d.scope,核对依据:d.user_message_ref});
        }
        const {styleSnapshot}=await import('../../ppt-imagegen/scripts/style-preview.mjs');
        const current=await styleSnapshot(workspace,runId,options);basis.style=current.snapshot_hash;
        const candidates=current.snapshot.candidates,ready=candidates.filter(c=>c.status==='ready').length;
        const uncertain=candidates.some(c=>c.status==='requires-review'),started=candidates.some(c=>c.status!=='pending');
        const status=uncertain?'outcome-unknown':ready===candidates.length?'generated':started?'partially-generated':recorded?'authorized':'awaiting-authorization';
        const labels={'outcome-unknown':'存在结果不明的候选，需核对原请求，不得重发',generated:'候选已全部生成，请返回选择风格',
          'partially-generated':'候选已部分生成，复用已有结果',authorized:'已授权，等待助手执行当前请求','awaiting-authorization':'请求已准备，等待授权'};
        generationSummary={status,label:labels[status],plan_hash:planHash,ready_count:ready,total:candidates.length,authorized:Boolean(recorded)||started,automatic_retry:false};
        block('执行与结果状态',{状态:labels[status],已生成:ready,总候选:candidates.length,候选:candidates.map(c=>({编号:c.candidate_id,方向:c.direction.name,
          状态:c.status==='ready'?'已生成并验证':c.status==='requires-review'?'结果不明，需核对原请求；禁止自动重发':recorded||started?'已授权，尚未执行':'未授权、未生成',回执哈希:c.receipt_hash??null}))});
        locked=Boolean(recorded)||started;
        if(uncertain)blockers.push('存在结果不明的风格候选；请助手核对原请求和已保存回执，不得自动重发。');
        if(!recorded&&!started){approval={kind:'execution',requests:[{id:planHash,type:'style',job:plan}]};choices.push({id:planHash,label:'整组风格候选 · '+plan.max_requests+' 张 · '+planHash.slice(0,8)});
          check('execution','我确认当前风格候选组的完整提示词、模型、画质、尺寸、数量和费用范围，并授权执行');
          if(plan.pricing_status==='unknown')check('unknown-cost','我知悉这组风格候选费用不能预先确定，并接受其费用');
        }
      }
    }
    if (stage === 'research') {
      const saved = await get('research-review-input.json'), draft = await get('brief-draft.json'), plan = await get('research-plan.json');
      const brief = saved?.brief ?? draft;
      locked = Boolean(await get('research-lock.json'));
      block('制作需求', brief?.fields); block('研究计划', plan);
      block('事实与依据', await lines('research/claims.jsonl')); block('来源', await lines('research/sources.jsonl'));
      const gaps = await get('research-gaps.json'),coverage=await get('research-coverage.json'); block('资料限制', gaps); block('覆盖与预算', coverage);
      block('证据核验方式与使用边界', await get('research/evidence-assessment.json'));
      const planPending = (await get('research-state.json'))?.status === 'awaiting_plan_approval';
      if(plan)researchTime={estimated_seconds:plan.budgets.seconds,used_seconds:coverage?.usage?.seconds??null,hard_limit_seconds:plan.time_limit?.seconds??null,estimate_exceeded:(coverage?.usage?.seconds??0)>plan.budgets.seconds,limit_exceeded:Boolean(plan.time_limit&&(coverage?.usage?.seconds??0)>plan.time_limit.seconds)};
      let readiness = null;
      if (plan && !locked && !planPending) {
        readiness = await researchReadiness(workspace, runId);
        if(readiness.time)researchTime=readiness.time;
        basis.research_readiness = hash(readiness);
        blockers.push(...readiness.issues);
        block('当前研究状态', readiness);
      }
      if(!plan&&!locked){
        phase='brief';const confirmation=await get('brief-confirmation.json');
        locked=Boolean(brief&&confirmation?.brief_hash===hash(brief)&&confirmation?.scope==='initial-brief'&&confirmation?.approved_by==='user'&&confirmation?.decision==='confirm');
        if(brief){validateBrief(brief);const missing=Object.entries(INTAKE_FIELDS).filter(([key,spec])=>spec.required&&(brief.fields[key]?.value===undefined||brief.fields[key]?.value==='')).map(([,spec])=>spec.label);
          if(missing.length)blockers.push('请先填写：'+missing.join('、'));
          else if(!locked){approval={kind:'brief'};check('brief','我确认当前制作需求，包括本次修改和列出的建议内容；研究结果另行审批');}
        }
      }
      if (!locked && readiness?.ready_for_review) {
        const current = await reviewInput(workspace, runId, brief);
        if(saved)assert(saved.research_hash === current.research_hash && saved.requirements_hash === current.requirements_hash, 'stale-research-review');
        approval = { kind: 'research', ...current, brief };
        check('research', '我已核对研究结论及对应来源'); check('requirements', '我确认本次制作需求');
        for (const id of current.required_gap_ids) {
          const gap=gaps.find(g=>g.gap_id===id);
          assert(gap,'research-limitation-missing');
          accept.push({ id, label: gap.description + ' 建议表述：' + gap.safer_wording,
            category: gap.category ?? 'other', description: gap.description, safer_wording: gap.safer_wording });
        }
      } else if (!locked && plan && (await get('research-state.json'))?.status === 'awaiting_plan_approval') {
        phase='research-plan';approval = { kind: 'research-plan', plan_hash: hash(plan) }; check('plan', '我确认研究范围、来源与预算');
      }
    }
    if (stage === 'materials') {
      const pack = await get('materials/material-pack.json'), pending = await get('materials/material-review-data.json');
      locked = Boolean(await get('materials/material-freeze.json'));
      block('内容模块', (pack ?? pending?.pack)?.modules); block('素材与权限', (pack ?? pending?.pack)?.inventory);
      block('数据', (pack ?? pending?.pack)?.datasets); block('覆盖与待确认事项', (pack ?? pending?.pack)?.coverage);
      if(!pack&&!pending)block('资料草案尚未登记','已有素材草案需要由助手先登记到本 Run 的素材评审，再刷新同一画布。登记评审会展示内容，不代表冻结素材或批准风格。');
      if (!locked && pending) {
        const { previewMaterials } = await import('../../ppt-content/scripts/material-pack.mjs');
        const current = await previewMaterials(workspace, runId, pending.input);
        basis.material_preview = hash(current); blockers.push(...current.blockers.map(code=>code==='style-approval-required'?'素材草案可查看；请先确认风格方向，再返回核对并冻结素材。':code));
        if(current.blockers.includes('style-approval-required')){
          nextActions.push({stage:'style',label:'前往确认风格方向',reason:'当前素材草案已展示；冻结需要已确认的风格，左侧编号仅用于导航。'});
          block('查看与冻结','当前内容可查看、可提意见，尚未冻结。完成风格方向确认后，返回本环节重新核对素材用途、权限与覆盖。');
        }
        approval = { kind:'materials', input:pending.input, package_hash:current.package_hash, accepted_reasons:current.decision_reasons };
        check('materials', '我确认素材用途、权限与内容覆盖');
        for(const r of current.decision_reasons) accept.push({id:r,label:r});
      }
    }
    if (stage === 'style') {
      nextActions.push({stage:'style-requests',label:'查看风格候选生成请求',reason:'在风格节点内授权候选生成；正式页面请求在第 6 项单独处理。'});
      const plan = await get('imagegen/style/plan.json'),selection=await get('style-lock.json'); locked = Boolean(selection);
      if(!plan)block('风格候选尚未准备','助手准备候选生成请求后，可在本节点授权生成。候选生成完成后，选择方向并核对五项观察，单独确认风格。');
      if (plan) {
        const { styleSnapshot, styleChecks } = await import('../../ppt-imagegen/scripts/style-preview.mjs');
        const data = await styleSnapshot(workspace, runId, options); basis.style = data.snapshot_hash;
        const ready=data.snapshot.candidates.filter(c=>c.status==='ready').length;
        generationSummary={status:locked?'selected':ready===data.snapshot.candidates.length?'generated':data.snapshot.candidates.some(c=>c.status==='requires-review')?'outcome-unknown':'incomplete',
          label:locked?'风格方向已确认':ready===data.snapshot.candidates.length?'候选已生成，可选择并确认风格方向':'请查看风格候选生成请求中的执行状态',ready_count:ready,total:data.snapshot.candidates.length};
        block('候选方向', data.snapshot.candidates.map(c=>({方向:c.direction,状态:c.status,...(c.normalization?{尺寸说明:{原图:c.normalization.source_dimensions,展示图:c.normalization.normalized_dimensions,处理:'原图已保留，近16比9微量规范化'}}:{})})));
        if(selection)block('已确认的风格方向',{候选编号:selection.candidate_id,方向:selection.direction,说明:'风格方向确认不替代后续页面、图像或交付的审批。'});
        for(const c of data.snapshot.candidates) if(c.status==='ready') { images.push({page_id:c.candidate_id,title:c.direction.name,file:c.image}); choices.push({id:c.candidate_id,label:c.direction.name}); }
        if(!locked) { approval={kind:'style',snapshot_hash:data.snapshot_hash}; for(const id of styleChecks)check(id,id); }
        if(plan.fixture || data.snapshot.candidates.some(c=>c.status!=='ready'||c.fixture)) blockers.push('风格候选尚未全部生成并验证');
      }
    }
    if (stage === 'narrative' || stage === 'pages') {
      const ctx = await narrativeContext(workspace, runId), {plan,diagnostics} = await readNarrativeDraft(ctx);
      basis.plan = hash(plan); block('核心表达', {核心结论:plan.core_message,结构:plan.sections}); block('叙事页面', plan.pages);
      const style=await get('style-lock.json');
      storyboard=canvasStoryboard(plan,null,style?.direction);
      if(plan.pages.some(p=>p.visual_plan)&&plan.pages.some(p=>!p.visual_plan))blockers.push('部分页面尚未准备生成方案');
      if(stage==='narrative') { locked=Boolean(await get('narrative/narrative-lock.json')); blockers.push(...diagnostics.issues); if(!locked){approval={kind:'narrative',plan_hash:hash(plan)};check('narrative','我确认核心结论、章节顺序和讲述节奏');if(plan.pages.some(p=>p.visual_plan))check('page-designs','我已核对逐页构图、拟用文案和低画质视觉层提示词；确认方案不等于批准生成效果');} }
      else { await validateNarrativeLock(workspace,runId);const doc=await get('narrative/page-specs.json');locked=Boolean(await get('narrative/page-spec-lock.json'));if(doc){validatePageGeneration(doc,ctx); const d=validatePageSpecs(doc.pages,plan,ctx);block('逐页正文、证据、备注和布局',doc.pages);blockers.push(...d.issues);storyboard=canvasStoryboard(plan,doc,style?.direction);if(!locked){approval={kind:'pages',page_specs_hash:hash(doc)};check('pages','我确认整套页面的正文、引用、讲稿与布局规格');}} }
    }
    if (stage === 'layout') {
      const full = await get('imagegen/layout/full-deck/state.json'); locked=Boolean(await get('imagegen/layout/layout-lock.json'));
      phase=full?'layout':'layout-calibration';
      const { calibrationSnapshotInWriter, calibrationChecks } = await import('../../ppt-imagegen/scripts/layout-calibration.mjs');
      const { fullDeckSnapshotInWriter } = await import('../../ppt-imagegen/scripts/layout-full-review.mjs');
      const data = await withWriter(root,()=>full ? fullDeckSnapshotInWriter(workspace,runId,options) : calibrationSnapshotInWriter(workspace,runId,options));
      basis.layout=data.snapshot_hash; block('逐页检查',data.snapshot.pages);block('问题与意见',data.snapshot.annotations);
      for(const p of data.snapshot.pages) if(p.composition_hash) {images.push({page_id:p.page_id,title:p.page_id,file:'imagegen/layout/compositions/'+p.composition_hash+'/composite.png'});for(const id of calibrationChecks)check(p.page_id+':'+id,p.page_id+' · '+id);}
      if(!full && await get('imagegen/layout/smoke/layout-smoke-approval.json')) locked=true;
      if(!locked) approval={kind:full?'layout':'layout-calibration',snapshot:data.snapshot,snapshot_hash:data.snapshot_hash};
      if(full){const {deckChecks}=await import('./approve-layout.mjs');for(const id of deckChecks)check('deck:'+id,id);}
      if(data.snapshot.pages.some(p=>p.status==='missing'||p.fixture))blockers.push('有缺页或模拟图片，不能批准');
      blockers.push(...data.snapshot.issues.filter(i=>!i.includes(':review-required:')));
    }
    if(stage==='final') {
      const plan=await get('imagegen/final/render-mode-plan.json');block('画面生成计划',plan);
      locked=Boolean(await get('imagegen/final/final-image-lock.json'));
      if(plan){
        const calibrated=await get('imagegen/final/final-calibration-approval.json');
        phase=calibrated?'final':'final-calibration';
        const { finalContextInWriter }=await import('../../ppt-imagegen/scripts/final-context.mjs');
        const { finalPagesInWriter, finalPageChecks }=await import('../../ppt-imagegen/scripts/final-approval.mjs');
        const { finalDeckChecks }=await import('../../ppt-imagegen/scripts/final-render.mjs');
        const data=await withWriter(root,async()=>finalPagesInWriter(await finalContextInWriter(workspace,runId,plan,options),calibrated?plan.pages.map(p=>p.page_id):plan.calibration_page_ids,options));
        basis.final=hash(data);block('当前页面与版本',data.pages);
        for(const p of data.pages){images.push({page_id:p.page_id,title:p.page_id,file:p.standard_image});for(const id of finalPageChecks)check(p.page_id+':'+id,p.page_id+' · '+id);}
        if(calibrated)for(const id of finalDeckChecks)check('deck:'+id,id);
        if(!locked)approval={kind:calibrated?'final':'final-calibration',plan,pages:data.pages,calibration_lock_hash:calibrated?hash(calibrated):null};
      }
    }
    if(stage==='editable') {
      locked=Boolean(await get('editable-ppt/editable-ppt-lock.json'));
      const { editableDeck }=await import('../../ppt-slide/scripts/editable-deck.mjs');
      const data=await editableDeck(workspace,runId,'review',null,options);basis.editable=hash(data);block('整套重建验证',data);
      const receipt=await get('editable-ppt/final/versions/'+data.deck_id+'/receipt.json');
      for(const p of receipt.basis.pages)images.push({page_id:p.page_id,title:p.page_id,file:'editable-ppt/final/versions/'+data.deck_id+'/pages/'+p.page_id+'/render.png'});
      for(const id of data.required_checks)check(id,id);check('powerpoint','我知悉当前验证来自 LibreOffice，尚未进行 Microsoft PowerPoint 实机验证');
      blockers.push(...data.issues);if(!locked)approval={kind:'editable',...data};
    }
    if(editablePage){
      const {editablePageReview}=await import('./canvas-editable.mjs');const data=await editablePageReview(workspace,runId,editablePage,null,options);basis.editable_page=data.review_hash;locked=data.approved;block('单页验证',data);
      const folder='editable-ppt/pages/'+editablePage+'/renders/'+data.render_id;
      images.push({page_id:editablePage+'-source',title:'批准的原图',file:folder+'/source.png'},{page_id:editablePage,title:'可编辑重建预览',file:folder+'/render.png'});
      blockers.push(...data.issues);if(data.synthetic)blockers.push('模拟页面不能批准');for(const id of data.required_checks)check(id,id);check('powerpoint','我知悉当前预览来自 LibreOffice，未进行 Microsoft PowerPoint 实机验证');
      if(!locked)approval={kind:'editable-page',page_id:editablePage,...data};
    }
    if(stage==='delivery') {
      const manifest=await get('output/delivery-manifest.json');locked=Boolean(await get('delivery/delivery-lock.json'));block('交付文件',manifest?.files);block('交付内容与说明',manifest?.request);
      if(manifest){const {deliver}=await import('./delivery.mjs');const current=await deliver(workspace,runId,'review',null,null,options);basis.delivery=current.package_hash;for(const p of manifest.pages)images.push({page_id:p.page_id,title:p.title,file:'output/'+p.preview});if(!locked){approval={kind:'delivery',package_hash:current.package_hash};check('delivery','我确认本次交付内容、文件格式和已说明的验证范围');}}
    }
  } catch(e) { blockers.push(failureCode(e)); }
  const allFeedback=(await readWorkbenchFeedback(root)).items;
  const approvalBlocked=allFeedback.some(i=>i.kind==='review'&&i.status==='open'&&i.request.decision==='request-changes');
  const feedback=allFeedback.filter(i=>i.kind==='review'&&i.stage===stage);
  const limitations=reviewLimitations(accept);
  const review={stage,phase,title:editablePage?'可编辑页面 · '+editablePage:canvasStages[stage]??canvasSubstages[stage],blocks,images,checks,choices,accept,limitations,locked,blockers:[...new Set(blockers)],approval_blocked:approvalBlocked,can_approve:Boolean(approval)&&!locked&&!blockers.length&&!approvalBlocked,feedback:feedback.map(i=>({id:i.id,note:i.note,status:i.status,decision:i.request.decision})),next_actions:nextActions,...(generationSummary?{generation_summary:generationSummary}:{}),...(stage==='style-requests'?{request_hashes:requestHashes}:{})};
  const content_hash=hash({stage,basis,blocks,images,checks,choices,accept,limitations,locked,blockers,...(storyboard?{storyboard}:{})});
  const decision_context=canvasDecisionContext(stage==='style-requests'?'style-execution':approval?.kind??(editablePage?'editable-page':stage==='requests'?'execution':phase));
  return { ...review,content_hash,approval,decision_context,...(storyboard?{storyboard}:{}),...(stage==='research'?{editor:await briefEditor(root),research_time:researchTime}:{}) };
}

export async function approveCanvasReview(workspace,runId,input,options={}) {
  assert(has(input,['stage','content_hash','decision','checks','accepted','choice','note'])&&input.decision==='approve'&&(input.note===undefined||typeof input.note==='string'&&input.note.length<=2000),'explicit-canvas-approval-required');rejectCredentials(input);
  const root=await runDirectory(workspace,runId);
  await assertNoCanvasRejections(root);
  const v=await canvasReview(workspace,runId,input.stage,options);
  assert(v.content_hash===input.content_hash,'stale-canvas-review');assert(v.can_approve,'canvas-review-not-ready');
  assert(record(input.checks)&&hash(Object.keys(input.checks).sort())===hash(v.checks.map(c=>c.id).sort())&&v.checks.every(c=>input.checks[c.id]===true),'canvas-observations-required');
  assert(Array.isArray(input.accepted)&&hash([...input.accepted].sort())===hash(v.accept.map(g=>g.id).sort()),'canvas-limitations-not-accepted');
  if(v.choices.length)assert(v.choices.some(c=>c.id===input.choice),'canvas-selection-required');
  const a=v.approval, ref='canvas:'+hash(input);
  const explanation=input.note?.trim()??'',evidence=explanation||'画布确认记录：用户勾选核对项并提交'+v.decision_context.label+'；未填写补充说明。';
  const decision=scope=>({scope,decision:'approve',approved_by:'user',approved_at:new Date().toISOString(),user_message_ref:ref});
  const checks=ids=>Object.fromEntries(ids.map(id=>[id,{result:'pass',evidence_ref:evidence}]));
  let result;
  if(a.kind==='brief')result=await confirmCanvasBrief(workspace,runId,input);
  else if(a.kind==='execution'){
    const request=a.requests.find(r=>r.id===input.choice);assert(request,'canvas-selection-required');
    const d=request.type==='style'?{...decision('style-preview-execution'),plan_hash:request.id,max_requests:request.job.max_requests,max_cost:request.job.max_cost,data_scope:request.job.data_scope,...(request.job.pricing_status==='unknown'?{acknowledge_unknown_cost:true}:{})}:{...decision(request.type==='layout'?'layout-visual-execution':'final-render-execution'),job_hash:request.id,max_requests:1,max_cost:request.job.request.max_cost,data_scope:request.job.data_scope??'visual-prompt-only-no-attachments',...(request.job.request.pricing_status==='unknown'?{acknowledge_unknown_cost:true}:{})};
    result=await withWriter(root,async()=>{await assertNoCanvasRejections(root);const state=await optionalJson(root,'workbench/execution-authorizations.json')??{schema_version:1,items:[]};assert(!state.items.some(i=>i.request_hash===request.id),'execution-already-authorized');const file='workbench/execution-approvals/'+request.id+'.json';await writeJson(root,file,{decision:d,request_hash:request.id,stage:request.type});state.items.push({request_hash:request.id,stage:request.type,file});await writeJson(root,'workbench/execution-authorizations.json',state);return {status:'execution-authorized',file,provider_requests:0};});
  } else if(a.kind==='research')result=await lockResearch(workspace,runId,a.brief,{...decision('research-and-requirements'),approve_research:true,approve_requirements:true,research_hash:a.research_hash,requirements_hash:a.requirements_hash,accepted_gap_ids:input.accepted});
  else if(a.kind==='research-plan')result=await approvePlan(workspace,runId,{...decision('research-plan'),plan_hash:a.plan_hash});
  else if(a.kind==='narrative')result=await approveNarrative(workspace,runId,{...decision('narrative'),plan_hash:a.plan_hash});
  else if(a.kind==='pages')result=await approvePageSpecs(workspace,runId,{...decision('page-specs'),page_specs_hash:a.page_specs_hash});
  else if(a.kind==='materials'){const {buildMaterialPack}=await import('../../ppt-content/scripts/material-pack.mjs');result=await buildMaterialPack(workspace,runId,a.input,{...decision('material-pack'),package_hash:a.package_hash,accepted_reasons:input.accepted});}
  else if(a.kind==='style'){
    const {approveStyle}=await import('../../ppt-imagegen/scripts/style-lock.mjs');
    result=await approveStyle(workspace,runId,{...decision('style'),approve_style:true,snapshot_hash:a.snapshot_hash,candidate_id:input.choice,checks:checks(v.checks.map(c=>c.id)),review_surface:'canvas'},options);
  } else if(a.kind==='layout'||a.kind==='layout-calibration') {
    const {calibrationSnapshotInWriter,calibrationChecks,recordCalibrationOperation}=await import('../../ppt-imagegen/scripts/layout-calibration.mjs');
    const {fullDeckSnapshotInWriter,recordFullDeckOperation}=await import('../../ppt-imagegen/scripts/layout-full-review.mjs');
    const full=a.kind==='layout';
    for(const p of a.snapshot.pages){
      const current=await withWriter(root,()=>full?fullDeckSnapshotInWriter(workspace,runId,options):calibrationSnapshotInWriter(workspace,runId,options));
      assert(hash(current.snapshot.pages.map(p=>p.composition_hash))===hash(a.snapshot.pages.map(p=>p.composition_hash)),'canvas-page-version-changed');
      const operation={schema_version:1,actor:'user',reason:evidence,user_message_ref:ref,timestamp:new Date().toISOString(),type:'review-page',before_hash:current.snapshot_hash,target_id:p.page_id,value:{composition_hash:p.composition_hash,checks:checks(calibrationChecks)}};
      await (full?recordFullDeckOperation:recordCalibrationOperation)(workspace,runId,operation,options);
    }
    const current=await withWriter(root,()=>full?fullDeckSnapshotInWriter(workspace,runId,options):calibrationSnapshotInWriter(workspace,runId,options));
    if(full){const {approveLayout,deckChecks}=await import('./approve-layout.mjs');result=await approveLayout(workspace,runId,{...decision('layout'),approve_layout:true,snapshot_hash:current.snapshot_hash,selected_versions:Object.fromEntries(current.snapshot.pages.map(p=>[p.page_id,p.composition_hash])),deck_checks:checks(deckChecks)},options);}
    else {const {approveLayoutCalibration}=await import('./approve-layout-calibration.mjs');result=await approveLayoutCalibration(workspace,runId,{...decision('layout-calibration'),approve_calibration:true,snapshot_hash:current.snapshot_hash},options);}
  } else if(a.kind==='final'||a.kind==='final-calibration') {
    const {recordFinalCalibrationApproval,recordFinalImageLock,finalPageChecks}=await import('../../ppt-imagegen/scripts/final-approval.mjs');
    const {finalDeckChecks}=await import('../../ppt-imagegen/scripts/final-render.mjs');const full=a.kind==='final';
    result=await (full?recordFinalImageLock:recordFinalCalibrationApproval)(workspace,runId,a.plan,{...decision(full?'final-image':'final-calibration'),[full?'approve_final_image':'approve_final_calibration']:true,plan_hash:hash(a.plan),selected_versions:Object.fromEntries(a.pages.map(p=>[p.page_id,p.composition_hash])),page_checks:Object.fromEntries(a.pages.map(p=>[p.page_id,checks(finalPageChecks)])),...(full?{calibration_lock_hash:a.calibration_lock_hash,deck_checks:checks(finalDeckChecks)}:{})},options);
  } else if(a.kind==='editable-page') {
    const {editablePageReview}=await import('./canvas-editable.mjs');result=await editablePageReview(workspace,runId,a.page_id,{...decision('editable-page'),approve_editable_page:true,page_id:a.page_id,render_id:a.render_id,review_hash:a.review_hash,checks:checks(a.required_checks),accept_powerpoint_unverified:true},options);
  } else if(a.kind==='editable') {
    const {editableDeck}=await import('../../ppt-slide/scripts/editable-deck.mjs');result=await editableDeck(workspace,runId,'approve',{...decision('editable-deck'),approve_editable_deck:true,deck_id:a.deck_id,deck_hash:a.deck_hash,review_hash:a.review_hash,checks:checks(a.required_checks),accept_powerpoint_unverified:true},options);
  } else if(a.kind==='delivery'){const {deliver}=await import('./delivery.mjs');result=await deliver(workspace,runId,'approve',null,{...decision('delivery'),accept_delivery:true,package_hash:a.package_hash},options);}
  else throw new Error('unsupported-canvas-approval');
  await writeJson(root,'workbench/approvals/'+hash(input)+'.json',{input,result,confirmation_summary:evidence,explanation_provided:Boolean(explanation),approved_at:new Date().toISOString()});
  return {status:'canvas-stage-approved',stage:input.stage,result};
}

export async function canvasOpinion(workspace,runId,input,options={}) {
  assert(has(input,['stage','content_hash','decision','note'])&&['comment','request-changes'].includes(input.decision)&&text(input.note),'invalid-canvas-opinion');rejectCredentials(input);
  const view=await canvasReview(workspace,runId,input.stage,options);assert(input.content_hash===view.content_hash,'stale-canvas-review');
  const root=await runDirectory(workspace,runId);
  return withWriter(root,async()=>{const state=await readWorkbenchFeedback(root);const request={kind:'review',stage:input.stage,...input};const id=hash(request);
    if(state.items.some(i=>i.id===id))return {status:'opinion-recorded',id};
    await writeJson(root,'workbench/requests/'+id+'.json',request);
    state.items.push({id,kind:'review',stage:input.stage,page_id:null,status:'open',note:input.note,request});await writeJson(root,'workbench/feedback.json',state);
    return {status:input.decision==='request-changes'?'changes-requested':'opinion-recorded',id,approvals_written:0};});
}

export async function resolveCanvasOpinion(workspace,runId,input,options={}) {
  assert(has(input,['id','stage','content_hash','decision','note'])&&['resolve','withdraw'].includes(input.decision)&&typeof input.note==='string'&&input.note.length<=2000,'invalid-opinion-resolution');
  assert(input.decision!=='withdraw'||text(input.note),'opinion-withdrawal-reason-required');rejectCredentials(input);
  const view=await canvasReview(workspace,runId,input.stage,options);assert(view.content_hash===input.content_hash,'stale-canvas-review');
  const root=await runDirectory(workspace,runId);return withWriter(root,async()=>{const state=await readWorkbenchFeedback(root),item=state.items.find(i=>i.id===input.id&&i.kind==='review'&&i.stage===input.stage&&i.status==='open');assert(item,'open-review-opinion-required');
    if(input.decision==='resolve'&&item.request.decision==='request-changes')assert(item.request.content_hash!==view.content_hash,'review-resolution-requires-new-version');
    const resolution={item_id:item.id,...input,note:input.note.trim()||(input.decision==='resolve'?'用户点击确认已处理':''),resolved_at:new Date().toISOString(),actor:'user'};item.status='resolved';item.resolution_hash=hash(resolution);
    await writeJson(root,'workbench/resolutions/'+item.resolution_hash+'.json',resolution);await writeJson(root,'workbench/feedback.json',state);return {status:'opinion-resolved',id:item.id};});
}
