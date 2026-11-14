import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assert, record, hash, rejectCredentials, readJson, optionalJson, writeJson, writeText, withWriter, runDirectory, failureCode } from '../../_shared/scripts/run-files.mjs';
import { validDecision } from '../../ppt-research/scripts/research.mjs';
import { validateMaterialFreeze } from '../../ppt-content/scripts/material-pack.mjs';
import { validateNarrative, validateNarrativeLock, validatePageSpecLock, validatePageSpecs, validatePageGeneration, readNarrativeDraft,
  proposeNarrativeOperation, proposePageOperation } from '../../ppt-content/scripts/narrative.mjs';
import { revisionFiles, revisionStateFile, laterWorkflowLocks, readRevisionState, readRevisionSnapshot, planPageReuse } from '../../ppt-content/scripts/narrative-revision-files.mjs';
import { assertNoCanvasRejections } from '../../_shared/scripts/workbench-feedback.mjs';
import { isSourceDisplayRevision, previewSourceDisplayDownstream, isolateSourceDisplayDownstream } from './source-display-revision.mjs';

async function assertNoLaterLocks(root) {
  for (const file of laterWorkflowLocks) assert(!(await optionalJson(root, file)), 'downstream-revision-not-supported');
}

async function buildRevision(workspace, runId, request) {
  rejectCredentials(request);
  assert(record(request) && request.schema_version === 1 && ['narrative', 'page'].includes(request.kind) &&
    Object.keys(request).every(k => ['schema_version', 'kind', 'operation'].includes(k)), 'invalid-revision-request');
  const { ctx, plan, lock } = await validateNarrativeLock(workspace, runId);
  const sourceDisplayRevision = isSourceDisplayRevision(request);
  if (!sourceDisplayRevision) await assertNoLaterLocks(ctx.root);
  const source = await readRevisionSnapshot(ctx.root);
  const pages = source['page-specs.json'];
  if (source['reuse-source.json']) {
    const current = await readRevisionState(ctx.root);
    assert(current && hash(source['reuse-source.json']) === hash(current.revision.target['reuse-source.json']) &&
      hash(source['reuse-source.json'].upstream) === hash(ctx.upstream), 'invalid-page-reuse-source');
  }
  if (pages) {
    validatePageGeneration(pages, ctx);
    assert(pages.narrative_lock_hash === hash(lock) && hash(pages.upstream) === hash(ctx.upstream), 'stale-page-specs');
    validatePageSpecs(pages.pages, plan, ctx);
  }
  if (source['page-spec-lock.json']) await validatePageSpecLock(workspace, runId);
  const target = structuredClone(source);
  let impact;
  if (request.kind === 'narrative') {
    const { candidates } = await readNarrativeDraft(ctx);
    const proposed = proposeNarrativeOperation(plan, candidates, ctx, request.operation);
    target['narrative-plan.json'] = proposed.plan;
    target['narrative-lock.json'] = null;
    target['page-specs.json'] = null;
    target['page-spec-lock.json'] = null;
    target['reuse-source.json'] = pages ? { plan, document: pages, upstream: ctx.upstream } : source['reuse-source.json'];
    const baseline = target['reuse-source.json'];
    const reuse = baseline ? planPageReuse(baseline.plan, proposed.plan, baseline.document) : {
      reusable_page_ids: [], review_required_page_ids: [], new_page_ids: proposed.plan.pages.map(p => p.page_id), removed_page_ids: [],
    };
    impact = { invalidated_locks: ['narrative', 'page-specs'], changed_page_ids: proposed.changed_page_ids,
      reusable_page_ids: reuse.reusable_page_ids, review_required_page_ids: reuse.review_required_page_ids,
      new_page_ids: reuse.new_page_ids, removed_page_ids: reuse.removed_page_ids };
  } else {
    assert(source['page-spec-lock.json'], 'page-revision-requires-approved-pages');
    const proposed = proposePageOperation(pages, plan, ctx, request.operation);
    const changed = proposed.document.pages.find(p => p.page_id === request.operation.page_id);
    changed.status = 'needs-change';
    // Bind this review generation even if the page copy later returns to earlier bytes.
    proposed.document.amendment_hash = hash({ source_hash: hash(source), request });
    target['page-specs.json'] = proposed.document;
    target['page-spec-lock.json'] = null;
    impact = { invalidated_locks: ['page-specs'], changed_page_ids: [changed.page_id],
      reusable_page_ids: pages.pages.filter(p => p.page_id !== changed.page_id).map(p => p.page_id),
      review_required_page_ids: [changed.page_id], new_page_ids: [], removed_page_ids: [] };
  }
  if (sourceDisplayRevision) {
    const downstream = await previewSourceDisplayDownstream(ctx.root);
    impact.invalidated_locks.push('layout-smoke', 'layout', 'final-calibration', 'final-images', 'editable-ppt', 'delivery', 'workbench-execution');
    impact.downstream = downstream;
  }
  const review = { schema_version: 1, run_id: runId, kind: request.kind, upstream: ctx.upstream,
    request_hash: hash(request), source_hash: hash(source), target_hash: hash(target), impact,
    plan_diagnostics: validateNarrative(target['narrative-plan.json'], ctx) };
  return { source, target, review, review_hash: hash(review), request };
}

export async function previewNarrativeRevision(workspace, runId, request) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, () => buildRevision(workspace, runId, request));
}

async function finishRevision(workspace, runId, root, current) {
  const { state, revision } = current;
  assert(revision.review.run_id === runId, 'revision-run-mismatch');
  if (state.status === 'complete') return { status: 'revision_complete', revision_hash: state.revision_hash, already_complete: true };
  const sourceDisplayRevision = isSourceDisplayRevision(revision.request);
  if (!sourceDisplayRevision) await assertNoLaterLocks(root);
  const material = await validateMaterialFreeze(workspace, runId);
  assert(material.material_freeze_hash === revision.review.upstream.material_freeze_hash, 'revision-upstream-changed');
  const candidates = await readJson(root, 'narrative/narrative-candidates.json');
  assert(hash(candidates) === revision.source['narrative-lock.json'].candidates_hash, 'revision-candidates-changed');
  const files = await readRevisionSnapshot(root);
  // Check all paths before writing any: recovery only completes our source-to-target transaction.
  for (const name of revisionFiles) assert([hash(revision.source[name]), hash(revision.target[name])].includes(hash(files[name])), 'revision-recovery-conflict');
  if (sourceDisplayRevision) await isolateSourceDisplayDownstream(root, state.revision_hash, revision.review.impact.downstream);
  const beforePlan = revision.source['narrative-plan.json'];
  if (revision.request.kind === 'narrative') {
    const plan = revision.target['narrative-plan.json'], operation = revision.request.operation;
    await writeJson(root, 'narrative/history/plan-' + hash(beforePlan) + '.json', beforePlan);
    await writeJson(root, 'narrative/operations/' + hash(operation) + '.json', {
      operation, after_hash: hash(plan), after_proposal: plan, changed_page_ids: revision.review.impact.changed_page_ids,
    });
  }
  for (const name of revisionFiles) await writeJson(root, 'narrative/' + name, revision.target[name]);
  await writeJson(root, 'narrative/narrative-diagnostics.json', { ...revision.review.plan_diagnostics,
    plan_hash: hash(revision.target['narrative-plan.json']) });
  await writeJson(root, revisionStateFile, { ...state, status: 'complete' });
  return { status: revision.request.kind === 'narrative' ? 'narrative_review' : 'page_spec_review',
    revision_hash: state.revision_hash, impact: revision.review.impact,
    plan_hash: hash(revision.target['narrative-plan.json']),
    page_specs_hash: revision.target['page-specs.json'] ? hash(revision.target['page-specs.json']) : null };
}

export async function applyNarrativeRevision(workspace, runId, request, decision, options = {}) {
  rejectCredentials(decision);
  assert(validDecision(decision, 'narrative-revision'), 'explicit-revision-decision-required');
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    await assertNoCanvasRejections(root);
    if (options.review_file_hash) {
      assert(hash(await optionalJson(root, 'narrative/revision-review.json')) === options.review_file_hash, 'stale-revision-preview');
      const {workbenchSnapshot}=await import('./workbench-model.mjs');
      assert((await workbenchSnapshot(workspace,runId)).snapshot_hash===options.snapshot_hash,'stale-workbench-operation');
    }
    const proposal = await buildRevision(workspace, runId, request);
    assert(decision.review_hash === proposal.review_hash, 'stale-revision-decision');
    const previous = await readRevisionState(root);
    const revision = { schema_version: 1, previous_revision_hash: previous?.state.revision_hash ?? null, source: proposal.source, target: proposal.target,
      review: proposal.review, request, decision };
    const state = { schema_version: 1, revision_hash: hash(revision), status: 'pending' };
    await writeJson(root, 'narrative/revisions/' + state.revision_hash + '.json', revision);
    // From this point every narrative consumer must stop until recovery or completion.
    await writeJson(root, revisionStateFile, state);
    return finishRevision(workspace, runId, root, { state, revision });
  });
}

export async function recoverNarrativeRevision(workspace, runId) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    const current = await readRevisionState(root);
    assert(current, 'no-narrative-revision');
    return finishRevision(workspace, runId, root, current);
  });
}

async function buildReuse(workspace, runId) {
  const { ctx, plan, lock } = await validateNarrativeLock(workspace, runId);
  const current = await readRevisionState(ctx.root);
  const source = await optionalJson(ctx.root, 'narrative/reuse-source.json');
  assert(source && current && hash(source) === hash(current.revision.target['reuse-source.json']) &&
    hash(source.upstream) === hash(ctx.upstream), 'invalid-page-reuse-source');
  const reuse = planPageReuse(source.plan, plan, source.document);
  const contract = { source_hash: hash(source), plan_hash: hash(plan), narrative_lock_hash: hash(lock),
    reusable_page_hashes: Object.fromEntries(reuse.reusable_pages.map(p => [p.page_id, hash(p)])),
    review_required_page_ids: reuse.review_required_page_ids, new_page_ids: reuse.new_page_ids, removed_page_ids: reuse.removed_page_ids };
  return { ctx, plan, lock, reuse, contract, reuse_hash: hash(contract) };
}

export async function previewPageReuse(workspace, runId) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    const { contract, reuse_hash } = await buildReuse(workspace, runId);
    return { ...contract, reuse_hash };
  });
}

export async function restorePageSpecs(workspace, runId, input) {
  rejectCredentials(input);
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    const { ctx, plan, lock, reuse, reuse_hash } = await buildReuse(workspace, runId);
    assert(record(input) && input.reuse_hash === reuse_hash, 'stale-page-reuse');
    assert(!(await optionalJson(root, 'narrative/page-specs.json')) && !(await optionalJson(root, 'narrative/page-spec-lock.json')), 'page-specs-already-exist');
    const required = [...reuse.review_required_page_ids, ...reuse.new_page_ids].sort();
    assert(Array.isArray(input.replacements) && input.replacements.every(record) &&
      hash(input.replacements.map(p => p.page_id).sort()) === hash(required), 'replacement-pages-required');
    const replacements = input.replacements.map(p => ({ ...p, status: 'needs-change' }));
    const available = [...reuse.reusable_pages, ...replacements];
    const pages = plan.pages.map(p => available.find(s => s.page_id === p.page_id));
    const diagnostics = validatePageSpecs(pages, plan, ctx);
    assert(diagnostics.issues.every(x => x.startsWith('page-not-ready:')), 'invalid-reused-page-specs');
    const document = { schema_version: 1, narrative_lock_hash: hash(lock), upstream: ctx.upstream,
      reuse_hash, pages };
    await writeJson(root, 'narrative/page-specs.json', document);
    return { status: 'page_spec_review', page_specs_hash: hash(document),
      reused_page_ids: reuse.reusable_page_ids, review_required_page_ids: required, diagnostics };
  });
}

const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export async function writeRevisionReview(workspace, runId, proposal) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    const current = await buildRevision(workspace, runId, proposal.request);
    assert(hash(current) === hash(proposal), 'stale-revision-preview');
    const prior = await optionalJson(root, 'narrative/revision-review.json');
    if (prior) await writeJson(root, 'narrative/revision-proposals/' + hash(prior) + '.json', prior);
    await writeJson(root, 'narrative/revision-proposals/' + hash(proposal) + '.json', proposal);
  await writeJson(root, 'narrative/revision-review.json', proposal);
  const html = '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>叙事修订影响评审</title><style>body{margin:0;padding:5vw;background:#f6f1e8;color:#24323c;font:17px/1.7 Georgia,"Songti SC",serif}main{max-width:1000px;margin:auto}h1{border-bottom:3px solid #c35c43}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#fffaf2;padding:20px}details{margin:24px 0}</style>' +
    '<main><h1>叙事修订影响评审</h1><p>只读提案，不会自动撤销旧审批。确认修订后，仍须重新审批受影响的叙事或整套页面规格。</p>' +
    '<p>修订类型：' + esc(proposal.review.kind) + '</p><h2>影响范围</h2><pre>' + esc(JSON.stringify(proposal.review.impact, null, 2)) +
    '</pre><h2>修订原因与操作</h2><pre>' + esc(JSON.stringify(proposal.request.operation, null, 2)) + '</pre>' +
    '<details><summary>完整修改后提案</summary><pre>' + esc(JSON.stringify(proposal.target, null, 2)) + '</pre></details>' +
    '<h2>决定绑定指纹</h2><pre>' + esc(proposal.review_hash) + '</pre></main></html>';
  await writeText(root, 'narrative/revision-review.html', html);
  return { html: path.join(root, 'narrative/revision-review.html'), review_hash: proposal.review_hash, impact: proposal.review.impact };
  });
}

async function main([mode, workspace, runId, inputFile]) {
  assert(workspace && runId, 'workspace-and-run-required');
  if (mode === 'recover') return recoverNarrativeRevision(workspace, runId);
  if (mode === 'reuse-preview') return previewPageReuse(workspace, runId);
  assert(inputFile, 'input-file-required');
  const input = await readJson(path.dirname(path.resolve(inputFile)), path.basename(inputFile));
  if (mode === 'preview') return writeRevisionReview(workspace, runId, await previewNarrativeRevision(workspace, runId, input.request));
  if (mode === 'apply') return applyNarrativeRevision(workspace, runId, input.request, input.decision);
  if (mode === 'reuse-pages') return restorePageSpecs(workspace, runId, input);
  throw new Error('unknown-narrative-revision-command');
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(x => process.stdout.write(JSON.stringify(x, null, 2) + '\n')).catch(e => {
    process.stderr.write(JSON.stringify({ error: failureCode(e) }) + '\n'); process.exitCode = 1;
  });
}
