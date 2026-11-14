import path from 'node:path';
import fs from 'node:fs/promises';
import { assert, record, hash, readBytes, readJson, optionalJson, writeJson, runDirectory, rejectCredentials, failureCode } from '../../_shared/scripts/run-files.mjs';
import { canvasReview, canvasStages, canvasSubstages } from './canvas-review.mjs';
import { workbenchSnapshot } from './workbench-model.mjs';
import { validateFeedbackResolutionInput } from './workbench-actions.mjs';

export const materialIdentity = root => hash({ kind: 'ppt-material', root });

export async function materialReviews(workspace, runId, model, options = {}) {
  const reviews = {};
  // These validators share the Run writer lock, so inspect stages sequentially.
  for (const stage of [...Object.keys(canvasStages), ...Object.keys(canvasSubstages), ...model.previews.editable.map(p => 'editable:' + p.page_id)]) {
    const { approval, ...view } = await canvasReview(workspace, runId, stage, options);
    reviews[stage] = view;
  }
  return reviews;
}

export function validateMaterialState(state, root, runId) {
  assert(record(state) && state.schema_version === 1 && state.run_id === runId && state.material_id === materialIdentity(root), 'wrong-workbench-material');
  assert(Object.keys(state).every(k => ['schema_version','run_id','material_id','updated_at','drafts','draft_conflicts','submission','submissions','submission_history'].includes(k)), 'invalid-material-state');
  assert(Number.isFinite(Date.parse(state.updated_at)) && record(state.drafts) && Object.keys(state.drafts).length <= 500, 'invalid-material-drafts');
  assert(Buffer.byteLength(JSON.stringify(state)) <= 1024 * 1024, 'material-state-too-large');
  for (const [key, draft] of Object.entries(state.drafts)) {
    assert(/^[a-z][a-z0-9:-]{0,100}\/[a-f0-9]{64}$/.test(key) && record(draft), 'invalid-material-draft');
  }
  if (state.draft_conflicts !== undefined) assert(Array.isArray(state.draft_conflicts) && state.draft_conflicts.length <= 500 && state.draft_conflicts.every(c =>
    record(c) && Object.keys(c).every(k => ['key','local','remote','recorded_at'].includes(k)) &&
    /^[a-z][a-z0-9:-]{0,100}\/[a-f0-9]{64}$/.test(c.key) && record(c.local) && record(c.remote) && Number.isFinite(Date.parse(c.recorded_at))), 'invalid-material-draft-conflict');
  const validateSubmission = (s, historical = false) => {
    const allowed = historical ? ['id','operation','status','error','recorded_at'] : ['id','operation'];
    assert(record(s) && /^[a-f0-9-]{36}$/.test(s.id) && record(s.operation) && Object.keys(s).every(k => allowed.includes(k)), 'invalid-material-submission');
    assert(s.operation.run_id === runId && s.operation.actor === 'user' && s.operation.schema_version === 1 &&
      /^[a-f0-9]{64}$/.test(s.operation.base_snapshot_hash) && Number.isFinite(Date.parse(s.operation.submitted_at)), 'invalid-material-operation');
    if (historical) assert(['applied','already-satisfied','withdrawn','stale','conflict','outcome-unknown'].includes(s.status) &&
      Number.isFinite(Date.parse(s.recorded_at)) && (s.error === undefined || typeof s.error === 'string' && s.error.length <= 2000), 'invalid-material-history');
  };
  if (state.submission !== null) validateSubmission(state.submission);
  for (const [name, historical] of [['submissions', false], ['submission_history', true]]) if (state[name] !== undefined) {
    assert(Array.isArray(state[name]) && state[name].length <= 500, 'invalid-material-submissions');
    state[name].forEach(s => validateSubmission(s, historical));
  }
  rejectCredentials(state);
  return state;
}

export const materialSubmissions = state => state ? [state.submission, ...(state.submissions ?? [])].filter(Boolean) : [];
const submissionKey = s => s.id + ':' + hash(s.operation);
const unique = items => [...new Map(items.map(item => [submissionKey(item), item])).values()];
const now = () => new Date().toISOString();

// Histories are evidence only: a browser cannot manufacture an applied receipt.
async function mergeMaterialStates(root, saved, incoming) {
  if (!saved) return incoming;
  const newer = Date.parse(incoming.updated_at) >= Date.parse(saved.updated_at) ? incoming : saved;
  const older = newer === incoming ? saved : incoming;
  const history = [...new Map([...(older.submission_history ?? []), ...(newer.submission_history ?? [])]
    .map(s => [submissionKey(s) + ':' + s.status, s])).values()];
  const pending = [];
  for (const s of unique([...materialSubmissions(saved), ...materialSubmissions(incoming)])) {
    const withdrawal = history.find(h => h.status === 'withdrawn' && submissionKey(h) === submissionKey(s));
    const receipt = withdrawal && await optionalJson(root, 'workbench/material-receipts/' + s.id + '.json');
    if (!withdrawal || receipt && ['applying','outcome-unknown'].includes(receipt.status)) pending.push(s);
  }
  return { ...newer, drafts: { ...older.drafts, ...newer.drafts }, submission: pending[0] ?? null,
    submissions: pending.slice(1), submission_history: history };
}

// Read only inert JSON. A saved material is never evaluated as JavaScript by the CLI.
export async function readMaterialState(file, root, runId) {
  const absolute = path.resolve(file), bytes = await readBytes(path.dirname(absolute), path.basename(absolute), 64 * 1024 * 1024);
  let text = bytes.toString('utf8');
  if (/^\s*</.test(text)) {
    const matches = [...text.matchAll(/^<script id="workbench-session-state" type="application\/json">([\s\S]*?)<\/script>/gm)];
    assert(matches.length === 1, 'material-state-required');
    text = matches[0][1];
  }
  return validateMaterialState(JSON.parse(text), root, runId);
}

export async function captureMaterial(workspace, runId, file) {
  const root = await runDirectory(workspace, runId), state = await readMaterialState(file, root, runId);
  const marker = path.join(root, '.material-state-lock');
  await fs.mkdir(marker, { mode: 0o700 }).catch(e => { if (e.code === 'EEXIST') throw Error('material-writer-active'); throw e; });
  try {
    // Preserve the exact observed user input even when its content version is now stale.
    await writeJson(root, 'workbench/material-history/' + hash(state) + '.json', state);
    const saved = await optionalJson(root, 'workbench/material-state.json');
    if (saved) validateMaterialState(saved, root, runId);
    const merged = validateMaterialState(await mergeMaterialStates(root, saved, state), root, runId);
    await writeJson(root, 'workbench/material-state.json', merged);
    return { root, state: merged, observed_state: state };
  } finally { await fs.rmdir(marker); }
}

// Draft autosave replaces one bounded state file. It never dispatches a
// submission, creates an approval or duplicates the HTML/media package.
export async function saveMaterialDraft(workspace, runId, state, baseStateHash) {
  const root = await runDirectory(workspace, runId);
  validateMaterialState(state, root, runId);
  const marker = path.join(root, '.material-state-lock');
  await fs.mkdir(marker, { mode: 0o700 }).catch(e => { if (e.code === 'EEXIST') throw Error('material-writer-active'); throw e; });
  try {
    const saved = await optionalJson(root, 'workbench/material-state.json');
    assert(baseStateHash === hash(saved), 'material-draft-conflict');
    if (saved) validateMaterialState(saved, root, runId);
    const merged = validateMaterialState(await mergeMaterialStates(root, saved, state), root, runId);
    await writeJson(root, 'workbench/material-state.json', merged);
    return { state: merged, state_hash: hash(merged), approvals_written: 0, provider_requests: 0 };
  } finally { await fs.rmdir(marker); }
}

const validDecision = (d, scope) => record(d) && d.scope === scope && d.decision === 'approve' && d.approved_by === 'user' &&
  Number.isFinite(Date.parse(d.approved_at)) && typeof d.user_message_ref === 'string' && d.user_message_ref.trim().length > 0;

// Recognize an already-recorded decision without inventing a new user decision,
// rewriting the approval, generating images, or conflating execution with style.
async function existingDecision(root, operation) {
  const input = operation.input;
  if (operation.type !== 'approve-review' || !record(input) || input.decision !== 'approve') return null;
  const audit = await optionalJson(root, 'workbench/approvals/' + hash(input) + '.json');
  if (audit && record(audit.input) && hash(audit.input) === hash(input) && record(audit.result) && Number.isFinite(Date.parse(audit.approved_at))) {
    return { status: 'decision-already-recorded', stage: input.stage, result: audit.result, evidence: 'workbench/approvals/' + hash(input) + '.json', provider_requests: 0, approvals_written: 0 };
  }
  if (!['requests','style-requests'].includes(input.stage) || !/^[a-f0-9]{64}$/.test(input.choice ?? '') ||
      !record(input.checks) || input.checks.execution !== true || !Object.keys(input.checks).every(k => ['execution','unknown-cost'].includes(k) && input.checks[k] === true) ||
      !Array.isArray(input.accepted) || input.accepted.length) return null;
  const registry = await optionalJson(root, 'workbench/execution-authorizations.json');
  const matches = Array.isArray(registry?.items) ? registry.items.filter(i => i.request_hash === input.choice) : [];
  const entry = matches.length === 1 ? matches[0] : null;
  if (!entry || !['style','layout','final'].includes(entry.stage) || input.stage === 'style-requests' && entry.stage !== 'style' ||
      entry.file !== 'workbench/execution-approvals/' + input.choice + '.json') return null;
  const saved = await optionalJson(root, entry.file), d = saved?.decision;
  if (saved?.request_hash !== entry.request_hash || saved?.stage !== entry.stage) return null;
  let job;
  if (entry.stage === 'style') job = await optionalJson(root, 'imagegen/style/plan.json');
  else job = await optionalJson(root, (entry.stage === 'layout' ? 'imagegen/layout/visual-jobs/' : 'imagegen/final/jobs/') + input.choice + '/job.json');
  if (!job || hash(job) !== input.choice) return null;
  const style = entry.stage === 'style', unknown = (style ? job.pricing_status : job.request?.pricing_status) === 'unknown';
  const scope = style ? 'style-preview-execution' : entry.stage === 'layout' ? 'layout-visual-execution' : 'final-render-execution';
  if (!validDecision(d, scope) || d[style ? 'plan_hash' : 'job_hash'] !== input.choice ||
      d.max_requests !== (style ? job.max_requests : 1) || d.max_cost !== (style ? job.max_cost : job.request?.max_cost) ||
      d.data_scope !== (style ? job.data_scope : job.data_scope ?? 'visual-prompt-only-no-attachments') ||
      unknown && (d.acknowledge_unknown_cost !== true || input.checks['unknown-cost'] !== true)) return null;
  return { status: 'execution-already-authorized', stage: entry.stage, request_hash: input.choice, file: entry.file,
    recorded_from: saved.recorded_from ?? 'existing-execution-approval', provider_requests: 0, approvals_written: 0 };
}

// Preflight runs before the durable dispatch marker. Independent stage updates
// may change the whole-canvas hash; only an unchanged review hash permits that
// specific review operation to proceed. All original hashes remain in history.
export async function materialOperationPreflight(workspace, runId, operation, options = {}) {
  assert(record(operation) && operation.schema_version === 1 && operation.run_id === runId && operation.actor === 'user' &&
    /^[a-f0-9]{64}$/.test(operation.base_snapshot_hash) && typeof operation.type === 'string' && record(operation.input) &&
    Number.isFinite(Date.parse(operation.submitted_at)), 'invalid-workbench-operation');
  // Reject malformed input before recording dispatch; this does not settle any
  // previous unknown outcome or replace the fresh business checks in the action.
  if (operation.type === 'resolve') validateFeedbackResolutionInput(operation.input);
  const current = await workbenchSnapshot(workspace, runId);
  const scoped = ['approve-review','review-opinion','resolve-opinion','edit-review'].includes(operation.type) &&
    typeof operation.input.stage === 'string' && /^[a-f0-9]{64}$/.test(operation.input.content_hash);
  const changed = current.snapshot_hash !== operation.base_snapshot_hash;
  const revision = operation.type === 'approve-review' && operation.input.stage === 'narrative-revision';
  if(revision)assert(!changed,'stale-workbench-operation');
  if (changed) assert(scoped, 'stale-workbench-operation');
  let review;
  if (scoped) {
    review = await canvasReview(workspace, runId, operation.input.stage, options);
    assert(review.content_hash === operation.input.content_hash, changed ? 'stale-workbench-operation' : 'stale-canvas-review');
  }
  if (operation.type === 'approve-review') {
    const input = operation.input;
    assert(Object.keys(input).every(k => ['stage','content_hash','decision','checks','accepted','choice','note'].includes(k)) &&
      input.decision === 'approve' && (input.note === undefined || typeof input.note === 'string' && input.note.length <= 2000), 'explicit-canvas-approval-required');
    assert(review, 'invalid-canvas-review');
    assert(!review.approval_blocked, 'canvas-changes-requested');
    assert(review.can_approve, 'canvas-review-not-ready');
    assert(record(input.checks) && hash(Object.keys(input.checks).sort()) === hash(review.checks.map(c => c.id).sort()) &&
      review.checks.every(c => input.checks[c.id] === true), 'canvas-observations-required');
    assert(Array.isArray(input.accepted) && hash([...input.accepted].sort()) === hash(review.accept.map(a => a.id).sort()), 'canvas-limitations-not-accepted');
    if (review.choices.length) assert(review.choices.some(c => c.id === input.choice), 'canvas-selection-required');
    if(revision)assert(input.choice===review.revision?.review_hash,'stale-revision-decision');
  }
  return { scoped_revalidation: changed, current_snapshot_hash: current.snapshot_hash, ...(changed ? { content_hash: review.content_hash } : {}) };
}

async function applySubmission(workspace, runId, root, submission, options) {
  const { id, operation } = submission, receiptFile = 'workbench/material-receipts/' + id + '.json';
  const operation_hash = hash(operation), base = { operation_hash, operation, recorded_at: now() };
  const previous = await optionalJson(root, receiptFile);
  if (previous) {
    assert(!previous.operation || hash(previous.operation) === previous.operation_hash, 'material-receipt-changed');
    assert(previous.operation_hash === operation_hash, 'material-submission-changed');
    if (previous.status === 'applied' || previous.status === 'already-satisfied') return { status: previous.status === 'applied' ? 'already-applied' : 'already-satisfied', result: previous.result };
    if (['stale','conflict'].includes(previous.status)) throw Error(previous.error ?? 'material-submission-changed');
    throw Error('material-submission-outcome-unknown');
  }
  // Changing an ID/timestamp must not replay an uncertain operation. Revision
  // proposals retain their stronger proposal-wide guard across snapshot changes.
  const receipts=await materialReceiptProjection(root,null);
  assert(!Object.values(receipts).some(r=>['applying','outcome-unknown'].includes(r.status)&&
    r.operation?.type===operation.type && (hash(r.operation.input)===hash(operation.input) ||
      operation.type==='approve-review'&&operation.input?.stage==='narrative-revision'&&
      r.operation.input?.stage==='narrative-revision'&&r.operation.input.choice===operation.input.choice)),
    'material-submission-outcome-unknown');
  const satisfied = await existingDecision(root, operation);
  if (satisfied) {
    await writeJson(root, receiptFile, { ...base, status: 'already-satisfied', result: satisfied });
    return { status: 'already-satisfied', result: satisfied };
  }
  let preflight;
  try { preflight = await materialOperationPreflight(workspace, runId, operation, options); }
  catch (error) {
    const code = failureCode(error);
    await writeJson(root, receiptFile, { ...base, status: code.startsWith('stale-') ? 'stale' : 'conflict', error: code, dispatched: false });
    throw error;
  }
  // A crash after dispatch must never blindly replay a paid authorization or approval.
  await writeJson(root, receiptFile, { ...base, status: 'applying', preflight });
  const { applyWorkbenchOperation } = await import('./workbench.mjs');
  try {
    const result = await applyWorkbenchOperation(workspace, runId, operation, options);
    await writeJson(root, receiptFile, { ...base, status: 'applied', preflight, result });
    return { status: 'material-applied', result };
  } catch (error) {
    await writeJson(root, receiptFile, { ...base, status: 'outcome-unknown', preflight, error: failureCode(error), automatic_retry: false });
    throw error;
  }
}

async function applyInWriter(workspace, runId, file, options = {}) {
  const { root, state, observed_state } = await captureMaterial(workspace, runId, file);
  // Capturing another browser's state must not silently apply submissions absent
  // from the file the caller explicitly chose to apply.
  const requested = unique(materialSubmissions(observed_state));
  if (!requested.length) return { status: 'drafts-captured', approvals_written: 0, provider_requests: 0 };
  const pending = materialSubmissions(state), all = unique([...pending, ...(state.submission_history ?? [])]), results = [];
  for (const submission of requested) {
    try {
      assert(pending.some(s => submissionKey(s) === submissionKey(submission)), 'material-submission-withdrawn');
      const conflicts = all.filter(s => s.id === submission.id && hash(s.operation) !== hash(submission.operation));
      if (conflicts.length) {
        const evidence = { status: 'conflict', error: 'material-submission-changed', submissions: [submission, ...conflicts], recorded_at: now() };
        await writeJson(root, 'workbench/material-conflicts/' + submission.id + '/' + hash(evidence.submissions) + '.json', evidence);
        throw Error('material-submission-changed');
      }
      const uncertain=(state.submission_history??[]).some(s=>s.status==='outcome-unknown'&&
        (submissionKey(s)===submissionKey(submission)||submission.operation.type==='approve-review'&&
          submission.operation.input?.stage==='narrative-revision'&&s.operation.type==='approve-review'&&
          s.operation.input?.stage==='narrative-revision'&&s.operation.input.choice===submission.operation.input.choice));
      if(uncertain){
        const receipt=await optionalJson(root,'workbench/material-receipts/'+submission.id+'.json');
        assert(receipt&&receipt.operation_hash===hash(submission.operation)&&hash(receipt.operation)===receipt.operation_hash&&
          (['applied','already-satisfied'].includes(receipt.status)||receipt.dispatched===false),'material-submission-outcome-unknown');
      }
      results.push({ id: submission.id, ...await applySubmission(workspace, runId, root, submission, options) });
    } catch (error) {
      if (requested.length === 1) throw error;
      results.push({ id: submission.id, status: 'not-applied', error: failureCode(error) });
    }
  }
  if (results.length === 1) { const { id, ...result } = results[0]; return result; }
  return { status: 'material-batch-processed', results, provider_requests: 0 };
}

// Projection only: builds never write stage approvals or settle an unknown
// dispatch. The actual imported input is still checked again by apply-material.
export async function materialReceiptProjection(root, state) {
  const receipts = {}, known = [...materialSubmissions(state), ...(state?.submission_history ?? [])];
  const entries = await fs.readdir(path.join(root, 'workbench/material-receipts')).catch(e => { if (e.code === 'ENOENT') return []; throw e; });
  assert(entries.length <= 10000, 'too-many-material-receipts');
  for (const file of entries) if (/^[a-f0-9-]{36}\.json$/.test(file)) {
    const r = await readJson(root, 'workbench/material-receipts/' + file), id = file.slice(0, -5);
    if (r.operation && hash(r.operation) !== r.operation_hash) {
      receipts[id] = { ...r, status: 'conflict', error: 'material-receipt-changed' };
      continue;
    }
    const operation = r.operation ?? known.find(s => s.id === id && hash(s.operation) === r.operation_hash)?.operation;
    receipts[id] = { ...r, ...(operation ? { operation } : {}),
      ...(r.status === 'applied' && r.result?.status === 'revision-confirmation-required' ? { confirmation: r.result } : {}) };
  }
  for (const s of unique(materialSubmissions(state))) {
    const conflicts = unique(known.filter(k => k.id === s.id)).filter(k => hash(k.operation) !== hash(s.operation));
    if (conflicts.length) {
      receipts[s.id] = { ...(receipts[s.id] ?? { status: 'conflict', operation: s.operation, operation_hash: hash(s.operation), error: 'material-submission-changed' }),
        conflicts: unique([s, ...conflicts]).map(k => ({ operation: k.operation, operation_hash: hash(k.operation), error: 'material-submission-changed' })) };
      continue;
    }
    if (!receipts[s.id]) {
      const result = await existingDecision(root, s.operation);
      if (result) receipts[s.id] = { status: 'already-satisfied', operation_hash: hash(s.operation), operation: s.operation, result };
    }
  }
  return receipts;
}

export async function applyMaterial(workspace, runId, file, options = {}) {
  const root = await runDirectory(workspace, runId), marker = path.join(root, '.material-apply-lock');
  await fs.mkdir(marker, { mode: 0o700 }).catch(e => { if(e.code === 'EEXIST') throw Error('material-writer-active'); throw e; });
  try { return await applyInWriter(workspace, runId, file, options); }
  finally { await fs.rmdir(marker); }
}

// Service submissions use the same durable identity, history, preflight,
// receipts and unknown-outcome policy as captured offline materials.
export async function applyMaterialSubmission(workspace, runId, submission, options = {}) {
  const root=await runDirectory(workspace,runId);
  const state=validateMaterialState({schema_version:1,run_id:runId,material_id:materialIdentity(root),updated_at:now(),drafts:{},submission},root,runId);
  const file='workbench/live-submissions/'+submission.id+'/'+hash(submission.operation)+'.json';
  await writeJson(root,file,state);
  try{
    const result=await applyMaterial(workspace,runId,path.join(root,file),options);
    return {...result,receipt:await readJson(root,'workbench/material-receipts/'+submission.id+'.json')};
  }catch(error){
    const receipt=await optionalJson(root,'workbench/material-receipts/'+submission.id+'.json');
    if(receipt?.operation_hash===hash(submission.operation)&&hash(receipt.operation)===receipt.operation_hash)error.material_receipt=receipt;
    throw error;
  }
}
