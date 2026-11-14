import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assert, record, hash, rejectCredentials, readJson, optionalJson, readBytes, writeJson, writeText, withWriter, runDirectory, failureCode } from '../../_shared/scripts/run-files.mjs';
import { bytesHash } from './images-provider.mjs';
import { readLayoutCompositionSetInWriter } from './layout-compose.mjs';
import { validDecision } from '../../ppt-research/scripts/research.mjs';

export const smokeDirectory = 'imagegen/layout/smoke';
export const smokeApprovalFile = smokeDirectory + '/layout-smoke-approval.json';
const stateFile = smokeDirectory + '/review-state.json';
const ownFile = fileURLToPath(import.meta.url);
const text = x => typeof x === 'string' && x.trim().length > 0 && x.length <= 2000;
const id = x => typeof x === 'string' && /^[a-z0-9][a-z0-9-]{0,79}$/.test(x);
const sha = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const emptyState = () => ({ schema_version: 1, revision: 0, pages: {}, issues: {} });
export const calibrationChecks = ['style_match', 'glyph_coverage', 'exact_text_numbers_citations', 'visual_safe_regions',
  'copy_and_citations', 'readability_contrast', 'geometry_and_hierarchy'];
const reviewTasks = new Set(['style-and-font-coverage-review-required', 'visual-content-review-required',
  'composition-contrast-and-layout-review-required', 'full-page-content-review-required', 'provider-near-aspect-normalized']);

function validChecks(checks) {
  return record(checks) && hash(Object.keys(checks).sort()) === hash([...calibrationChecks].sort()) &&
    calibrationChecks.every(k => record(checks[k]) && ['pass', 'fail'].includes(checks[k].result) && text(checks[k].evidence_ref) &&
      Object.keys(checks[k]).every(key => ['result', 'evidence_ref'].includes(key)));
}

function validateOperation(operation) {
  rejectCredentials(operation);
  assert(record(operation) && operation.schema_version === 1 && operation.actor === 'user' && text(operation.reason) &&
    text(operation.user_message_ref) && text(operation.timestamp) && Number.isFinite(Date.parse(operation.timestamp)) &&
    ['review-page', 'add-issue', 'resolve-issue'].includes(operation.type) && sha(operation.before_hash) && id(operation.target_id), 'invalid-calibration-operation');
  assert(Object.keys(operation).every(k => ['schema_version', 'actor', 'reason', 'user_message_ref', 'timestamp', 'type', 'before_hash', 'target_id', 'value'].includes(k)), 'unknown-calibration-operation-field');
}

function validateIssueValue(value) {
  assert(record(value) && id(value.issue_id) && ['issue', 'suggestion'].includes(value.kind) &&
    ['position', 'spacing', 'hierarchy', 'text', 'data', 'asset', 'visual', 'color', 'style', 'rhythm', 'repetition', 'composition'].includes(value.category) &&
    text(value.observation) && text(value.desired_outcome) && Array.isArray(value.regions) && value.regions.length <= 16 &&
    Object.keys(value).every(k => ['issue_id', 'kind', 'category', 'observation', 'desired_outcome', 'regions'].includes(k)), 'invalid-calibration-issue');
  for (const region of value.regions) assert(record(region) && Object.keys(region).length === 4 &&
    ['x', 'y', 'width', 'height'].every(k => Number.isFinite(region[k])) && region.x >= 0 && region.y >= 0 && region.width > 0 && region.height > 0 &&
    region.x + region.width <= 1 && region.y + region.height <= 1, 'invalid-normalized-issue-region');
}

function applyOperation(state, operation, policyHash, target) {
  validateOperation(operation);
  const next = structuredClone(state), value = operation.value;
  if (operation.type === 'review-page') {
    assert(sha(target) && record(value) && value.composition_hash === target && validChecks(value.checks) &&
      Object.keys(value).every(k => ['composition_hash', 'checks'].includes(k)), 'invalid-or-stale-page-review');
    const old = Object.hasOwn(state.pages, operation.target_id) ? state.pages[operation.target_id] : null;
    if (old?.composition_hash === target) assert(calibrationChecks.every(k =>
      old.checks[k].result !== 'fail' || value.checks[k].result !== 'pass'), 'failed-review-requires-new-composition');
    next.pages[operation.target_id] = { ...value, policy_hash: policyHash, reviewer: 'user',
      timestamp: operation.timestamp, user_message_ref: operation.user_message_ref, reason: operation.reason };
  }
  if (operation.type === 'add-issue') {
    validateIssueValue(value);
    assert(sha(target) && !Object.hasOwn(next.issues, value.issue_id), 'invalid-calibration-issue');
    next.issues[value.issue_id] = { ...value, target_id: operation.target_id, target_hash: target, status: 'open' };
  }
  if (operation.type === 'resolve-issue') {
    const issue = Object.hasOwn(next.issues, operation.target_id) ? next.issues[operation.target_id] : null;
    assert(issue && record(value) && text(value.evidence_ref) &&
      Object.keys(value).every(k => ['target_hash', 'evidence_ref'].includes(k)), 'unknown-issue-or-resolution');
    assert(sha(target) && value.target_hash === target && target !== issue.target_hash, 'issue-resolution-requires-new-composition');
    issue.status = 'resolved';
    issue.resolution = { ...value, user_message_ref: operation.user_message_ref, timestamp: operation.timestamp };
  }
  next.revision++;
  next.last_operation_hash = hash(operation);
  return next;
}

export async function readReviewState(root, reviewDirectory = smokeDirectory) {
  const state = await optionalJson(root, reviewDirectory + '/review-state.json') ?? emptyState();
  rejectCredentials(state);
  let current = state;
  const seen = new Set();
  while (current.revision !== 0) {
    assert(current.schema_version === 1 && Number.isInteger(current.revision) && current.revision > 0 && record(current.pages) && record(current.issues) &&
      sha(current.last_operation_hash) && !seen.has(current.last_operation_hash), 'invalid-calibration-review-state');
    seen.add(current.last_operation_hash);
    const receipt = await readJson(root, reviewDirectory + '/operations/' + current.last_operation_hash + '.json');
    assert(hash(receipt.operation) === current.last_operation_hash && receipt.after_hash === hash(current) &&
      hash(receipt.after_state) === hash(current) && sha(receipt.before_state_hash) &&
      receipt.operation.before_hash === hash(receipt.review_basis) && receipt.review_basis.review_state_hash === receipt.before_state_hash,
    'invalid-calibration-review-history');
    const previous = await readJson(root, reviewDirectory + '/history/' + receipt.before_state_hash + '.json');
    assert(hash(previous) === receipt.before_state_hash && previous.revision + 1 === current.revision, 'invalid-calibration-review-history');
    // Hash agreement alone cannot prove an operation changed only its authorized target.
    const operation = receipt.operation;
    const target = operation.type === 'review-page' ? current.pages[operation.target_id]?.composition_hash :
      operation.type === 'add-issue' ? current.issues[operation.value?.issue_id]?.target_hash : operation.value?.target_hash;
    assert(sha(receipt.review_basis.policy_hash) && hash(applyOperation(previous, operation, receipt.review_basis.policy_hash, target)) === hash(current),
      'calibration-review-transition-mismatch');
    current = previous;
  }
  assert(hash(current) === hash(emptyState()), 'unrecorded-calibration-review-state');
  for (const [pageId, page] of Object.entries(state.pages)) assert(id(pageId) && record(page) && sha(page.composition_hash) &&
    sha(page.policy_hash) && validChecks(page.checks), 'invalid-calibration-page-review');
  return state;
}

// All callers of this helper must already hold the shared Run writer.
export async function calibrationSnapshotInWriter(workspace, runId, options) {
  const set = await readLayoutCompositionSetInWriter(workspace, runId, options);
  const state = await readReviewState(set.root);
  const policyHash = hash({ schema_version: 1, checks: calibrationChecks,
    source_hash: bytesHash(await readBytes(path.dirname(ownFile), path.basename(ownFile))) });
  const selectionHash = hash({ preparation_hash: set.preparation.plan_hash, pages: set.pages });
  const epoch = await optionalJson(set.root, smokeDirectory + '/epoch.json');
  if (epoch) {
    assert(epoch.schema_version === 1 && epoch.run_id === runId && sha(epoch.previous_approval_hash) &&
      validDecision(epoch.decision, 'layout-calibration-reopen') && epoch.decision.before_lock_hash === epoch.previous_approval_hash, 'invalid-calibration-epoch');
    const old = await readJson(set.root, smokeDirectory + '/history/approvals/' + epoch.previous_approval_hash + '.json');
    assert(hash(old) === epoch.previous_approval_hash, 'invalid-calibration-epoch-history');
  }
  const basis = { selection_hash: selectionHash, review_state_hash: hash(state), policy_hash: policyHash, generation_hash: hash(epoch) };
  const { pages, issues, annotations } = evaluateLayoutReviews(set.pages, state, policyHash, selectionHash);
  const snapshot = { schema_version: 1, run_id: runId, preparation_hash: set.preparation.plan_hash, basis,
    page_ids: set.preparation.calibration_page_ids, pages, annotations, issues,
    ready: pages.length === 3 && pages.every(p => p.status !== 'missing') && issues.length === 0,
    layout_approved: false };
  return { root: set.root, state, snapshot, snapshot_hash: hash(basis) };
}

export function evaluateLayoutReviews(sourcePages, state, policyHash, selectionHash) {
  const issues = [];
  const pages = sourcePages.map(page => {
    if (page.status === 'missing') {
      const blockers = ['composition-missing', ...(page.issues ?? [])];
      issues.push('composition-missing:' + page.page_id, ...(page.issues ?? []).map(issue => page.page_id + ':' + issue));
      return { ...page, blockers, review_status: 'missing' };
    }
    const blockers = page.issues.filter(issue => !reviewTasks.has(issue));
    const review = Object.hasOwn(state.pages, page.page_id) ? state.pages[page.page_id] : null;
    const current = review?.composition_hash === page.composition_hash && review.policy_hash === policyHash;
    for (const check of calibrationChecks) {
      if (!current) blockers.push('review-required:' + check);
      else if (review.checks[check].result !== 'pass') blockers.push('review-failed:' + check);
    }
    issues.push(...blockers.map(issue => page.page_id + ':' + issue));
    return { ...page, blockers, review_status: !current ? 'unreviewed-or-stale' : blockers.length ? 'blocked' : 'reviewed',
      checks: current ? review.checks : null };
  });
  const annotations = Object.values(state.issues).map(issue => {
    assert(record(issue) && id(issue.issue_id) && ['issue', 'suggestion'].includes(issue.kind) &&
      ['open', 'resolved'].includes(issue.status) && text(issue.observation), 'invalid-calibration-issue');
    const target = issue.target_id === 'deck' ? selectionHash : pages.find(p => p.page_id === issue.target_id)?.composition_hash;
    const resolved = issue.status === 'resolved' && issue.resolution?.target_hash === target;
    if (issue.kind === 'issue' && !resolved) issues.push('open-annotation:' + issue.issue_id);
    return { ...issue, current_status: resolved ? 'resolved' : 'open', stale: issue.target_hash !== target };
  });
  return { pages, annotations, issues };
}

export async function inspectCalibration(workspace, runId, options) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    const { snapshot, snapshot_hash } = await calibrationSnapshotInWriter(workspace, runId, options);
    return { ...snapshot, snapshot_hash };
  });
}

export async function recordCalibrationOperation(workspace, runId, operation, options) {
  validateOperation(operation);
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    assert(!(await optionalJson(root, smokeApprovalFile)), 'calibration-revision-required');
    const { state, snapshot, snapshot_hash } = await calibrationSnapshotInWriter(workspace, runId, options);
    return persistReviewOperationInWriter(root, smokeDirectory, state, snapshot, snapshot_hash, operation);
  });
}

// Shared persistence only; the caller supplies a freshly validated snapshot under the Run writer.
export async function persistReviewOperationInWriter(root, reviewDirectory, state, snapshot, snapshot_hash, operation) {
    validateOperation(operation);
    assert(operation.before_hash === snapshot_hash, 'stale-calibration-operation');
    const issue = operation.type === 'resolve-issue' && Object.hasOwn(state.issues, operation.target_id) ? state.issues[operation.target_id] : null;
    const targetId = operation.type === 'resolve-issue' ? issue?.target_id : operation.target_id;
    const target = targetId === 'deck' && operation.type !== 'review-page' ? snapshot.basis.selection_hash :
      snapshot.pages.find(p => p.page_id === targetId && p.status !== 'missing')?.composition_hash;
    const next = applyOperation(state, operation, snapshot.basis.policy_hash, target);
    await writeJson(root, reviewDirectory + '/history/' + hash(state) + '.json', state);
    await writeJson(root, reviewDirectory + '/operations/' + hash(operation) + '.json', {
      operation, review_basis: snapshot.basis, before_state_hash: hash(state), after_state: next, after_hash: hash(next),
    });
    await writeJson(root, reviewDirectory + '/review-state.json', next);
    return { status: 'calibration_review_updated', review_state_hash: hash(next), revision: next.revision };
}

const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export async function buildCalibrationReview(workspace, runId, options) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    const { snapshot, snapshot_hash } = await calibrationSnapshotInWriter(workspace, runId, options);
    const html = '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>三页校准问题评审</title>' +
      '<style>body{margin:0;padding:4vw;background:#f6f1e8;color:#24323c;font:17px/1.7 Georgia,"Songti SC",serif}main{max-width:1100px;margin:auto}article{margin:32px 0;padding:20px;background:#fffaf2;border-top:3px solid #c35c43}img{max-width:100%;height:auto}pre{white-space:pre-wrap;overflow-wrap:anywhere}.issue{color:#a13620}</style><main>' +
      '<h1>三页校准问题评审</h1><p>' + (snapshot.ready ? '当前检查已满足校准审批条件，仍需用户明确批准。' : '仍有阻断项，不能批准校准。') +
      '</p><p>人工核对是绑定当前图片的观察记录，不是技术豁免。校准批准不等于整套布局批准或付费授权。</p>' +
      snapshot.pages.map(p => '<article><h2>' + esc(p.page_id) + '</h2>' + (p.status === 'missing' ? '<p class="issue">校准页缺失</p>' :
        '<p>' + (p.fixture ? '模拟图，禁止校准批准' : '待核对的 Provider 视觉合成') + '</p><img alt="' + esc(p.page_id) + ' 校准图" src="../compositions/' + p.composition_hash +
        '/composite.png"><pre>' + esc(JSON.stringify({ status: p.review_status, checks: p.checks, blockers: p.blockers }, null, 2)) + '</pre>') + '</article>').join('') +
      '<h2>问题与建议</h2><pre>' + esc(JSON.stringify(snapshot.annotations, null, 2)) + '</pre><h2>阻断项</h2><pre class="issue">' + esc(snapshot.issues.join('\n')) +
      '</pre><h2>当前评审指纹</h2><pre>' + snapshot_hash + '</pre></main></html>';
    await writeText(root, smokeDirectory + '/calibration-review.html', html);
    await writeJson(root, smokeDirectory + '/calibration-review.json', { ...snapshot, snapshot_hash, html_hash: bytesHash(Buffer.from(html)) });
    return { ...snapshot, snapshot_hash, review: path.join(root, smokeDirectory, 'calibration-review.html') };
  });
}

async function main([mode, workspace, runId, inputFile, fontFile, flag]) {
  if (['inspect', 'review'].includes(mode)) { flag = fontFile; fontFile = inputFile; }
  assert(['inspect', 'review', 'record'].includes(mode) && workspace && runId && fontFile &&
    (flag === undefined || flag === '--fixture'), 'invalid-calibration-command');
  const options = { font_file: path.resolve(fontFile), node_modules: process.env.PPT_AGENT_NODE_MODULES, fixture: flag === '--fixture' };
  if (mode === 'inspect') return inspectCalibration(workspace, runId, options);
  if (mode === 'review') return buildCalibrationReview(workspace, runId, options);
  const operation = await readJson(path.dirname(path.resolve(inputFile)), path.basename(inputFile));
  return recordCalibrationOperation(workspace, runId, operation, options);
}
if (process.argv[1] && path.resolve(process.argv[1]) === ownFile) {
  main(process.argv.slice(2)).then(x => process.stdout.write(JSON.stringify(x, null, 2) + '\n')).catch(e => {
    process.stderr.write(JSON.stringify({ error: failureCode(e) }) + '\n'); process.exitCode = 1;
  });
}
