import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { setup } from './fixtures/material.mjs';
import { hash, optionalJson } from '../skills/_shared/scripts/run-files.mjs';
import { buildMaterialPack } from '../skills/ppt-content/scripts/material-pack.mjs';
import { saveNarrative, approveNarrative, savePageSpecs, approvePageSpecs, validateNarrativeLock, validatePageSpecLock,
  applyPageOperation, applyNarrativeOperation } from '../skills/ppt-content/scripts/narrative.mjs';
import { readRevisionSnapshot } from '../skills/ppt-content/scripts/narrative-revision-files.mjs';
import { previewNarrativeRevision, applyNarrativeRevision, recoverNarrativeRevision, previewPageReuse, restorePageSpecs,
  writeRevisionReview } from '../skills/ppt/scripts/amend-narrative.mjs';
import { renderNarrative } from '../skills/ppt-content/scripts/narrative-view.mjs';
import { inspectCheckpoint } from '../skills/ppt/scripts/checkpoint.mjs';

const decision = (scope, fields) => ({ scope, approved_by: 'user', decision: 'approve', approved_at: new Date().toISOString(), user_message_ref: 'synthetic:revision-fixture', ...fields });
const op = (before_hash, type, value, page_id) => ({ schema_version: 1, actor: 'user', timestamp: new Date().toISOString(),
  reason: 'Synthetic user-requested revision', before_hash, type, value, ...(page_id ? { page_id } : {}) });
const read = (c, name) => optionalJson(c.root, 'narrative/' + name);
const write = (c, name, value) => fs.writeFile(path.join(c.root, 'narrative', name), JSON.stringify(value));

async function locked(t) {
  const c = await setup(t);
  await buildMaterialPack(c.workspace, c.runId, c.input);
  const plan = { candidate_id: 'recommended', framework: 'pyramid', rationale: 'Evidence to action', core_message: 'Synthetic deck',
    sections: [{ section_id: 'main', title: 'Main' }], pages: ['setup', 'proof', 'climax', 'resolution', 'action'].map((role, i) => ({
      page_id: 'page-' + (i + 1), section_id: 'main', role, conclusion: 'Conclusion ' + (i + 1), seconds: 60, module_ids: ['core'],
    })) };
  const planned = await saveNarrative(c.workspace, c.runId, { candidates: [plan], selected_candidate_id: 'recommended' });
  await approveNarrative(c.workspace, c.runId, decision('narrative', { plan_hash: planned.plan_hash }));
  const pages = plan.pages.map(p => ({ page_id: p.page_id, copy: { title: p.role, conclusion: p.conclusion },
    status: 'ready', claim_ids: ['claim-one'], conflicting_claim_ids: [], dataset_ids: [], asset_ids: [], quantitative: false,
    speaker: { seconds: 60, points: ['Evidence', 'Implication'], transition: 'Next point' }, density: 'low', visual_weight: 'medium',
    layout: { grammar: 'stack', regions: [{ region_id: 'title', role: 'title', weight: 1, content_refs: ['title'] },
      { region_id: 'conclusion', role: 'conclusion', weight: 2, content_refs: ['conclusion'] }] } }));
  const saved = await savePageSpecs(c.workspace, c.runId, pages);
  await approvePageSpecs(c.workspace, c.runId, decision('page-specs', { page_specs_hash: saved.page_specs_hash }));
  return { ...c, plan, pages, planned, saved };
}

const pageRequest = c => ({ schema_version: 1, kind: 'page', operation: op(c.saved.page_specs_hash, 'edit-copy', { ...c.pages[0].copy, title: 'Clearer title' }, 'page-1') });
const reorderRequest = c => ({ schema_version: 1, kind: 'narrative', operation: op(c.planned.plan_hash, 'reorder-pages', ['page-1', 'page-3', 'page-2', 'page-4', 'page-5']) });
async function apply(c, request) {
  const preview = await previewNarrativeRevision(c.workspace, c.runId, request);
  return applyNarrativeRevision(c.workspace, c.runId, request, decision('narrative-revision', { review_hash: preview.review_hash }));
}
async function ready(c, pageId) {
  return applyPageOperation(c.workspace, c.runId, op(hash(await read(c, 'page-specs.json')), 'set-review-status', 'ready', pageId));
}

test('page-only revision preserves narrative and unaffected page bytes but requires fresh page approval', async t => {
  const c = await locked(t);
  const source = await readRevisionSnapshot(c.root);
  const upstreamBefore = await fs.readFile(path.join(c.root, 'requirements-lock.json'), 'utf8');
  const request = pageRequest(c);
  const preview = await previewNarrativeRevision(c.workspace, c.runId, request);
  assert.deepEqual(await readRevisionSnapshot(c.root), source);
  assert.deepEqual(preview.review.impact.invalidated_locks, ['page-specs']);
  await assert.rejects(applyNarrativeRevision(c.workspace, c.runId, request, {}), /explicit-revision-decision/);
  await assert.rejects(applyNarrativeRevision(c.workspace, c.runId, request, decision('narrative-revision', { review_hash: 'stale' })), /stale-revision-decision/);
  assert.equal(await read(c, 'revision-state.json'), null);
  const revised = await apply(c, request);
  assert.equal(revised.status, 'page_spec_review');
  assert.deepEqual(await read(c, 'narrative-lock.json'), source['narrative-lock.json']);
  const document = await read(c, 'page-specs.json');
  assert.equal(document.pages[0].copy.title, 'Clearer title');
  assert.equal(document.pages[0].status, 'needs-change');
  assert.deepEqual(document.pages.slice(1), c.pages.slice(1));
  await assert.rejects(validatePageSpecLock(c.workspace, c.runId), /page-spec-approval-required/);
  await assert.rejects(approvePageSpecs(c.workspace, c.runId, decision('page-specs', { page_specs_hash: hash(document) })), /page-specs-not-ready/);
  // Reverting the title cannot resurrect a previous generation's approval or stale edit.
  await applyPageOperation(c.workspace, c.runId, op(hash(document), 'edit-copy', c.pages[0].copy, 'page-1'));
  const reviewed = await ready(c, 'page-1');
  assert.deepEqual((await read(c, 'page-specs.json')).pages, c.pages);
  assert.notEqual(reviewed.page_specs_hash, c.saved.page_specs_hash);
  await assert.rejects(approvePageSpecs(c.workspace, c.runId, decision('page-specs', { page_specs_hash: c.saved.page_specs_hash })), /stale-page-spec-approval/);
  await approvePageSpecs(c.workspace, c.runId, decision('page-specs', { page_specs_hash: reviewed.page_specs_hash }));
  assert.equal((await validatePageSpecLock(c.workspace, c.runId)).valid, true);
  assert.equal(await fs.readFile(path.join(c.root, 'requirements-lock.json'), 'utf8'), upstreamBefore);
  const record = await read(c, 'revisions/' + revised.revision_hash + '.json');
  assert.deepEqual(record.source, source);
});

test('narrative reorder invalidates both locks and reuses only pages with unchanged neighborhoods', async t => {
  const c = await locked(t);
  const revised = await apply(c, reorderRequest(c));
  assert.deepEqual(revised.impact.reusable_page_ids, ['page-5']);
  assert.deepEqual(revised.impact.review_required_page_ids, ['page-1', 'page-3', 'page-2', 'page-4']);
  assert.equal(await read(c, 'narrative-lock.json'), null);
  assert.equal(await read(c, 'page-specs.json'), null);
  assert.equal((await inspectCheckpoint(c.workspace, c.runId)).stage, 'narrative_review');
  await assert.rejects(previewPageReuse(c.workspace, c.runId), /narrative-approval-required/);
  await assert.rejects(approveNarrative(c.workspace, c.runId, decision('narrative', { plan_hash: c.planned.plan_hash })), /stale-narrative-approval/);
  await approveNarrative(c.workspace, c.runId, decision('narrative', { plan_hash: revised.plan_hash }));
  const reuse = await previewPageReuse(c.workspace, c.runId);
  assert.deepEqual(reuse.reusable_page_hashes, { 'page-5': hash(c.pages[4]) });
  const replacements = c.pages.slice(0, 4).map(p => ({ ...p, speaker: { ...p.speaker, transition: 'Revised transition for ' + p.page_id } }));
  await assert.rejects(restorePageSpecs(c.workspace, c.runId, { reuse_hash: reuse.reuse_hash, replacements: replacements.slice(1) }), /replacement-pages-required/);
  await assert.rejects(restorePageSpecs(c.workspace, c.runId, { reuse_hash: 'stale', replacements }), /stale-page-reuse/);
  const restored = await restorePageSpecs(c.workspace, c.runId, { reuse_hash: reuse.reuse_hash, replacements });
  assert.deepEqual(restored.reused_page_ids, ['page-5']);
  assert.deepEqual((await read(c, 'page-specs.json')).pages.at(-1), c.pages[4]);
  assert.equal((await read(c, 'page-specs.json')).pages[0].status, 'needs-change');
  for (const id of restored.review_required_page_ids) await ready(c, id);
  await approvePageSpecs(c.workspace, c.runId, decision('page-specs', { page_specs_hash: hash(await read(c, 'page-specs.json')) }));
  assert.equal((await inspectCheckpoint(c.workspace, c.runId)).stage, 'page_specs_locked');
});

test('reuse is recalculated after further pre-approval edits rather than trusting old impact lists', async t => {
  const c = await locked(t);
  const revised = await apply(c, reorderRequest(c));
  const plan = await read(c, 'narrative-plan.json');
  const extra = op(revised.plan_hash, 'edit-narrative-page', { ...plan.pages[3], conclusion: 'Changed resolution' }, 'page-4');
  const changed = await applyNarrativeOperation(c.workspace, c.runId, extra);
  await approveNarrative(c.workspace, c.runId, decision('narrative', { plan_hash: changed.plan_hash }));
  const reuse = await previewPageReuse(c.workspace, c.runId);
  assert.deepEqual(reuse.reusable_page_hashes, {});
  assert.equal(reuse.review_required_page_ids.length, 5);
  const next = { schema_version: 1, kind: 'narrative', operation: op(changed.plan_hash, 'edit-narrative-page', { ...plan.pages[0], conclusion: 'Changed setup' }, 'page-1') };
  await apply(c, next);
  assert((await read(c, 'reuse-source.json')).document.pages.length === 5);
});

async function interrupted(c, kind = 'narrative') {
  const result = await apply(c, kind === 'narrative' ? reorderRequest(c) : pageRequest(c));
  const record = await read(c, 'revisions/' + result.revision_hash + '.json');
  // Simulate a crash after some canonical files, but before the completion marker.
  for (const [name, value] of Object.entries(record.source)) await write(c, name, value);
  await write(c, 'revision-state.json', { schema_version: 1, status: 'pending', revision_hash: result.revision_hash });
  await write(c, 'narrative-plan.json', record.target['narrative-plan.json']);
  return { result, record };
}

test('interrupted revisions block all consumers until deterministic recovery completes', async t => {
  const c = await locked(t);
  const { record } = await interrupted(c);
  const checkpoint = await inspectCheckpoint(c.workspace, c.runId);
  assert.equal(checkpoint.valid, false);
  assert.equal(checkpoint.next_step, 'recover-narrative-revision');
  await assert.rejects(renderNarrative(c.workspace, c.runId), /narrative-revision-recovery-required/);
  await assert.rejects(validateNarrativeLock(c.workspace, c.runId), /narrative-revision-recovery-required/);
  await assert.rejects(applyPageOperation(c.workspace, c.runId, pageRequest(c).operation), /narrative-revision-recovery-required/);
  const recovered = await recoverNarrativeRevision(c.workspace, c.runId);
  assert.equal(recovered.status, 'narrative_review');
  assert.deepEqual(await readRevisionSnapshot(c.root), record.target);
  assert.equal((await recoverNarrativeRevision(c.workspace, c.runId)).already_complete, true);
  assert.equal((await inspectCheckpoint(c.workspace, c.runId)).valid, true);
});

test('an actual failed canonical write leaves a recoverable journal and releases the writer', async t => {
  const c = await locked(t);
  const request = reorderRequest(c);
  const preview = await previewNarrativeRevision(c.workspace, c.runId, request);
  const rename = fs.rename;
  const target = path.join(await fs.realpath(c.root), 'narrative/page-specs.json');
  const fault = t.mock.method(fs, 'rename', async (from, to) => {
    if (to === target) throw Object.assign(new Error('injected-write-failure'), { code: 'EIO' });
    return rename(from, to);
  });
  await assert.rejects(applyNarrativeRevision(c.workspace, c.runId, request,
    decision('narrative-revision', { review_hash: preview.review_hash })), { code: 'EIO' });
  fault.mock.restore();
  assert.equal((await read(c, 'revision-state.json')).status, 'pending');
  await assert.rejects(fs.stat(path.join(c.root, '.research-write-lock')), { code: 'ENOENT' });
  assert.equal((await recoverNarrativeRevision(c.workspace, c.runId)).status, 'narrative_review');
  assert.equal((await inspectCheckpoint(c.workspace, c.runId)).stage, 'narrative_review');
});

test('restoring obsolete canonical files cannot revive an old approval generation', async t => {
  const c = await locked(t);
  const before = await readRevisionSnapshot(c.root);
  await apply(c, pageRequest(c));
  await write(c, 'page-specs.json', before['page-specs.json']);
  await write(c, 'page-spec-lock.json', before['page-spec-lock.json']);
  await assert.rejects(validatePageSpecLock(c.workspace, c.runId), /stale-page-generation/);
  const other = await locked(t);
  const old = await readRevisionSnapshot(other.root);
  await apply(other, reorderRequest(other));
  for (const name of ['narrative-plan.json', 'narrative-lock.json', 'page-specs.json', 'page-spec-lock.json']) await write(other, name, old[name]);
  await assert.rejects(validateNarrativeLock(other.workspace, other.runId), /stale-narrative-generation/);
});

test('recovery refuses unrelated intervening edits without overwriting any file', async t => {
  const c = await locked(t);
  await interrupted(c, 'page');
  const document = await read(c, 'page-specs.json');
  document.pages[2].copy.title = 'An intervening external edit';
  await write(c, 'page-specs.json', document);
  const before = await readRevisionSnapshot(c.root);
  await assert.rejects(recoverNarrativeRevision(c.workspace, c.runId), /revision-recovery-conflict/);
  assert.deepEqual(await readRevisionSnapshot(c.root), before);
  assert.equal((await read(c, 'revision-state.json')).status, 'pending');
});

test('recovery will not complete against changed upstream material bytes', async t => {
  const c = await locked(t);
  await interrupted(c);
  await fs.writeFile(path.join(c.workspace, 'public.txt'), 'Changed material');
  const before = await readRevisionSnapshot(c.root);
  await assert.rejects(recoverNarrativeRevision(c.workspace, c.runId), /material-input-changed/);
  assert.deepEqual(await readRevisionSnapshot(c.root), before);
});

test('later workflow locks block this bounded revision path without destroying existing outputs', async t => {
  const c = await locked(t);
  await fs.mkdir(path.join(c.root, 'imagegen/layout'), { recursive: true });
  await fs.writeFile(path.join(c.root, 'imagegen/layout/layout-lock.json'), '{"fixture":true}');
  const before = await readRevisionSnapshot(c.root);
  await assert.rejects(previewNarrativeRevision(c.workspace, c.runId, reorderRequest(c)), /downstream-revision-not-supported/);
  assert.deepEqual(await readRevisionSnapshot(c.root), before);
  const checkpoint = await inspectCheckpoint(c.workspace, c.runId);
  assert.equal(checkpoint.valid, false);
  assert.equal(checkpoint.next_step, 'validate-layout-lock');
  assert.deepEqual(checkpoint.blockers, ['whole-deck-renderer-and-approval-revalidation-required']);
});

test('tampered authorization records block resume even after the revision was completed', async t => {
  const c = await locked(t);
  const result = await apply(c, pageRequest(c));
  const filename = 'revisions/' + result.revision_hash + '.json';
  const record = await read(c, filename);
  record.decision.user_message_ref = 'Tampered authorization';
  await write(c, filename, record);
  assert.equal((await inspectCheckpoint(c.workspace, c.runId)).valid, false);
  await assert.rejects(validateNarrativeLock(c.workspace, c.runId), /invalid-narrative-revision-record/);
});

test('simultaneous revision requests cannot both mutate the same approved generation', async t => {
  const c = await locked(t);
  const request = pageRequest(c);
  const preview = await previewNarrativeRevision(c.workspace, c.runId, request);
  const approval = decision('narrative-revision', { review_hash: preview.review_hash });
  const results = await Promise.allSettled([applyNarrativeRevision(c.workspace, c.runId, request, approval), applyNarrativeRevision(c.workspace, c.runId, request, approval)]);
  assert.equal(results.filter(x => x.status === 'fulfilled').length, 1);
  assert.equal((await read(c, 'revision-state.json')).status, 'complete');
  assert.equal((await validateNarrativeLock(c.workspace, c.runId)).plan.pages.length, 5);
});

test('revision impact HTML escapes user input and has no live write authority', async t => {
  const c = await locked(t);
  const request = pageRequest(c);
  request.operation.reason = '<script>untrusted()</script>';
  const preview = await previewNarrativeRevision(c.workspace, c.runId, request);
  const output = await writeRevisionReview(c.workspace, c.runId, preview);
  const html = await fs.readFile(output.html, 'utf8');
  assert(html.includes('&lt;script&gt;untrusted()&lt;/script&gt;'));
  assert(!html.includes('<script>'));
  assert(html.includes(preview.review_hash));
  assert.equal((await validatePageSpecLock(c.workspace, c.runId)).valid, true);
});

test('lead CLI produces a review artifact then applies only the hash-bound revision decision', async t => {
  const c = await locked(t);
  const file = path.join(c.workspace, 'revision-input.json');
  const request = pageRequest(c);
  const cli = fileURLToPath(new URL('../skills/ppt/scripts/amend-narrative.mjs', import.meta.url));
  await fs.writeFile(file, JSON.stringify({ request }));
  const run = promisify(execFile);
  const preview = JSON.parse((await run(process.execPath, [cli, 'preview', c.workspace, c.runId, file])).stdout);
  assert((await fs.readFile(preview.html, 'utf8')).includes(preview.review_hash));
  await fs.writeFile(file, JSON.stringify({ request, decision: decision('narrative-revision', { review_hash: preview.review_hash }) }));
  const applied = JSON.parse((await run(process.execPath, [cli, 'apply', c.workspace, c.runId, file])).stdout);
  assert.equal(applied.status, 'page_spec_review');
  assert.equal((await inspectCheckpoint(c.workspace, c.runId)).stage, 'page_spec_review');
});
