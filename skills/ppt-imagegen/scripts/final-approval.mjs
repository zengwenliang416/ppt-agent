import { FULL_PAGE_CONTRACT } from '../../_shared/scripts/full-page-contract.mjs';
import { assertNoCanvasRejections } from '../../_shared/scripts/workbench-feedback.mjs';
import { assert, record, hash, rejectCredentials, readJson, optionalJson, writeJson, withWriter, runDirectory } from '../../_shared/scripts/run-files.mjs';
import { validDecision } from '../../ppt-research/scripts/research.mjs';
import { finalContextInWriter } from './final-context.mjs';
import { readFinalCompositionInWriter } from './final-compose.mjs';
import { finalConfiguration, calibrationApprovalFile, finalImageLockFile, finalDeckChecks } from './final-render.mjs';
import { withLayoutReadPass } from './layout-read-pass.mjs';
import { assertNoWorkbenchMarks } from '../../_shared/scripts/workbench-feedback.mjs';

export const finalPageChecks = ['exact_content', 'glyph_coverage', 'readability', 'layout_preservation', 'visual_artifacts', 'visual_safe_regions', '4k_provenance'];
const selections = pages => Object.fromEntries(pages.map(p => [p.page_id, p.composition_hash]));
function checks(value, names, error) {
  assert(record(value) && hash(Object.keys(value).sort()) === hash([...names].sort()) &&
    names.every(k => record(value[k]) && value[k].result === 'pass' &&
      typeof value[k].evidence_ref === 'string' && value[k].evidence_ref.trim() && value[k].evidence_ref.length <= 2000 &&
      Object.keys(value[k]).every(field => ['result', 'evidence_ref'].includes(field))), error);
}

export async function finalPagesInWriter(ctx, ids, options) {
  const pages = [], configurations = [];
  assert(ids.length > 0 && new Set(ids).size === ids.length && ids.every(id => ctx.plan.pages.some(p => p.page_id === id)), 'invalid-final-page-set');
  for (const id of ids) {
    const { manifest, visual } = await readFinalCompositionInWriter(ctx, id, options);
    const job = visual.job, receipt = visual.receipt;
    assert(job.fixture === false && receipt.fixture === false, 'synthetic-final-not-approvable');
    configurations.push(finalConfiguration(job));
    pages.push({ pipeline_contract: FULL_PAGE_CONTRACT, content_manifest_hash: manifest.content_manifest_hash, local_text_role: 'reference-only', page_id: id, composition_hash: manifest.composition_hash, composition_manifest_hash: hash(manifest),
      composition_manifest: 'imagegen/final/compositions/' + manifest.composition_hash + '/manifest.json',
      job_hash: visual.job_hash, receipt_hash: hash(receipt), page_spec_hash: job.page_spec_hash,
      layout_composition_hash: job.layout_composition_hash, layout_manifest_hash: job.layout_manifest_hash,
      original_image: 'imagegen/final/jobs/' + visual.job_hash + '/original-image.bin',
      original_hash: receipt.original_hash, native_image: 'imagegen/final/jobs/' + visual.job_hash + '/native-image.png',
      native_image_hash: receipt.native_image_hash, native_dimensions: receipt.decoded_dimensions,
      visual_image: 'imagegen/final/jobs/' + visual.job_hash + '/final-image.png', visual_image_hash: receipt.image_hash,
      standard_image: manifest.files.composite, standard_image_hash: manifest.hashes.composite,
      standard_dimensions: manifest.canvas, content_image: manifest.files.content, content_image_hash: manifest.hashes.content,
      visual_native_4k: receipt.native_4k_verified, visual_upscaled_4k: receipt.upscaled_4k,
      request_hash: job.request_hash, model: job.request.model, quality: job.request.quality,
      render_mode: job.render_mode, issue_count: 0 });
  }
  assert(configurations.every(c => hash(c) === hash(configurations[0])), 'final-calibration-configuration-mismatch');
  return { pages, configuration: configurations[0] };
}

function approveChecks(decision, scope, plan, pages) {
  rejectCredentials(decision);
  assert(validDecision(decision, scope) && decision[scope === 'final-calibration' ? 'approve_final_calibration' : 'approve_final_image'] === true,
    'explicit-final-approval-required');
  assert(decision.plan_hash === hash(plan) && hash(decision.selected_versions) === hash(selections(pages)), 'stale-final-selection');
  assert(record(decision.page_checks) && hash(Object.keys(decision.page_checks).sort()) === hash(pages.map(p => p.page_id).sort()), 'final-page-checks-required');
  for (const page of pages) checks(decision.page_checks[page.page_id], finalPageChecks, 'final-page-checks-required');
  if (scope === 'final-image') checks(decision.deck_checks, finalDeckChecks, 'final-deck-checks-required');
}

function calibrationManifest(ctx, data, decision) {
  approveChecks(decision, 'final-calibration', ctx.plan, data.pages);
  return { schema_version: 2, pipeline_contract: FULL_PAGE_CONTRACT, run_id: ctx.runId, plan_hash: hash(ctx.plan),
    layout_lock_hash: ctx.plan.layout_lock_hash, ...data, decision };
}

export async function validateFinalCalibrationInWriter(ctx, options) {
  const approval = await readJson(ctx.root, calibrationApprovalFile);
  const data = await finalPagesInWriter(ctx, ctx.plan.calibration_page_ids, options);
  const expected = calibrationManifest(ctx, data, approval.decision);
  assert(hash(expected) === hash(approval), 'invalid-final-calibration-approval');
  assert(hash(await readJson(ctx.root, 'imagegen/final/approvals/' + hash(approval) + '.json')) === hash(approval), 'final-approval-history-changed');
  return approval;
}

export async function recordFinalCalibrationApproval(workspace, runId, plan, decision, options = {}) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, () => withLayoutReadPass(async () => {
    await assertNoCanvasRejections(root);
    await assertNoWorkbenchMarks(root);
    const ctx = await finalContextInWriter(workspace, runId, plan, options);
    assert(!(await optionalJson(root, finalImageLockFile)), 'final-image-already-locked');
    const data = await finalPagesInWriter(ctx, plan.calibration_page_ids, options);
    const approval = calibrationManifest(ctx, data, decision), old = await optionalJson(root, calibrationApprovalFile);
    assert(!old || hash(old) === hash(approval), 'final-calibration-already-approved');
    if (old) await validateFinalCalibrationInWriter(ctx, options);
    else {
      await writeJson(root, 'imagegen/final/approvals/' + hash(approval) + '.json', approval);
      await writeJson(root, calibrationApprovalFile, approval);
    }
    return { status: 'final_calibration_approved', calibration_lock_hash: hash(approval), pages: data.pages };
  }));
}

export async function validateFinalCalibration(workspace, runId, plan, options = {}) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, () => withLayoutReadPass(async () => {
    const ctx = await finalContextInWriter(workspace, runId, plan, options);
    const approval = await validateFinalCalibrationInWriter(ctx, options);
    return { valid: true, calibration_lock_hash: hash(approval), page_count: approval.pages.length };
  }));
}

function imageLock(ctx, data, calibration, decision) {
  approveChecks(decision, 'final-image', ctx.plan, data.pages);
  assert(decision.calibration_lock_hash === hash(calibration) && hash(data.configuration) === hash(calibration.configuration), 'stale-final-calibration-configuration');
  return { schema_version: 2, pipeline_contract: FULL_PAGE_CONTRACT, run_id: ctx.runId, plan_hash: hash(ctx.plan),
    layout_lock_hash: ctx.plan.layout_lock_hash, layout_manifest_hash: ctx.plan.layout_manifest_hash,
    calibration_lock_hash: hash(calibration), ...data, decision, issue_count: 0,
    final_image_locked: true, editable_ppt_ready: false };
}

export async function validateFinalImageLockInWriter(ctx, options) {
  await assertNoWorkbenchMarks(ctx.root);
  const calibration = await validateFinalCalibrationInWriter(ctx, options);
  const actual = await readJson(ctx.root, finalImageLockFile);
  const data = await finalPagesInWriter(ctx, ctx.plan.pages.map(p => p.page_id), options);
  const expected = imageLock(ctx, data, calibration, actual.decision);
  assert(hash(actual) === hash(expected), 'invalid-final-image-lock');
  assert(hash(await readJson(ctx.root, 'imagegen/final/locks/' + hash(actual) + '.json')) === hash(actual), 'final-lock-history-changed');
  return { valid: true, final_image_lock_hash: hash(actual), page_count: data.pages.length, lock: actual, editable_ppt_ready: false };
}

export async function validateFinalImageLock(workspace, runId, plan, options = {}) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, () => withLayoutReadPass(async () => validateFinalImageLockInWriter(
    await finalContextInWriter(workspace, runId, plan, options), options)));
}

export async function recordFinalImageLock(workspace, runId, plan, decision, options = {}) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, () => withLayoutReadPass(async () => {
    await assertNoCanvasRejections(root);
    await assertNoWorkbenchMarks(root);
    const ctx = await finalContextInWriter(workspace, runId, plan, options);
    const calibration = await validateFinalCalibrationInWriter(ctx, options);
    const data = await finalPagesInWriter(ctx, plan.pages.map(p => p.page_id), options);
    const lock = imageLock(ctx, data, calibration, decision), old = await optionalJson(root, finalImageLockFile);
    assert(!old || hash(old) === hash(lock), 'final-image-already-locked');
    if (old) await validateFinalImageLockInWriter(ctx, options);
    else {
      await writeJson(root, 'imagegen/final/locks/' + hash(lock) + '.json', lock);
      await writeJson(root, finalImageLockFile, lock);
    }
    return { status: 'final_image_locked', final_image_lock_hash: hash(lock), page_count: data.pages.length, editable_ppt_ready: false };
  }));
}
