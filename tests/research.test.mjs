import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { initializeRun } from '../skills/ppt/scripts/intake.mjs';
import { hash } from '../skills/_shared/scripts/run-files.mjs';
import { prepareResearch, approvePlan, aggregateResearch, reviewInput, lockResearch, validateResearchLocks, evaluateEvidence, saveTrack, trackProgress, canonicalSourceKey, briefIntake, applyBriefResponse, renderBriefForm } from '../skills/ppt-research/scripts/research.mjs';
import { previewAmendment, amendRequirements } from '../skills/ppt/scripts/amend-requirements.mjs';
import { buildReview } from '../skills/ppt-research/scripts/build-research-review.mjs';
import { inspectCheckpoint } from '../skills/ppt/scripts/checkpoint.mjs';

import { fixture } from './fixtures/research.mjs';
async function setup(t) {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'ppt-research-'));
  t.after(() => fs.rm(workspace, { recursive: true, force: true }));
  await initializeRun({ workspace, runId: 'sample', input: { text: 'Build a public sample deck', intent: 'new-deck', reason: 'Explicit new request' } });
  return { workspace, runId: 'sample', root: path.join(workspace, 'openspec/changes/sample'), ...fixture() };
}
const decision = (scope, extra) => ({ scope, approved_by: 'user', decision: 'approve', user_message_ref: 'fixture:user-approval', approved_at: new Date().toISOString(), ...extra });
async function lock(c) {
  const reviewed = await reviewInput(c.workspace, c.runId, c.brief);
  return lockResearch(c.workspace, c.runId, c.brief, decision('research-and-requirements', { ...reviewed, approve_research: true, approve_requirements: true, accepted_gap_ids: [] }));
}

test('public research -> corpus -> exact review -> dual lock; drift invalidates resume', async t => {
  const c = await setup(t);
  assert.equal((await prepareResearch(c.workspace, c.runId, c.brief, c.plan)).status, 'researching');
  assert.equal((await aggregateResearch(c.workspace, c.runId, c.tracks)).ready_for_review, true);
  await lock(c);
  assert.equal((await validateResearchLocks(c.workspace, c.runId)).valid, true);
  const trackPath = path.join(c.root, 'research/tracks/facts.json');
  const track = JSON.parse(await fs.readFile(trackPath));
  track.claims[0].statement = 'A changed claim';
  await fs.writeFile(trackPath, JSON.stringify(track));
  await assert.rejects(validateResearchLocks(c.workspace, c.runId), /corpus-track-mismatch/);
});

test('brief form records only open fields and writes no approval lock', async t => {
  const c = await setup(t);
  c.brief.fields.purpose = { value: '建议用途', origin: 'model_suggestion' };
  delete c.brief.fields.audience;
  await fs.writeFile(path.join(c.root, 'brief-draft.json'), JSON.stringify({ schema_version: 1, fields: c.brief.fields }));
  const intake = briefIntake({ schema_version: 1, fields: c.brief.fields });
  assert.equal(intake.fields.some(field => field.name === 'purpose' && field.status === 'model_suggestion'), true);
  assert.equal(intake.fields.some(field => field.name === 'audience'), true);
  assert.equal(intake.fields.some(field => field.name === 'use_context'), false);
  const form = await renderBriefForm(c.workspace, c.runId);
  assert.equal(form.approvals_written, 0);
  assert.equal((await fs.readFile(path.join(c.root, 'brief-form.html'), 'utf8')).includes('id="intake-dialog"'), true);
  const response = { schema_version: 1, stage: 'brief', review_hash: intake.review_hash, decision: 'provide-fields', approvals_written: false,
    fields: Object.fromEntries(intake.fields.map(field => [field.name, { value: field.kind === 'number' ? 8 : field.name === 'confidentiality' ? 'public' : field.name }])) };
  const saved = await applyBriefResponse(c.workspace, c.runId, response);
  assert.equal(saved.approvals_written, 0);
  assert.deepEqual(saved.research_missing, []);
  const draft = JSON.parse(await fs.readFile(path.join(c.root, 'brief-draft.json'), 'utf8'));
  assert.equal(draft.fields.audience.origin, 'user_explicit');
  assert.equal(draft.fields.purpose.value, 'purpose');
  await assert.rejects(fs.stat(path.join(c.root, 'research-lock.json')), { code: 'ENOENT' });
  await assert.rejects(applyBriefResponse(c.workspace, c.runId, response), /stale-brief-response/);
  await fs.writeFile(path.join(c.root, 'research-plan.json'), '{}\n');
  const again = briefIntake(draft);
  await assert.rejects(applyBriefResponse(c.workspace, c.runId, { ...response, review_hash: again.review_hash, fields: { language: { value: '中文' } } }), /brief-plan-already-prepared/);
});

test('one missing field is asked without creating a research plan', async t => {
  const c = await setup(t);
  delete c.brief.fields.audience;
  const result = await prepareResearch(c.workspace, c.runId, c.brief, c.plan);
  assert.equal(result.next_question, 'audience');
  await assert.rejects(fs.stat(path.join(c.root, 'research-plan.json')), { code: 'ENOENT' });
});

test('sensitive plan cannot collect until exact user approval', async t => {
  const c = await setup(t);
  c.plan.risks.sensitive = true;
  const state = await prepareResearch(c.workspace, c.runId, c.brief, c.plan);
  assert.equal(state.status, 'awaiting_plan_approval');
  await assert.rejects(aggregateResearch(c.workspace, c.runId, c.tracks), /plan-approval-required/);
  await assert.rejects(approvePlan(c.workspace, c.runId, decision('research-plan', { plan_hash: 'wrong' })), /stale-plan-approval/);
  await approvePlan(c.workspace, c.runId, decision('research-plan', { plan_hash: state.plan_hash }));
  assert.equal((await aggregateResearch(c.workspace, c.runId, c.tracks)).ready_for_review, true);
});

test('one publisher, hidden contradiction and unsupported critical questions cannot pass', () => {
  for (const mutation of [
    t => { t.sources[1].independence_key = t.sources[0].independence_key; },
    t => { t.claims[0].contradicting = ['quality-two']; },
    t => { t.outcomes[0].claim_ids = []; },
    t => { t.claims[0].criticality = 'context'; }
  ]) {
    const c = fixture(); mutation(c.tracks[0]);
    assert.equal(evaluateEvidence(c.plan, c.tracks).coverage.ready_for_review, false);
  }
});

test('stale evidence and exhausted budgets stay visible, not ready', () => {
  const c = fixture();
  c.tracks[0].sources[0].published_at = '2000-01-01';
  c.tracks[0].usage.queries = 11;
  const result = evaluateEvidence(c.plan, c.tracks);
  assert(result.coverage.issues.includes('stale-source:primary-one'));
  assert(result.coverage.issues.includes('research-budget-exceeded'));
});

test('lock rejects missing explicit approval and a changed review fingerprint', async t => {
  const c = await setup(t);
  await prepareResearch(c.workspace, c.runId, c.brief, c.plan);
  await aggregateResearch(c.workspace, c.runId, c.tracks);
  await assert.rejects(lockResearch(c.workspace, c.runId, c.brief, {}), /explicit-dual/);
  const reviewed = await reviewInput(c.workspace, c.runId, c.brief);
  c.brief.fields.page_budget.value = 8;
  await assert.rejects(lockResearch(c.workspace, c.runId, c.brief, decision('research-and-requirements', {
    ...reviewed, approve_research: true, approve_requirements: true, accepted_gap_ids: []
  })), /stale-review-approval/);
});

test('source access outside approved risk scope is rejected', () => {
  const c = fixture(); c.tracks[0].sources[0].access = 'private';
  assert.throws(() => evaluateEvidence(c.plan, c.tracks), /unapproved-source-access/);
});

test('symlink track directory cannot redirect research writes', async t => {
  const c = await setup(t);
  await prepareResearch(c.workspace, c.runId, c.brief, c.plan);
  await fs.mkdir(path.join(c.root, 'research'));
  await fs.symlink(os.tmpdir(), path.join(c.root, 'research/tracks'));
  await assert.rejects(aggregateResearch(c.workspace, c.runId, c.tracks), /unsafe-artifact-directory/);
});

test('review renders escaped content and never grants approval; checkpoint consumes actual dual locks', async t => {
  const c = await setup(t);
  assert.equal((await inspectCheckpoint(c.workspace, c.runId)).stage, 'intake');
  c.brief.fields.purpose.value = '<script>unsafe()</script>';
  await prepareResearch(c.workspace, c.runId, c.brief, c.plan);
  assert.equal((await inspectCheckpoint(c.workspace, c.runId)).stage, 'researching');
  await aggregateResearch(c.workspace, c.runId, c.tracks);
  const review = await buildReview(c.workspace, c.runId, c.brief);
  const html = await fs.readFile(review.html, 'utf8');
  assert(html.includes('&lt;script&gt;unsafe()&lt;/script&gt;'));
  assert(!html.includes('<script>unsafe()'));
  await assert.rejects(fs.stat(path.join(c.root, 'research-lock.json')), { code: 'ENOENT' });
  await lock(c);
  assert.equal((await inspectCheckpoint(c.workspace, c.runId)).stage, 'requirements_locked');
  await fs.unlink(path.join(c.root, 'requirements-lock.json'));
  assert.deepEqual((await inspectCheckpoint(c.workspace, c.runId)).blockers, ['partial-dual-lock']);
});

test('noncritical evidence gaps require named user acceptance', async t => {
  const c = await setup(t);
  c.plan.questions[0].critical = false;
  c.tracks[0].outcomes[0].status = 'insufficient';
  c.tracks[0].gaps.push({ gap_id: 'missing-context', question_id: 'question-one', severity: 'non-critical', description: 'Missing context', safer_wording: 'Limited to the observed sample' });
  await prepareResearch(c.workspace, c.runId, c.brief, c.plan);
  await aggregateResearch(c.workspace, c.runId, c.tracks);
  await assert.rejects(lock(c), /gap-acceptance-required/);
  const reviewed = await reviewInput(c.workspace, c.runId, c.brief);
  await lockResearch(c.workspace, c.runId, c.brief, decision('research-and-requirements', { ...reviewed, approve_research: true, approve_requirements: true, accepted_gap_ids: ['missing-context'] }));
  assert.equal((await validateResearchLocks(c.workspace, c.runId)).valid, true);
});

test('credentials and full source bodies never enter the research ledger', async t => {
  const c = await setup(t);
  await prepareResearch(c.workspace, c.runId, c.brief, c.plan);
  c.tracks[0].sources[0].api_key = 'synthetic-test-value';
  await assert.rejects(aggregateResearch(c.workspace, c.runId, c.tracks), /credential-field/);
  delete c.tracks[0].sources[0].api_key;
  c.tracks[0].sources[0].body = 'Private full text';
  await assert.rejects(aggregateResearch(c.workspace, c.runId, c.tracks), /unexpected-source-field/);
  await assert.rejects(fs.stat(path.join(c.root, 'research/sources.jsonl')), { code: 'ENOENT' });
});

test('approved history cannot be overwritten and later-flow markers are not silently skipped', async t => {
  const c = await setup(t);
  await prepareResearch(c.workspace, c.runId, c.brief, c.plan);
  await aggregateResearch(c.workspace, c.runId, c.tracks);
  await lock(c);
  await assert.rejects(prepareResearch(c.workspace, c.runId, c.brief, c.plan), /research-already-locked/);
  c.brief.fields.page_budget.value = 7;
  await assert.rejects(lock(c), /existing-lock-requires-amendment/);
  await fs.writeFile(path.join(c.root, 'layout-lock.json'), '{}');
  assert.deepEqual((await inspectCheckpoint(c.workspace, c.runId)).blockers, ['downstream-validator-not-implemented:layout-lock.json']);
});

test('tracks save incrementally, resume from receipts and aggregate without collecting again', async t => {
  const c = await setup(t);
  c.plan.questions.push({ ...c.plan.questions[0], id: 'question-two' });
  c.plan.tracks.push({ id: 'cases', question_ids: ['question-two'] });
  const second = structuredClone(c.tracks[0]);
  second.track_id = 'cases'; second.outcomes[0].question_id = 'question-two';
  await prepareResearch(c.workspace, c.runId, c.brief, c.plan);
  const progress = await trackProgress(c.workspace, c.runId);
  await assert.rejects(saveTrack(c.workspace, c.runId, c.tracks[0], 'wrong'), /stale-track-request/);
  assert.equal((await saveTrack(c.workspace, c.runId, c.tracks[0], progress.tracks[0].request_hash)).reused, false);
  assert.equal((await saveTrack(c.workspace, c.runId, c.tracks[0], progress.tracks[0].request_hash)).reused, true);
  assert.deepEqual((await trackProgress(c.workspace, c.runId)).tracks.map(x => x.state), ['reusable', 'missing']);
  await assert.rejects(aggregateResearch(c.workspace, c.runId), /track-receipts-incomplete/);
  await saveTrack(c.workspace, c.runId, second, progress.tracks[1].request_hash);
  assert.equal((await aggregateResearch(c.workspace, c.runId)).ready_for_review, true);
  await lock(c);
  assert.equal((await validateResearchLocks(c.workspace, c.runId)).valid, true);
});

test('canonical source URLs cannot masquerade as independent corroboration', () => {
  assert.equal(canonicalSourceKey('https://example.com/report?b=2&utm_source=feed&a=1#page'), 'https://example.com/report?a=1&b=2');
  const c = fixture();
  c.tracks[0].sources[0].location = 'https://example.com/report';
  c.tracks[0].sources[1].location = 'https://example.com/report?utm_source=other';
  assert.equal(evaluateEvidence(c.plan, c.tracks).coverage.ready_for_review, false);
  assert.throws(() => canonicalSourceKey('https://user:password@example.com/report'), /credentials-forbidden/);
});

test('presentation-only amendment preserves research bytes and archives the previous requirements', async t => {
  const c = await setup(t);
  await prepareResearch(c.workspace, c.runId, c.brief, c.plan);
  await aggregateResearch(c.workspace, c.runId, c.tracks);
  await lock(c);
  const researchBytes = await fs.readFile(path.join(c.root, 'research-lock.json'));
  const before = JSON.parse(await fs.readFile(path.join(c.root, 'requirements-lock.json')));
  const nextBrief = structuredClone(c.brief);
  nextBrief.fields.page_budget.value = 8;
  const preview = await previewAmendment(c.workspace, c.runId, nextBrief);
  assert.equal(preview.preserve_research, true);
  const approve = decision('requirements-amendment', { ...preview, approve_requirements: true });
  await assert.rejects(amendRequirements(c.workspace, c.runId, nextBrief, { ...approve, before_lock_hash: 'stale' }), /stale-amendment/);
  await amendRequirements(c.workspace, c.runId, nextBrief, approve);
  assert.deepEqual(await fs.readFile(path.join(c.root, 'research-lock.json')), researchBytes);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(c.root, 'research/history/requirements/' + hash(before) + '.json'))), before);
  assert.equal((await validateResearchLocks(c.workspace, c.runId)).valid, true);
  await assert.rejects(amendRequirements(c.workspace, c.runId, nextBrief, approve), /no-requirements-change/);
});

test('audience changes cannot be pushed through a requirements-only amendment', async t => {
  const c = await setup(t);
  await prepareResearch(c.workspace, c.runId, c.brief, c.plan);
  await aggregateResearch(c.workspace, c.runId, c.tracks);
  await lock(c);
  c.brief.fields.audience.value = 'Different audience';
  const preview = await previewAmendment(c.workspace, c.runId, c.brief);
  assert.equal(preview.status, 'research-replan-required');
  await assert.rejects(amendRequirements(c.workspace, c.runId, c.brief, decision('requirements-amendment', { ...preview, approve_requirements: true })), /research-replan-required/);
});

test('research-derived final messages can fill an initially absent summary without changing the approved planning basis',async t=>{
  const c=await setup(t);delete c.brief.fields.key_messages;
  await prepareResearch(c.workspace,c.runId,c.brief,c.plan);await aggregateResearch(c.workspace,c.runId,c.tracks);
  const plan=await fs.readFile(path.join(c.root,'research-plan.json')),draft=await fs.readFile(path.join(c.root,'brief-draft.json'));
  const finalBrief=structuredClone(c.brief);finalBrief.fields.key_messages={value:['本次研究归纳'],origin:'model_suggestion',evidence_ref:'从本次结论提炼，等待用户确认',claim_ids:['claim-one']};
  await buildReview(c.workspace,c.runId,finalBrief);
  assert.deepEqual(await fs.readFile(path.join(c.root,'research-plan.json')),plan);assert.deepEqual(await fs.readFile(path.join(c.root,'brief-draft.json')),draft);
  await assert.rejects(fs.stat(path.join(c.root,'requirements-lock.json')),{code:'ENOENT'});
  const reviewed=await reviewInput(c.workspace,c.runId,finalBrief);
  await lockResearch(c.workspace,c.runId,finalBrief,decision('research-and-requirements',{...reviewed,approve_research:true,approve_requirements:true,accepted_gap_ids:[]}));
  assert((await validateResearchLocks(c.workspace,c.runId)).valid);
  const changed=structuredClone(finalBrief);changed.fields.key_messages.value=['变更后的归纳'];
  await assert.rejects(lockResearch(c.workspace,c.runId,changed,decision('research-and-requirements',{...reviewed,approve_research:true,approve_requirements:true,accepted_gap_ids:[]})),/stale-review-approval/);
});

test('post-research summary cannot invent supporting claims or replace initially specified planning messages',async t=>{
  const c=await setup(t),initial=structuredClone(c.brief);delete c.brief.fields.key_messages;
  await prepareResearch(c.workspace,c.runId,c.brief,c.plan);await aggregateResearch(c.workspace,c.runId,c.tracks);
  const finalBrief=structuredClone(c.brief);finalBrief.fields.key_messages={value:['归纳'],origin:'model_suggestion',evidence_ref:'来源',claim_ids:['missing']};
  await assert.rejects(reviewInput(c.workspace,c.runId,finalBrief),/research-summary-evidence-required/);
  finalBrief.fields.key_messages.claim_ids=['claim-one'];finalBrief.fields.audience.value='改变受众';await assert.rejects(reviewInput(c.workspace,c.runId,finalBrief),/research-basis-changed/);
  const other=await setup(t);await prepareResearch(other.workspace,other.runId,initial,other.plan);await aggregateResearch(other.workspace,other.runId,other.tracks);
  initial.fields.key_messages.value=['替换原始要求'];await assert.rejects(reviewInput(other.workspace,other.runId,initial),/research-basis-changed/);
});
