import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assert, hash, runDirectory, readJson, optionalJson, failureCode } from '../../_shared/scripts/run-files.mjs';
import { validateIntake } from './intake.mjs';
import { validateResearchLocks, researchContext, researchReadiness } from '../../ppt-research/scripts/research.mjs';
import { validateMaterialFreeze } from '../../ppt-content/scripts/material-pack.mjs';
import { validateNarrativeLock, validatePageSpecLock, validatePageSpecs, validatePageGeneration, narrativeContext, readNarrativeDraft } from '../../ppt-content/scripts/narrative.mjs';
import { laterWorkflowLocks, readRevisionState } from '../../ppt-content/scripts/narrative-revision-files.mjs';
import { validateStyleLock } from '../../ppt-imagegen/scripts/style-lock.mjs';
import { readWorkbenchFeedback } from '../../_shared/scripts/workbench-feedback.mjs';
import { validateLayoutPreparation } from '../../ppt-imagegen/scripts/layout-preview.mjs';
import { withRuntime, runtimeNodeModules } from '../../_shared/scripts/runtime-context.mjs';

export async function inspectCheckpoint(workspace, runId, options = {}) {
  const runtimeOptions = { ...options, font_file: options.font_file ?? process.env.PPT_AGENT_FONT_FILE,
    node_modules: options.node_modules ?? runtimeNodeModules() };
  const state=await withRuntime(runtimeOptions,()=>inspectCheckpointState(workspace,runId,runtimeOptions));
  const root=await runDirectory(workspace,runId),authorizations=await optionalJson(root,'workbench/execution-authorizations.json');
  return authorizations?{...state,execution_authorizations:authorizations.items}:state;
}

async function inspectCheckpointState(workspace, runId, options) {
  const intake = await validateIntake(workspace, runId);
  if (intake.blockers.length) return { valid: false, stage: 'intake', next_step: intake.next_step, blockers: intake.blockers };
  const root = await runDirectory(workspace, runId);
  const feedback = (await readWorkbenchFeedback(root)).items.filter(i => i.status === 'open');
  if (feedback.length) return { valid: false, stage: 'workbench-feedback', next_step: 'process-workbench-feedback',
    blockers: feedback.map(i => 'pending-' + i.kind + ':' + i.id), feedback: feedback.map(i => ({ id: i.id, ...i.request })),
    workbench: { command: 'serve', run_id: runId }, approvals_written: 0 };
  try {
    const revision = await readRevisionState(root);
    if (revision?.state.status === 'pending') return { valid: false, stage: 'narrative-revision',
      next_step: 'recover-narrative-revision', blockers: ['narrative-revision-recovery-required'] };
  } catch (error) { return { valid: false, stage: 'narrative-revision', next_step: 'repair-narrative-revision-record', blockers: [failureCode(error)] }; }
  // A historical layout remains readable, but its generated pixels and approvals
  // cannot silently become evidence for the full-page text generation contract.
  const layoutState=await optionalJson(root,'imagegen/layout/layout-workflow-state.json');
  if(layoutState){
    try{
      assert(/^[a-f0-9]{64}$/.test(layoutState.plan_hash),'invalid-layout-state');
      const manifest=await readJson(root,'imagegen/layout/preparation/'+layoutState.plan_hash+'/manifest.json');
      assert(hash(manifest)===layoutState.manifest_hash&&hash(manifest.plan)===layoutState.plan_hash,'layout-manifest-changed');
      if(manifest.plan.pipeline_contract!=='full-page-text-v1')return {
        valid:false,stage:'generation-contract',next_step:'prepare-full-page-continuation',
        blockers:['full-page-contract-mismatch-replan-required'],required_pipeline_contract:'full-page-text-v1',
        historical_preparation_hash:layoutState.plan_hash,artifacts_valid:null,downstream_validated:false,
        approvals_written:0,provider_requests:0,automatic_migration:false,
        continuation:'先采集原画布草稿；保留既有资料与批准历史，按整页含文字合同准备新的参考图和准确请求，再取得该请求的执行授权。不得复用旧请求授权或删除旧锁。'};
    }catch(error){return {valid:false,stage:'generation-contract',next_step:'inspect-layout-history',blockers:[failureCode(error)],approvals_written:0};}
  }
  for (const file of ['material-freeze.json', 'narrative-lock.json', 'page-spec-lock.json', ...laterWorkflowLocks.filter(f => !['imagegen/layout/layout-lock.json', 'imagegen/final/final-image-lock.json', 'editable-ppt/editable-ppt-lock.json', 'delivery/delivery-lock.json'].includes(f))]) {
    if (await optionalJson(root, file)) return { valid: false, stage: 'later-flow', next_step: 'validate-later-flow', blockers: ['downstream-validator-not-implemented:' + file] };
  }
  if (await optionalJson(root, 'style-lock.json')) {
    try { await validateStyleLock(workspace, runId, options); }
    catch (error) { return { valid: false, stage: 'style', next_step: 'validate-style-lock', blockers: [failureCode(error)] }; }
  }
  if ((await optionalJson(root, 'delivery/publication.json'))?.status === 'pending') return { valid: false, stage: 'delivery-recovery',
    next_step: 'recover-delivery-publication', blockers: ['delivery-publication-recovery-required'], downstream_validated: false };
  if (await optionalJson(root, 'delivery/delivery-lock.json')) return { valid: false, stage: 'delivery',
    next_step: 'validate-delivery-lock', blockers: ['live-upstream-and-delivery-revalidation-required'], downstream_validated: false };
  if (await optionalJson(root, 'output/delivery-manifest.json')) return { valid: false, stage: 'delivery-review',
    next_step: 'review-delivery-package', blockers: ['current-delivery-package-review-required'], downstream_validated: false };
  if (await optionalJson(root, 'editable-ppt/editable-ppt-lock.json')) return { valid: false, stage: 'editable-ppt',
    next_step: 'validate-editable-ppt-lock', blockers: ['live-upstream-and-editable-deck-revalidation-required'], downstream_validated: false };
  if (await optionalJson(root, 'editable-ppt/final/deck-selection.json')) return { valid: false, stage: 'editable-ppt-review',
    next_step: 'review-editable-ppt', blockers: ['current-whole-deck-review-required'], downstream_validated: false };
  if (await optionalJson(root, 'imagegen/final/final-image-lock.json')) return { valid: false, stage: 'final-images',
    next_step: 'validate-final-image-lock', blockers: ['current-final-pixels-and-approval-revalidation-required'], downstream_validated: false };
  if (await optionalJson(root, 'imagegen/final/final-calibration-approval.json')) return { valid: false, stage: 'final-calibration',
    next_step: 'validate-final-calibration', blockers: ['current-final-calibration-revalidation-required'], downstream_validated: false };
  if (await optionalJson(root, 'imagegen/layout/layout-lock.json')) return { valid: false, stage: 'layout',
    next_step: await optionalJson(root, 'imagegen/final/render-mode-plan.json') ? 'validate-final-render-plan' : 'validate-layout-lock',
    blockers: ['whole-deck-renderer-and-approval-revalidation-required'], downstream_validated: false };
  if (await optionalJson(root, 'narrative/page-spec-lock.json')) {
    try {
      const pageGate = await validatePageSpecLock(workspace, runId);
      if (await optionalJson(root, 'imagegen/layout/full-deck/state.json')) return { valid: false, stage: 'full-deck-layout',
        next_step: 'review-full-deck-layout', blockers: ['current-full-deck-revalidation-required'], downstream_validated: false };
      if (await optionalJson(root, 'imagegen/layout/smoke/layout-smoke-approval.json')) return { valid: false, stage: 'layout-calibration',
        next_step: 'validate-layout-calibration', blockers: ['renderer-font-visual-and-calibration-revalidation-required'], downstream_validated: false };
      if (await optionalJson(root, 'imagegen/layout/smoke/review-state.json')) return { valid: false, stage: 'layout-calibration-review',
        next_step: 'review-layout-calibration', blockers: ['current-calibration-review-required'], downstream_validated: false };
      if (await optionalJson(root, 'imagegen/layout/composition-state.json')) return { valid: false, stage: 'layout-composition',
        next_step: 'validate-layout-compositions', blockers: ['renderer-font-and-visual-revalidation-required'], downstream_validated: false };
      if (await optionalJson(root, 'imagegen/layout/layout-workflow-state.json')) {
        if (!options.font_file) return { valid: false, stage: 'layout-preparation',
          next_step: 'validate-layout-preparation', blockers: ['explicit-font-file-required'],
          artifacts_valid: null, layout_approvable: false, layout_approved: false, downstream_validated: false };
        try {
          const preparation = await validateLayoutPreparation(workspace, runId, options);
          return { ...preparation, artifacts_valid: true, layout_approvable: false,
            runtime_validated: true, validated_scope: 'layout-preparation', downstream_validated: false };
        } catch (error) {
          const code = failureCode(error);
          return { valid: false, stage: 'layout-preparation',
            next_step: code === 'stale-layout-preparation' ? 'prepare-layout-calibration' : 'repair-layout-preparation',
            blockers: [code], artifacts_valid: null, layout_approvable: false, layout_approved: false,
            runtime_validated: false, downstream_validated: false };
        }
      }
      return { ...pageGate, blockers: [], downstream_validated: false };
    }
    catch (error) { return { valid: false, stage: 'page-specs', next_step: 'revalidate-page-specs', blockers: [failureCode(error)] }; }
  }
  if (await optionalJson(root, 'narrative/narrative-lock.json')) {
    try {
      const { ctx, plan, lock } = await validateNarrativeLock(workspace, runId);
      const pages = await optionalJson(root, 'narrative/page-specs.json');
      if (pages) {
        validatePageGeneration(pages, ctx);
        assert(pages.narrative_lock_hash === hash(lock) && hash(pages.upstream) === hash(ctx.upstream), 'stale-page-specs');
        return { valid: true, stage: 'page_spec_review', next_step: 'flow-04-page-spec-review',
          diagnostics: validatePageSpecs(pages.pages, plan, ctx), blockers: [], downstream_validated: false };
      }
      return { valid: true, stage: 'narrative_locked', next_step: 'flow-04-page-specs', blockers: [], downstream_validated: false };
    } catch (error) { return { valid: false, stage: 'narrative', next_step: 'revalidate-narrative', blockers: [failureCode(error)] }; }
  }
  if (await optionalJson(root, 'narrative/narrative-plan.json')) {
    try {
      const { diagnostics } = await readNarrativeDraft(await narrativeContext(workspace, runId));
      return { valid: true, stage: 'narrative_review', next_step: 'flow-04-narrative-review', diagnostics, blockers: [], downstream_validated: false };
    } catch (error) { return { valid: false, stage: 'narrative', next_step: 'revalidate-narrative', blockers: [failureCode(error)] }; }
  }
  if (await optionalJson(root, 'materials/material-freeze.json')) {
    try {
      return { ...await validateMaterialFreeze(workspace, runId), blockers: [], downstream_validated: false };
    } catch (error) {
      return { valid: false, stage: 'materials', next_step: 'revalidate-materials', blockers: [failureCode(error)] };
    }
  }
  const research = await optionalJson(root, 'research-lock.json');
  const requirements = await optionalJson(root, 'requirements-lock.json');
  if (research || requirements) {
    if (!research || !requirements) return { valid: false, stage: 'research', next_step: 'repair-dual-lock', blockers: ['partial-dual-lock'] };
    try {
      const locks = await validateResearchLocks(workspace, runId);
      if (!(await optionalJson(root, 'style-lock.json')) && await optionalJson(root, 'imagegen/style/plan.json'))
        return { valid: false, stage: 'style-review', next_step: 'review-style-candidates', blockers: ['style-selection-and-approval-required'] };
      return { ...locks, stage: 'requirements_locked', blockers: [], downstream_validated: false };
    } catch (error) {
      return { valid: false, stage: 'research', next_step: 'revalidate-research', blockers: [failureCode(error)] };
    }
  }
  const plan = await optionalJson(root, 'research-plan.json');
  if(!plan){
    const confirmation=await optionalJson(root,'brief-confirmation.json'),brief=await optionalJson(root,'brief-draft.json');
    if(brief&&confirmation?.brief_hash===hash(brief)&&confirmation?.scope==='initial-brief'&&confirmation?.approved_by==='user'&&confirmation?.decision==='confirm')return {valid:true,stage:'brief_confirmed',next_step:'flow-02-research-prepare',brief_file:'brief-draft.json',research_approved:false,blockers:[]};
    return {valid:true,stage:'intake',next_step:'flow-02-clarification',blockers:[]};
  }
  try {
    await researchContext(root);
  } catch (error) {
    return { valid: false, stage: 'research-planning', next_step: 'flow-02-plan-review', blockers: [failureCode(error)] };
  }
  try {
    const research = await researchReadiness(workspace, runId);
    return { valid: research.issues.length === 0, stage: research.ready_for_review ? 'research-review' : research.issues.length ? 'research-blocked' : 'researching',
      next_step: research.ready_for_review ? 'flow-02-research-review' : research.state === 'aggregate-required' ? 'flow-02-aggregate-saved' : 'flow-02-evidence-validation',
      blockers: research.issues, research };
  } catch (error) {
    return { valid: false, stage: 'research-blocked', next_step: 'flow-02-evidence-validation', blockers: [failureCode(error)] };
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  inspectCheckpoint(process.argv[2], process.argv[3], { font_file: process.argv[4] ? path.resolve(process.argv[4]) : undefined }).then(x => process.stdout.write(JSON.stringify(x, null, 2) + '\n')).catch(e => {
    process.stderr.write(JSON.stringify({ error: failureCode(e) }) + '\n'); process.exitCode = 1;
  });
}
