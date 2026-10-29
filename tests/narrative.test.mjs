import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setup } from './fixtures/material.mjs';
import { hash } from '../skills/_shared/scripts/run-files.mjs';
import { buildMaterialPack } from '../skills/ppt-content/scripts/material-pack.mjs';
import { saveNarrative, approveNarrative, savePageSpecs, approvePageSpecs, validatePageSpecLock, applyPageOperation, applyNarrativeOperation, validateNarrativeLock } from '../skills/ppt-content/scripts/narrative.mjs';
import { buildNarrativeReview, renderNarrative } from '../skills/ppt-content/scripts/narrative-view.mjs';
import { startReview } from '../skills/_shared/scripts/serve-review.mjs';
import { inspectCheckpoint } from '../skills/ppt/scripts/checkpoint.mjs';

const decision = (scope, fields) => ({ scope, approved_by: 'user', decision: 'approve', approved_at: new Date().toISOString(), user_message_ref: 'fixture:explicit-user-decision', ...fields });
async function context(t, prepare = () => {}, pageBudget = 5) {
  const c = await setup(t, true, { pageBudget });
  await buildMaterialPack(c.workspace, c.runId, c.input);
  const roles = ['setup', 'proof', 'climax', 'resolution', 'action'];
  const candidate = { candidate_id: 'recommended', framework: 'pyramid', rationale: 'Lead with evidence, then an action',
    core_message: 'Synthetic review deck', sections: [{ section_id: 'main', title: 'Main narrative' }],
    pages: roles.map((role, i) => ({ page_id: 'page-' + (i + 1), section_id: 'main', role, conclusion: 'Conclusion ' + (i + 1), seconds: 60, module_ids: ['core'] })) };
  const input = { candidates: [candidate], selected_candidate_id: candidate.candidate_id };
  prepare(input);
  const planned = await saveNarrative(c.workspace, c.runId, input);
  const pages = candidate.pages.map(p => ({ page_id: p.page_id, copy: { title: p.role, conclusion: p.conclusion, body: 'Supported synthetic copy' },
    status: 'ready', claim_ids: ['claim-one'], conflicting_claim_ids: [], dataset_ids: [], asset_ids: [], quantitative: false,
    speaker: { seconds: 60, points: ['Explain the evidence', 'Explain the implication'], transition: 'Continue to the next point' },
    layout: { grammar: 'stack', regions: [{ region_id: 'title', role: 'title', weight: 1, content_refs: ['title'] },
      { region_id: 'main', role: 'conclusion', weight: 3, content_refs: ['conclusion', 'body'] }] }, density: 'low', visual_weight: 'medium' }));
  return { ...c, planned, pages, candidate };
}
async function narrativeApproved(c) {
  return approveNarrative(c.workspace, c.runId, decision('narrative', { plan_hash: c.planned.plan_hash }));
}

test('narrative approval precedes page generation and whole-deck approval creates a verified lock', async t => {
  const c = await context(t);
  await assert.rejects(savePageSpecs(c.workspace, c.runId, c.pages), { code: 'ENOENT' });
  await assert.rejects(approveNarrative(c.workspace, c.runId, decision('narrative', { plan_hash: 'stale' })), /stale-narrative/);
  await narrativeApproved(c);
  assert.equal((await inspectCheckpoint(c.workspace, c.runId)).stage, 'narrative_locked');
  const specs = await savePageSpecs(c.workspace, c.runId, c.pages);
  await assert.rejects(approvePageSpecs(c.workspace, c.runId, {}), /explicit-page-spec/);
  await approvePageSpecs(c.workspace, c.runId, decision('page-specs', { page_specs_hash: specs.page_specs_hash }));
  assert.equal((await validatePageSpecLock(c.workspace, c.runId)).valid, true);
  assert.equal((await inspectCheckpoint(c.workspace, c.runId)).next_step, 'flow-05-layout');
});

const readPlan = c => fs.readFile(path.join(c.root, 'narrative/narrative-plan.json'), 'utf8').then(JSON.parse);
const operation = (before_hash, type, value, page_id) => ({ schema_version: 1, actor: 'user',
  timestamp: new Date().toISOString(), reason: 'Synthetic explicit structure decision', before_hash, type, value, ...(page_id ? { page_id } : {}) });
const editNarrative = async (c, type, value, pageId) => applyNarrativeOperation(c.workspace, c.runId, operation(hash(await readPlan(c)), type, value, pageId));

test('candidate selection retains original alternatives and requires a fresh approval', async t => {
  const c = await context(t, input => {
    const alternate = structuredClone(input.candidates[0]);
    alternate.candidate_id = 'alternative';
    alternate.framework = 'scqa';
    alternate.rationale = 'Different audience emphasis';
    alternate.core_message = 'A different presentation angle';
    input.candidates.push(alternate);
    input.alternatives_reason = 'Audience emphasis remains a material choice';
  });
  const original = await fs.readFile(path.join(c.root, 'narrative/narrative-candidates.json'), 'utf8');
  const selected = await editNarrative(c, 'select-candidate', 'alternative');
  assert.equal((await readPlan(c)).framework, 'scqa');
  assert.equal((await readPlan(c)).candidate_id, 'alternative');
  assert.equal(await fs.readFile(path.join(c.root, 'narrative/narrative-candidates.json'), 'utf8'), original);
  assert.equal((await inspectCheckpoint(c.workspace, c.runId)).stage, 'narrative_review');
  await assert.rejects(narrativeApproved(c), /stale-narrative-approval/);
  await approveNarrative(c.workspace, c.runId, decision('narrative', { plan_hash: selected.plan_hash }));
  assert.equal((await validateNarrativeLock(c.workspace, c.runId)).plan.candidate_id, 'alternative');
  await assert.rejects(editNarrative(c, 'select-candidate', 'recommended'), /narrative-revision-required/);
});

test('reorder preserves page identities and unaffected content, and rejects stale sessions', async t => {
  const c = await context(t);
  const original = await readPlan(c);
  const order = ['page-1', 'page-3', 'page-2', 'page-4', 'page-5'];
  const op = operation(hash(original), 'reorder-pages', order);
  const edited = await applyNarrativeOperation(c.workspace, c.runId, op);
  assert.deepEqual((await readPlan(c)).pages, order.map(id => original.pages.find(p => p.page_id === id)));
  assert.deepEqual(edited.changed_page_ids, ['page-2', 'page-3']);
  await assert.rejects(applyNarrativeOperation(c.workspace, c.runId, op), /stale-narrative-operation/);
  await assert.rejects(editNarrative(c, 'reorder-pages', ['page-1', 'page-2']), /invalid-order-permutation/);
  await assert.rejects(editNarrative(c, 'reorder-pages', ['page-5', 'page-2', 'page-3', 'page-4', 'page-1']), /narrative-operation-invalid/);
  assert.equal(hash(await readPlan(c)), edited.plan_hash);
});

test('add and remove pages maintain retired identities, budgets and essential narrative roles', async t => {
  const c = await context(t, () => {}, 6);
  const extra = { ...c.candidate.pages[1], page_id: 'extra-proof', conclusion: 'Additional evidence' };
  await editNarrative(c, 'add-page', { after_page_id: 'page-2', page: extra });
  assert.equal((await readPlan(c)).pages[2].page_id, 'extra-proof');
  await assert.rejects(editNarrative(c, 'add-page', { after_page_id: 'page-2', page: { ...extra, page_id: 'one-too-many', conclusion: 'Beyond approved page count' } }), /page-budget-overflow/);
  await editNarrative(c, 'remove-page', null, 'extra-proof');
  const before = hash(await readPlan(c));
  await assert.rejects(editNarrative(c, 'add-page', { after_page_id: 'page-2', page: extra }), /page-id-already-used/);
  await assert.rejects(editNarrative(c, 'remove-page', null, 'page-1'), /narrative-operation-invalid/);
  await assert.rejects(editNarrative(c, 'add-page', { after_page_id: 'page-2', page: { ...extra, page_id: 'over-time', seconds: 99999 } }), /speaking-time-overflow/);
  await assert.rejects(editNarrative(c, 'add-page', { after_page_id: 'missing', page: { ...extra, page_id: 'new-proof' } }), /unknown-insertion-anchor/);
  assert.equal(hash(await readPlan(c)), before);
});

test('split and merge require explicit content and preserve first identity, modules and time', async t => {
  const c = await context(t, () => {}, 6);
  const source = c.candidate.pages[1];
  const split = [{ ...source, seconds: 30 }, { ...source, page_id: 'proof-detail', conclusion: 'Evidence detail', seconds: 30 }];
  await editNarrative(c, 'split-page', split, source.page_id);
  assert.deepEqual((await readPlan(c)).pages.slice(1, 3), split);
  await assert.rejects(editNarrative(c, 'merge-pages', { page_ids: ['page-2', 'page-3'], page: source }), /merge-requires-adjacent-pages/);
  await assert.rejects(editNarrative(c, 'merge-pages', { page_ids: ['page-2', 'proof-detail'], page: { ...source, seconds: 10 } }), /merge-time-compression/);
  await assert.rejects(editNarrative(c, 'merge-pages', { page_ids: ['page-2', 'proof-detail'], page: { ...source, module_ids: [] } }), /merge-module-or-section-loss/);
  await editNarrative(c, 'merge-pages', { page_ids: ['page-2', 'proof-detail'], page: source });
  assert.deepEqual((await readPlan(c)).pages, c.candidate.pages);
  await assert.rejects(editNarrative(c, 'split-page', split, source.page_id), /page-id-already-used/);
  await assert.rejects(editNarrative(c, 'split-page', [{ ...source, seconds: 10 }, { ...source, page_id: 'short-detail', seconds: 10 }], source.page_id), /split-time-compression/);
});

test('section reorder moves complete blocks while maintaining valid story boundaries', async t => {
  const c = await context(t, input => {
    const candidate = input.candidates[0];
    candidate.sections = ['intro', 'evidence', 'argument', 'end'].map(section_id => ({ section_id, title: section_id }));
    candidate.pages.forEach((p, i) => { p.section_id = ['intro', 'evidence', 'argument', 'end', 'end'][i]; });
  });
  await editNarrative(c, 'reorder-sections', ['intro', 'argument', 'evidence', 'end']);
  assert.deepEqual((await readPlan(c)).pages.map(p => p.page_id), ['page-1', 'page-3', 'page-2', 'page-4', 'page-5']);
  const before = hash(await readPlan(c));
  await assert.rejects(editNarrative(c, 'reorder-pages', ['page-1', 'page-2', 'page-3', 'page-4', 'page-5']), /section-order-mismatch/);
  await assert.rejects(editNarrative(c, 'reorder-sections', ['end', 'intro', 'argument', 'evidence']), /narrative-operation-invalid/);
  assert.equal(hash(await readPlan(c)), before);
});

test('structural edits preserve explicit evidence and cannot bypass the operation audit', async t => {
  const c = await context(t);
  const page = c.candidate.pages[1];
  await assert.rejects(editNarrative(c, 'edit-narrative-page', { ...page, page_id: 'replacement' }, page.page_id), /page-id-must-be-preserved/);
  await assert.rejects(editNarrative(c, 'edit-narrative-page', { ...page, module_ids: ['invented'] }, page.page_id), /unavailable-page-module/);
  const edited = await editNarrative(c, 'edit-narrative-page', { ...page, conclusion: 'An explicitly revised conclusion' }, page.page_id);
  const plan = await readPlan(c);
  assert.equal(plan.pages[1].conclusion, 'An explicitly revised conclusion');
  const receiptFile = path.join(c.root, 'narrative/operations', plan.revision.operation_hash + '.json');
  const receipt = JSON.parse(await fs.readFile(receiptFile));
  assert.equal(receipt.after_hash, edited.plan_hash);
  assert.deepEqual(receipt.after_proposal, plan);
  receipt.operation.reason = 'Altered after the fact';
  await fs.writeFile(receiptFile, JSON.stringify(receipt));
  const checkpoint = await inspectCheckpoint(c.workspace, c.runId);
  assert.equal(checkpoint.valid, false);
  assert.deepEqual(checkpoint.blockers, ['invalid-narrative-operation-receipt']);
  await assert.rejects(approveNarrative(c.workspace, c.runId, decision('narrative', { plan_hash: edited.plan_hash })), /invalid-narrative-operation-receipt/);
});

test('local review accepts typed structural edits but stale views cannot approve them', async t => {
  const c = await context(t);
  const review = await startReview({ workspace: c.workspace, runId: c.runId, timeoutMs: 10000 });
  t.after(review.close);
  const headers = { Authorization: 'Bearer ' + new URL(review.url).hash.slice(1), 'Content-Type': 'application/json', Origin: review.origin };
  const post = body => fetch(review.origin + '/operation', { method: 'POST', headers, body: JSON.stringify(body) });
  const op = operation(c.planned.plan_hash, 'reorder-pages', ['page-1', 'page-3', 'page-2', 'page-4', 'page-5']);
  const edited = await post(op);
  assert.equal(edited.status, 200);
  const result = await edited.json();
  assert.equal((await post(op)).status, 400);
  const stale = await post({ type: 'approve-narrative', before_hash: c.planned.plan_hash });
  assert.equal((await stale.json()).error, 'stale-narrative-approval');
  const view = await fetch(review.origin + '/view', { headers }).then(r => r.text());
  assert(view.includes(result.plan_hash));
  assert.equal((await post({ type: 'approve-narrative', before_hash: result.plan_hash })).status, 200);
  assert.equal((await validateNarrativeLock(c.workspace, c.runId)).plan.pages[1].page_id, 'page-3');
});

test('candidate comparison escapes untrusted input and offline snapshots have no structural write controls', async t => {
  const c = await context(t, input => {
    const alternate = { ...structuredClone(input.candidates[0]), candidate_id: 'alternative', rationale: '<img src=x onerror=alert(1)>' };
    input.candidates.push(alternate);
    input.alternatives_reason = 'Two valid structures';
  });
  const offline = await renderNarrative(c.workspace, c.runId);
  assert(offline.includes('候选叙事对比') && offline.includes('data-collapse="main"'));
  assert(offline.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert(!offline.includes('<img src=x'));
  assert(!offline.includes('data-candidate=') && !offline.includes('data-structure='));
  const live = await renderNarrative(c.workspace, c.runId, { live: true });
  assert(live.includes('data-candidate="alternative"') && live.includes('data-structure="previous"'));
  await narrativeApproved(c);
  const locked = await renderNarrative(c.workspace, c.runId, { live: true });
  assert(!locked.includes('data-candidate=') && !locked.includes('data-structure='));
});

test('page edits preserve identities and history, reject stale requests and pixel geometry', async t => {
  const c = await context(t);
  await narrativeApproved(c);
  const specs = await savePageSpecs(c.workspace, c.runId, c.pages);
  const op = { schema_version: 1, actor: 'user', timestamp: new Date().toISOString(), reason: 'Clearer title', type: 'edit-copy',
    page_id: 'page-1', before_hash: specs.page_specs_hash, value: { ...c.pages[0].copy, title: 'A clearer title' } };
  const edited = await applyPageOperation(c.workspace, c.runId, op);
  assert.deepEqual(edited.changed_page_ids, ['page-1']);
  const current = JSON.parse(await fs.readFile(path.join(c.root, 'narrative/page-specs.json')));
  assert.deepEqual(current.pages.map(p => p.page_id), c.pages.map(p => p.page_id));
  assert.deepEqual(current.pages[1], c.pages[1]);
  await assert.rejects(applyPageOperation(c.workspace, c.runId, op), /stale-page-operation/);
  await assert.rejects(applyPageOperation(c.workspace, c.runId, { ...op, before_hash: edited.page_specs_hash, type: 'set-layout', value: { ...c.pages[0].layout, x: 300 } }), /invalid-layout-grammar/);
  assert.equal((await fs.readdir(path.join(c.root, 'narrative/history'))).length, 1);
});

test('unready pages, unsupported evidence and missing datasets cannot reach page lock', async t => {
  const c = await context(t);
  await narrativeApproved(c);
  c.pages[0].claim_ids = ['invented'];
  await assert.rejects(savePageSpecs(c.workspace, c.runId, c.pages), /unsupported-page-claim/);
  c.pages[0].claim_ids = ['claim-one'];
  c.pages[0].quantitative = true;
  c.pages[1].status = 'reviewed';
  const specs = await savePageSpecs(c.workspace, c.runId, c.pages);
  assert.equal(specs.ready, false);
  await assert.rejects(approvePageSpecs(c.workspace, c.runId, decision('page-specs', { page_specs_hash: specs.page_specs_hash })), /page-specs-not-ready/);
});

test('modified material bytes invalidate downstream narrative', async t => {
  const c = await context(t);
  await fs.writeFile(path.join(c.workspace, 'public.txt'), 'Changed source');
  await assert.rejects(narrativeApproved(c), /material-input-changed/);
});

test('offline fishbone renders branches, details and escaped text without approval controls', async t => {
  const c = await context(t);
  await narrativeApproved(c);
  c.pages[0].copy.title = '<script>malicious()</script>';
  await savePageSpecs(c.workspace, c.runId, c.pages);
  const rendered = await buildNarrativeReview(c.workspace, c.runId);
  const html = await fs.readFile(rendered.html, 'utf8');
  assert(html.includes('content-branch') && html.includes('layout-branch') && html.includes('wireframe'));
  assert(html.includes('&lt;script&gt;malicious()&lt;/script&gt;'));
  assert(!html.includes('<script>malicious()'));
  assert(!html.includes('id="approve"'));
});

test('local review enforces token, origin, route allowlist and explicit approval', async t => {
  const c = await context(t);
  const review = await startReview({ workspace: c.workspace, runId: c.runId, timeoutMs: 10000 });
  t.after(review.close);
  const token = new URL(review.url).hash.slice(1);
  assert.equal(new URL(review.url).hostname, '127.0.0.1');
  assert.equal((await fetch(review.origin + '/view')).status, 403);
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Origin: review.origin };
  assert.equal((await fetch(review.origin + '/view', { headers })).status, 200);
  assert.equal((await fetch(review.origin + '/operation', { method: 'POST', headers: { ...headers, Origin: 'https://example.com' }, body: '{}' })).status, 403);
  assert.equal((await fetch(review.origin + '/operation', { method: 'POST', headers, body: JSON.stringify({ type: 'write-file' }) })).status, 400);
  const approved = await fetch(review.origin + '/operation', { method: 'POST', headers, body: JSON.stringify({ type: 'approve-narrative', before_hash: c.planned.plan_hash }) });
  assert.equal(approved.status, 200);
  const lock = JSON.parse(await fs.readFile(path.join(c.root, 'narrative/narrative-lock.json')));
  assert.equal(lock.approval.approved_by, 'user');
  assert(!JSON.stringify(lock).includes(token));
  const snapshot = await fs.readFile(path.join(c.root, 'narrative/narrative-review-snapshot.html'), 'utf8');
  assert(!snapshot.includes(token));
});
