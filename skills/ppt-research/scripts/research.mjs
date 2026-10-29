import { assertNoCanvasRejections } from '../../_shared/scripts/workbench-feedback.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assert, record, hash, rejectCredentials, runDirectory, readJson, readText, optionalJson, writeJson, writeText, withWriter } from '../../_shared/scripts/run-files.mjs';
import { validateIntake } from '../../ppt/scripts/intake.mjs';
import { renderWorkbench } from '../../_shared/scripts/render-workbench.mjs';
import { assessmentFile, validateAssessment, checkAssessmentArtifacts, readAssessment, verificationGap } from './evidence-assessment.mjs';

const ORIGINS = ['user_explicit', 'workspace_fact', 'external_evidence', 'model_suggestion'];
const BRIEF_FIELDS = ['purpose', 'audience', 'use_context', 'time_range', 'source_policy', 'confidentiality'];
const RISKS = ['broad_scope', 'conflicting_directions', 'long_running', 'paid', 'authenticated', 'private', 'sensitive', 'strict_sources'];
const BUDGETS = ['queries', 'sources', 'seconds', 'retries', 'concurrency'];
const FINAL_FIELDS = ['key_messages', 'scope', 'page_budget', 'duration_minutes'];
export const PRESENTATION_FIELDS = ['page_budget', 'duration_minutes', 'tone', 'wording'];
export const INTAKE_FIELDS = Object.freeze({
  purpose: { label: '用途', kind: 'text', required: true },
  audience: { label: '受众', kind: 'text', required: true },
  page_budget: { label: '页数', kind: 'number', required: true },
  duration_minutes: { label: '时长（分钟）', kind: 'number', required: true },
  language: { label: '语言', kind: 'text', required: true },
  exclusions: { label: '不包含的内容', kind: 'text', required: false },
  use_context: { label: '使用场合', kind: 'text', required: true },
  time_range: { label: '时间范围', kind: 'text', required: true },
  source_policy: { label: '来源要求', kind: 'text', required: true },
  confidentiality: { label: '保密等级', kind: 'select', required: true, options: ['public', 'private', 'sensitive'] },
});
const RESEARCH_FILES = ['research-plan.json', 'research/sources.jsonl', 'research/claims.jsonl', 'research/conflicts.jsonl', 'research-gaps.json', 'research-coverage.json'];
const text = x => typeof x === 'string' && x.trim().length > 0;
const id = x => typeof x === 'string' && /^[a-z0-9][a-z0-9-]{0,79}$/.test(x);
const jsonl = values => values.map(x => JSON.stringify(x)).join('\n') + (values.length ? '\n' : '');
const parseLines = value => value.trim() ? value.trim().split('\n').map(x => JSON.parse(x)) : [];
const fieldValue = (brief, name) => brief.fields[name]?.value;
const planningBasis = brief => Object.fromEntries([...BRIEF_FIELDS, 'key_messages'].filter(k => brief.fields[k]).map(k => [k, brief.fields[k]]));

export function validateBrief(brief, final = false) {
  rejectCredentials(brief);
  assert(record(brief) && record(brief.fields), 'invalid-brief');
  const missing = [];
  for (const [name, field] of Object.entries(brief.fields)) {
    assert(record(field) && ORIGINS.includes(field.origin) && field.value !== undefined && field.value !== null, 'invalid-field-provenance');
    assert(field.origin === 'user_explicit' || text(field.evidence_ref), 'field-evidence-required');
    assert(typeof field.value === 'string' || typeof field.value === 'number' || Array.isArray(field.value), 'invalid-field-value');
    if (typeof field.value === 'string') assert(field.value.trim(), 'empty-brief-field');
    if (Array.isArray(field.value)) assert(field.value.length && field.value.every(text), 'invalid-list-field');
    if (['page_budget', 'duration_minutes'].includes(name)) assert(Number.isFinite(field.value) && field.value > 0, 'invalid-presentation-budget');
  }
  for (const name of [...BRIEF_FIELDS, ...(final ? FINAL_FIELDS : [])]) {
    if (!brief.fields[name] || (!final && brief.fields[name].origin === 'model_suggestion')) missing.push(name);
  }
  if (brief.fields.confidentiality) assert(['public', 'private', 'sensitive'].includes(fieldValue(brief, 'confidentiality')), 'invalid-confidentiality');
  return { missing, ready: missing.length === 0 };
}

export function briefBasis(brief) {
  return { schema_version: 1, fields: brief?.fields ?? {} };
}

export function openBriefFields(brief) {
  const current = brief?.fields ?? {};
  return Object.entries(INTAKE_FIELDS).flatMap(([name, spec]) => {
    const field = current[name];
    if (field && field.origin !== 'model_suggestion') return [];
    const open = { name, label: spec.label, kind: spec.kind, required: spec.required, status: field ? 'model_suggestion' : 'missing' };
    if (spec.options) open.options = spec.options;
    if (field && (typeof field.value === 'string' || typeof field.value === 'number')) open.value = field.value;
    return [open];
  });
}

export function briefIntake(brief) {
  return { stage: 'brief', review_hash: hash(briefBasis(brief)), fields: openBriefFields(brief) };
}

export function normalizeBriefResponse(response, brief) {
  rejectCredentials(response);
  assert(record(response) && response.schema_version === 1 && response.stage === 'brief' && response.decision === 'provide-fields' && response.approvals_written === false, 'invalid-brief-response');
  assert(typeof response.review_hash === 'string' && response.review_hash === hash(briefBasis(brief)), 'stale-brief-response');
  const open = new Map(openBriefFields(brief).map(field => [field.name, field]));
  assert(record(response.fields) && Object.keys(response.fields).length && Object.keys(response.fields).every(name => open.has(name)), 'brief-response-field-not-open');
  const fields = {};
  for (const [name, raw] of Object.entries(response.fields)) {
    assert(record(raw) && Object.keys(raw).every(key => key === 'value'), 'invalid-brief-response');
    const spec = INTAKE_FIELDS[name];
    let value = raw.value;
    if (spec.kind === 'number') assert(Number.isInteger(value) && value > 0 && value <= 1000, 'invalid-presentation-budget');
    else if (spec.kind === 'select') assert(spec.options.includes(value), 'invalid-confidentiality');
    else { assert(typeof value === 'string' && value.trim() && value.length <= 500, 'empty-brief-field'); value = value.trim(); }
    fields[name] = { value, origin: 'user_explicit' };
  }
  assert([...open.values()].every(field => !field.required || fields[field.name]), 'brief-response-incomplete');
  return { schema_version: 1, stage: 'brief', review_hash: response.review_hash, decision: 'provide-fields', approvals_written: false, fields };
}

export function validatePlan(plan, brief) {
  rejectCredentials(plan);
  assert(record(plan) && Array.isArray(plan.questions) && plan.questions.length > 0 && plan.questions.length <= 100, 'invalid-plan-questions');
  assert(plan.questions.every(q => record(q) && id(q.id) && text(q.question) && typeof q.critical === 'boolean'), 'invalid-research-question');
  assert(new Set(plan.questions.map(q => q.id)).size === plan.questions.length, 'duplicate-question');
  assert(Array.isArray(plan.tracks) && plan.tracks.length && plan.tracks.length <= 100, 'invalid-tracks');
  const assigned = [];
  for (const track of plan.tracks) {
    assert(record(track) && id(track.id) && Array.isArray(track.question_ids) && track.question_ids.length, 'invalid-track');
    assigned.push(...track.question_ids);
  }
  assert(new Set(plan.tracks.map(t => t.id)).size === plan.tracks.length, 'duplicate-track');
  assert(assigned.length === plan.questions.length && new Set(assigned).size === assigned.length && assigned.every(q => plan.questions.some(p => p.id === q)), 'question-ownership-mismatch');
  assert(record(plan.budgets) && BUDGETS.every(k => Number.isInteger(plan.budgets[k]) && plan.budgets[k] >= (k === 'retries' ? 0 : 1)), 'invalid-research-budget');
  validateTimeLimit(plan.time_limit);
  assert(record(plan.risks) && RISKS.every(k => typeof plan.risks[k] === 'boolean'), 'explicit-risk-assessment-required');
  assert(record(plan.source_policy) && Array.isArray(plan.source_policy.allowed_tiers) && plan.source_policy.allowed_tiers.length &&
    plan.source_policy.allowed_tiers.every(t => ['user', 'primary', 'quality', 'community'].includes(t)), 'invalid-source-policy');
  assert(Number.isInteger(plan.source_policy.max_age_days) && plan.source_policy.max_age_days >= 0, 'freshness-policy-required');
  assert(plan.source_policy.critical_verification === undefined || ['risk_based', 'independent_required'].includes(plan.source_policy.critical_verification), 'invalid-critical-verification-policy');
  assert(text(plan.fact_cutoff) && Number.isFinite(Date.parse(plan.fact_cutoff)), 'fact-cutoff-required');
  const reasons = RISKS.filter(k => plan.risks[k]);
  if (fieldValue(brief, 'confidentiality') !== 'public') reasons.push('non-public-brief');
  if (plan.questions.length > 12) reasons.push('broad-question-count');
  return [...new Set(reasons)];
}

function validateTimeLimit(limit) {
  if(limit===undefined)return;
  assert(record(limit)&&Object.keys(limit).every(k=>['seconds','origin','user_message_ref'].includes(k))&&Number.isInteger(limit.seconds)&&limit.seconds>0&&limit.origin==='user_explicit'&&text(limit.user_message_ref),'explicit-user-time-limit-required');
}

export async function prepareResearch(workspace, runId, brief, plan) {
  const intake = await validateIntake(workspace, runId);
  assert(!intake.blockers.length, 'intake-blocked');
  const root = await runDirectory(workspace, runId);
  const missing = validateBrief(brief);
  if (!missing.ready) return { status: 'clarification-required', missing_fields: missing.missing, next_question: missing.missing[0], form: 'brief-form', approvals_written: 0 };
  const reasons = validatePlan(plan, brief);
  const prepared = { ...plan, schema_version: 1, brief_basis_hash: hash(planningBasis(brief)) };
  return withWriter(root, async () => {
    assert(!(await optionalJson(root, 'research-lock.json')), 'research-already-locked');
    const briefConfirmation=await optionalJson(root,'brief-confirmation.json');
    if(briefConfirmation)assert(hash(brief)===briefConfirmation.brief_hash&&hash(await readJson(root,'brief-draft.json'))===briefConfirmation.brief_hash,'brief-confirmation-stale');
    const canvasEdit=await optionalJson(root,'workbench/brief-edit-state.json');
    if(canvasEdit)assert(hash(brief)===canvasEdit.brief_hash&&hash(await readJson(root,'brief-draft.json'))===canvasEdit.brief_hash,'brief-changed-since-proposal');
    const old = await optionalJson(root, 'research-plan.json');
    assert(!old || hash(old) === hash(prepared), 'research-plan-already-exists-use-new-run');
    await writeJson(root, 'brief-draft.json', brief);
    await writeJson(root, 'research-plan.json', prepared);
    const state = { schema_version: 1, plan_hash: hash(prepared), status: reasons.length ? 'awaiting_plan_approval' : 'researching', approval_reasons: reasons };
    await writeJson(root, 'research-state.json', state);
    return state;
  });
}

export async function researchContext(root) {
  const brief = await readJson(root, 'brief-draft.json');
  const plan = await readJson(root, 'research-plan.json');
  assert(validateBrief(brief).ready, 'brief-incomplete');
  const reasons = validatePlan(plan, brief);
  assert(plan.brief_basis_hash === hash(planningBasis(brief)), 'stale-research-plan');
  const approval = await optionalJson(root, 'research-plan-approval.json');
  if (reasons.length) assert(approval?.approved_by === 'user' && approval.plan_hash === hash(plan) && validDecision(approval, 'research-plan'), 'plan-approval-required');
  return { brief, plan, reasons };
}

export function validDecision(decision, scope) {
  return record(decision) && decision.approved_by === 'user' && decision.scope === scope &&
    decision.decision === 'approve' && text(decision.user_message_ref) &&
    text(decision.approved_at) && Number.isFinite(Date.parse(decision.approved_at)) &&
    Date.parse(decision.approved_at) <= Date.now() + 60000;
}
export async function approvePlan(workspace, runId, decision) {
  rejectCredentials(decision);
  assert(validDecision(decision, 'research-plan'), 'explicit-plan-decision-required');
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    await assertNoCanvasRejections(root);
    const brief = await readJson(root, 'brief-draft.json');
    const plan = await readJson(root, 'research-plan.json');
    validatePlan(plan, brief);
    assert(decision.plan_hash === hash(plan), 'stale-plan-approval');
    await writeJson(root, 'research-plan-approval.json', decision);
    await writeJson(root, 'research-state.json', { schema_version: 1, status: 'researching', plan_hash: hash(plan) });
    return { status: 'researching' };
  });
}

function uniqueById(values, key, code) {
  assert(Array.isArray(values), code);
  const result = new Map();
  for (const value of values) {
    assert(record(value) && id(value[key]), code);
    if (result.has(value[key])) assert(hash(result.get(value[key])) === hash(value), 'conflicting-record-id');
    result.set(value[key], value);
  }
  return result;
}

export function evaluateEvidence(plan, tracks, { now = Date.now(), assessment = null } = {}) {
  rejectCredentials(tracks);
  const issues = [];
  const trackMap = uniqueById(tracks, 'track_id', 'invalid-track-result');
  assert(trackMap.size === plan.tracks.length && plan.tracks.every(t => trackMap.has(t.id)), 'missing-or-extra-track');
  const sources = uniqueById(tracks.flatMap(t => t.sources), 'source_id', 'invalid-source');
  const claims = uniqueById(tracks.flatMap(t => t.claims), 'claim_id', 'invalid-claim');
  const gaps = uniqueById(tracks.flatMap(t => t.gaps), 'gap_id', 'invalid-gap');
  validateAssessment(plan, tracks, assessment);
  const assessedClaims = new Map((assessment?.claims ?? []).map(c => [c.claim_id, c]));
  const assessedQuestions = new Map((assessment?.questions ?? []).map(q => [q.question_id, q]));
  const verification = [];
  let queries = 0, seconds = 0, retries = 0;
  for (const track of tracks) {
    const owner = plan.tracks.find(t => t.id === track.track_id);
    assert(record(track.usage) && ['queries', 'seconds', 'retries'].every(k => Number.isInteger(track.usage[k]) && track.usage[k] >= 0), 'invalid-research-usage');
    assert(Number.isInteger(track.usage.peak_concurrency) && track.usage.peak_concurrency >= 1 && track.usage.peak_concurrency <= plan.budgets.concurrency, 'concurrency-budget-exceeded');
    queries += track.usage.queries; seconds += track.usage.seconds; retries += track.usage.retries;
    assert(Array.isArray(track.outcomes) && track.outcomes.length === owner.question_ids.length &&
      new Set(track.outcomes.map(x => x.question_id)).size === owner.question_ids.length &&
      track.outcomes.every(x => owner.question_ids.includes(x.question_id)), 'invalid-track-coverage');
  }
  validateTimeLimit(plan.time_limit);
  const time={estimated_seconds:plan.budgets.seconds,used_seconds:seconds,hard_limit_seconds:plan.time_limit?.seconds??null,
    estimate_exceeded:seconds>plan.budgets.seconds,limit_exceeded:Boolean(plan.time_limit&&seconds>plan.time_limit.seconds)};
  const warnings=time.estimate_exceeded?['research-time-estimate-exceeded']:[];
  if (queries > plan.budgets.queries || retries > plan.budgets.retries || sources.size > plan.budgets.sources) issues.push('research-budget-exceeded');
  if(time.limit_exceeded)issues.push('research-time-limit-exceeded');
  const cutoff = Date.parse(plan.fact_cutoff);
  for (const source of sources.values()) {
    assert(plan.source_policy.allowed_tiers.includes(source.tier) && text(source.publisher) && text(source.independence_key), 'source-policy-violation');
    assert(['public', 'authenticated', 'private', 'paid', 'sensitive'].includes(source.access), 'invalid-source-access');
    if (source.access !== 'public') assert(plan.risks[source.access], 'unapproved-source-access');
    assert(Object.keys(source).every(k => ['source_id', 'tier', 'access', 'publisher', 'independence_key', 'location', 'evidence_ref', 'content_hash', 'retrieved_at', 'effective_at', 'published_at'].includes(k)), 'unexpected-source-field');
    assert(text(source.location) && text(source.evidence_ref) && source.evidence_ref.length <= 2000 && typeof source.content_hash === 'string' && /^[a-f0-9]{64}$/.test(source.content_hash), 'source-evidence-required');
    canonicalSourceKey(source.location);
    assert(text(source.retrieved_at) && Number.isFinite(Date.parse(source.retrieved_at)) && Date.parse(source.retrieved_at) <= now + 60000, 'invalid-source-retrieval');
    const date = Date.parse(source.effective_at ?? source.published_at);
    if (!Number.isFinite(date) || date > cutoff || cutoff - date > plan.source_policy.max_age_days * 86400000) issues.push('stale-source:' + source.source_id);
  }
  const conflicts = [];
  for (const claim of claims.values()) {
    assert(text(claim.statement) && ['critical', 'important', 'context'].includes(claim.criticality) && ['verified', 'partially_verified', 'conflicted', 'insufficient', 'stale'].includes(claim.status), 'invalid-claim');
    assert(Array.isArray(claim.supporting) && Array.isArray(claim.contradicting) &&
      [...claim.supporting, ...claim.contradicting].every(s => sources.has(s)), 'unknown-claim-source');
    assert(text(claim.evidence_ref) && Array.isArray(claim.limitations) && Array.isArray(claim.allowed_usage), 'claim-provenance-required');
    const support = claim.supporting.map(s => sources.get(s));
    const quality = support.filter(s => ['user', 'primary', 'quality'].includes(s.tier));
    if (claim.contradicting.length) {
      conflicts.push({ claim_id: claim.claim_id, supporting: claim.supporting, contradicting: claim.contradicting });
      if (claim.status !== 'conflicted') issues.push('hidden-conflict:' + claim.claim_id);
    }
    const independent = new Set(quality.map(s => s.independence_key)).size >= 2 &&
      new Set(quality.map(s => canonicalSourceKey(s.location))).size >= 2;
    const assessed = assessedClaims.get(claim.claim_id);
    const boundedPrimary = plan.source_policy.critical_verification !== 'independent_required' && assessed && assessed.risk === 'standard' && assessed.kind !== 'independent';
    if (claim.criticality === 'critical') {
      const valid = claim.status === 'verified' && support.some(s => s.tier === 'primary') &&
        !claim.contradicting.length && (independent || boundedPrimary);
      if (!valid) issues.push('critical-claim-unverified:' + claim.claim_id);
      verification.push({ claim_id: claim.claim_id, method: assessed?.kind ?? 'independent', risk: assessed?.risk ?? 'high',
        result: valid ? (independent ? 'corroborated' : 'requires-limitation-acceptance') : 'blocked' });
      if (valid && !independent) {
        const question = tracks.flatMap(t => t.outcomes).find(o => o.claim_ids.includes(claim.claim_id));
        assert(question, 'unmapped-critical-claim');
        const gap = verificationGap(assessed, claim, question.question_id);
        assert(!gaps.has(gap.gap_id), 'reserved-verification-gap-id');
        gaps.set(gap.gap_id, gap);
        // Downstream material/page consumers must retain the restricted use, not just the review checkbox.
        claims.set(claim.claim_id, { ...claim, limitations: [...new Set([...claim.limitations, ...assessed.limitations, gap.description])],
          allowed_usage: assessed.allowed_usage, verification: { kind: assessed.kind, risk: assessed.risk, attribution: assessed.attribution, assessment_hash: hash(assessment) } });
      }
    }
    if (claim.status === 'verified' && !quality.length) issues.push('unsupported-claim:' + claim.claim_id);
  }
  const outcomes = tracks.flatMap(t => t.outcomes);
  for (const outcome of outcomes) {
    assert(['verified', 'conflicted', 'insufficient'].includes(outcome.status) && Array.isArray(outcome.claim_ids) &&
      outcome.claim_ids.every(c => claims.has(c)), 'invalid-question-outcome');
    if (outcome.status === 'verified' && (!outcome.claim_ids.length || outcome.claim_ids.some(c => claims.get(c).status !== 'verified'))) issues.push('unsupported-question:' + outcome.question_id);
    if (plan.questions.find(q => q.id === outcome.question_id).critical) {
      const linked = outcome.claim_ids.map(c => claims.get(c)), core = linked.filter(c => c.criticality === 'critical');
      const unresolved = linked.filter(c => c.status !== 'verified');
      const scoped = assessedQuestions.get(outcome.question_id);
      const boundedConflict = outcome.status === 'conflicted' && unresolved.length > 0 && scoped &&
        unresolved.every(c => c.criticality !== 'critical' && scoped.claim_ids.includes(c.claim_id));
      if (!core.length || core.some(c => c.status !== 'verified') || (outcome.status !== 'verified' && !boundedConflict))
        issues.push('critical-question-incomplete:' + outcome.question_id);
    }
    if (outcome.status !== 'verified' && ![...gaps.values()].some(g => g.question_id === outcome.question_id)) issues.push('unrecorded-limitation:' + outcome.question_id);
  }
  for (const gap of gaps.values()) {
    assert(['critical', 'non-critical'].includes(gap.severity) && text(gap.description) && text(gap.safer_wording) &&
      plan.questions.some(q => q.id === gap.question_id), 'invalid-gap');
    assert(gap.category === undefined || ['sources','data','uncertainty','assets','scope','other'].includes(gap.category), 'invalid-gap-category');
    if (gap.severity === 'critical') issues.push('critical-gap:' + gap.gap_id);
  }
  return {
    sources: [...sources.values()], claims: [...claims.values()], conflicts, gaps: [...gaps.values()],
    coverage: { schema_version: 1, plan_hash: hash(plan), outcomes, issues: [...new Set(issues)], ready_for_review: issues.length === 0,
      verification, assessment_hash: assessment ? hash(assessment) : null, warnings, time,
      usage: { queries, seconds, retries, sources: sources.size }, accepted_gaps_required: [...gaps.keys()] }
  };
}

export function canonicalSourceKey(location) {
  assert(text(location), 'invalid-source-location');
  if (!/^https?:\/\//i.test(location)) return location.trim();
  const url = new URL(location);
  assert(!url.username && !url.password, 'source-url-credentials-forbidden');
  url.hash = '';
  for (const key of [...url.searchParams.keys()]) {
    if (/^utm_/i.test(key) || ['fbclid', 'gclid'].includes(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  return url.href;
}

export function trackRequestHash(plan, trackId) {
  const track = plan.tracks.find(t => t.id === trackId);
  assert(track, 'unknown-research-track');
  return hash({ track, questions: plan.questions.filter(q => track.question_ids.includes(q.id)),
    brief_basis_hash: plan.brief_basis_hash, fact_cutoff: plan.fact_cutoff,
    source_policy: plan.source_policy, risks: plan.risks, budgets: plan.budgets, ...(plan.time_limit?{time_limit:plan.time_limit}:{}) });
}

export async function saveTrack(workspace, runId, track, requestHash) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    const { plan } = await researchContext(root);
    assert(!(await optionalJson(root, 'research-lock.json')), 'research-already-locked');
    assert(record(track) && id(track.track_id), 'invalid-track-result');
    assert(requestHash === trackRequestHash(plan, track.track_id), 'stale-track-request');
    const owner = plan.tracks.find(t => t.id === track.track_id);
    const result = evaluateEvidence({ ...plan, tracks: [owner], questions: plan.questions.filter(q => owner.question_ids.includes(q.id)) }, [track]);
    const file = 'research/tracks/' + track.track_id + '.json';
    const existing = await optionalJson(root, file);
    assert(!existing || hash(existing) === hash(track), 'track-result-already-exists');
    const receipt = { schema_version: 1, track_id: track.track_id, request_hash: requestHash, result_hash: hash(track), issues: result.coverage.issues, warnings:result.coverage.warnings };
    await writeJson(root, file, track);
    await writeJson(root, 'research/receipts/' + track.track_id + '.json', receipt);
    return { ...receipt, reused: existing !== null };
  });
}

export async function trackProgress(workspace, runId) {
  const root = await runDirectory(workspace, runId);
  const { plan } = await researchContext(root);
  const tracks = [];
  for (const owner of plan.tracks) {
    const request_hash = trackRequestHash(plan, owner.id);
    const saved = await optionalJson(root, 'research/tracks/' + owner.id + '.json');
    const receipt = await optionalJson(root, 'research/receipts/' + owner.id + '.json');
    const reusable = saved && receipt?.request_hash === request_hash && receipt.result_hash === hash(saved);
    const coverage = reusable ? evaluateEvidence({ ...plan, tracks: [owner], questions: plan.questions.filter(q => owner.question_ids.includes(q.id)) }, [saved]).coverage : null;
    const issues=coverage?.issues??[];
    tracks.push({ track_id: owner.id, request_hash, state: reusable ? (issues.length ? 'needs-repair' : 'reusable') : saved ? 'unverified' : 'missing', issues, warnings:coverage?.warnings??[] });
  }
  if (tracks.every(t => ['reusable', 'needs-repair'].includes(t.state))) {
    const saved = await Promise.all(plan.tracks.map(t => readJson(root, 'research/tracks/' + t.id + '.json')));
    const assessment = await readAssessment(root, plan, saved);
    const evaluated = evaluateEvidence(plan, saved, { assessment });
    for (const track of tracks) {
      const data = saved.find(t => t.track_id === track.track_id);
      const ids = new Set([...data.sources.map(s=>s.source_id), ...data.claims.map(c=>c.claim_id), ...data.outcomes.map(o=>o.question_id), ...data.gaps.map(g=>g.gap_id)]);
      track.issues = evaluated.coverage.issues.filter(issue => !issue.includes(':') || ids.has(issue.split(':')[1]));
      track.warnings=evaluated.coverage.warnings;
      track.state = track.issues.length ? 'needs-repair' : 'reusable';
    }
  }
  return { plan_hash: hash(plan), tracks };
}

export async function aggregateResearch(workspace, runId, tracks) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    const { plan } = await researchContext(root);
    assert(!(await optionalJson(root, 'research-lock.json')), 'research-already-locked');
    if (tracks === undefined) {
      const progress = await trackProgress(workspace, runId);
      assert(progress.tracks.every(t => ['reusable', 'needs-repair'].includes(t.state)), 'track-receipts-incomplete');
      tracks = await Promise.all(plan.tracks.map(t => readJson(root, 'research/tracks/' + t.id + '.json')));
    }
    // Canonical order makes retrying the same set independent of worker finish order.
    assert(Array.isArray(tracks) && tracks.length === plan.tracks.length, 'invalid-track-results');
    tracks = plan.tracks.map(t => {
      const matches = tracks.filter(x => x.track_id === t.id);
      assert(matches.length === 1, 'missing-or-duplicate-track');
      return matches[0];
    });
    const assessment = await readAssessment(root, plan, tracks);
    const result = evaluateEvidence(plan, tracks, { assessment });
    for (const track of tracks) {
      const prior = await optionalJson(root, 'research/tracks/' + track.track_id + '.json');
      assert(!prior || hash(prior) === hash(track), 'track-result-already-exists');
    }
    for (const track of tracks) await writeJson(root, 'research/tracks/' + track.track_id + '.json', track);
    for (const key of ['sources', 'claims', 'conflicts']) await writeText(root, 'research/' + key + '.jsonl', jsonl(result[key]));
    await writeJson(root, 'research-gaps.json', result.gaps);
    for(const file of ['research-state.json','research-coverage.json']){
      const prior=await optionalJson(root,file);if(prior)await writeJson(root,'research/history/evaluations/'+hash(prior)+'-'+file,prior);
    }
    await writeJson(root, 'research-coverage.json', result.coverage);
    await writeJson(root, 'research-state.json', { schema_version: 1, status: result.coverage.ready_for_review ? 'final_review' : 'evidence_validation', issues: result.coverage.issues, warnings:result.coverage.warnings, time:result.coverage.time, plan_hash: hash(plan) });
    return result.coverage;
  });
}

async function corpus(root) {
  const { brief, plan } = await researchContext(root);
  const tracks = await Promise.all(plan.tracks.map(t => readJson(root, 'research/tracks/' + t.id + '.json')));
  const assessment = await readAssessment(root, plan, tracks);
  const result = evaluateEvidence(plan, tracks, { assessment });
  assert(result.coverage.ready_for_review, 'research-not-ready');
  for (const key of ['sources', 'claims', 'conflicts']) assert(hash(parseLines(await readText(root, 'research/' + key + '.jsonl'))) === hash(result[key]), 'corpus-track-mismatch');
  assert(hash(await readJson(root, 'research-gaps.json')) === hash(result.gaps) &&
    hash(await readJson(root, 'research-coverage.json')) === hash(result.coverage), 'coverage-mismatch');
  const hashes = {};
  for (const file of [...RESEARCH_FILES, ...(assessment ? [assessmentFile] : []), ...plan.tracks.map(t => 'research/tracks/' + t.id + '.json')]) hashes[file] = hash(await readText(root, file));
  return { brief, plan, result, hashes };
}

// Add a hash-bound verification assessment without replacing sources, claims or prior failures.
export async function assessEvidence(workspace, runId, input) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    assert(!(await optionalJson(root, 'research-lock.json')) && !(await optionalJson(root, 'requirements-lock.json')), 'research-already-locked');
    const { plan } = await researchContext(root);
    const tracks = await Promise.all(plan.tracks.map(t => readJson(root, 'research/tracks/' + t.id + '.json')));
    validateAssessment(plan, tracks, input);
    await checkAssessmentArtifacts(root, input);
    const result = evaluateEvidence(plan, tracks, { assessment: input });
    const previous = await optionalJson(root, assessmentFile);
    if (previous) await writeJson(root, 'research/history/assessments/' + hash(previous) + '.json', previous);
    for (const file of ['research-state.json','research-coverage.json','research-gaps.json','research-review-input.json']) {
      const prior = await optionalJson(root, file);
      if (prior) await writeJson(root, 'research/history/evaluations/' + hash(prior) + '-' + file, prior);
    }
    await writeJson(root, assessmentFile, input);
    return { assessment_hash: hash(input), ready_for_review: result.coverage.ready_for_review, issues: result.coverage.issues,
      next_step: 'aggregate-saved', approvals_written: 0 };
  });
}

// Live status recomputes evidence; an old coverage file cannot hide a failure or approve a changed corpus.
export async function researchReadiness(workspace, runId) {
  const root = await runDirectory(workspace, runId), { plan } = await researchContext(root);
  const tracks = await Promise.all(plan.tracks.map(t => optionalJson(root, 'research/tracks/' + t.id + '.json')));
  if (tracks.some(t => !t)) return { state: 'collecting', ready_for_review: false, issues: [],
    missing_tracks: plan.tracks.filter((t, i) => !tracks[i]).map(t => t.id) };
  const assessment = await readAssessment(root, plan, tracks);
  const result = evaluateEvidence(plan, tracks, { assessment });
  if (result.coverage.issues.length) return { state: 'blocked', ...result.coverage };
  const current = await optionalJson(root, 'research-coverage.json');
  if (!current || hash(current) !== hash(result.coverage)) return { state: 'aggregate-required', ready_for_review: false, issues: ['research-aggregation-required'],warnings:result.coverage.warnings,time:result.coverage.time };
  await corpus(root);
  return { state: 'awaiting-review', ...result.coverage };
}

export async function reviewInput(workspace, runId, finalBrief) {
  const root = await runDirectory(workspace, runId);
  const data = await corpus(root);
  assert(validateBrief(finalBrief, true).ready, 'final-brief-incomplete');
  const finalBasis=planningBasis(finalBrief),initialBasis=planningBasis(data.brief);
  if(!data.brief.fields.key_messages){
    const messages=finalBrief.fields.key_messages;
    assert(['model_suggestion','external_evidence'].includes(messages.origin)&&text(messages.evidence_ref)&&Array.isArray(messages.claim_ids)&&messages.claim_ids.length>0&&new Set(messages.claim_ids).size===messages.claim_ids.length&&messages.claim_ids.every(id=>data.result.claims.some(c=>c.claim_id===id&&c.status==='verified')),'research-summary-evidence-required');
    delete finalBasis.key_messages;
  }
  assert(hash(finalBasis) === hash(initialBasis), 'research-basis-changed');
  return { research_hash: hash(data.hashes), requirements_hash: hash(finalBrief), required_gap_ids: data.result.coverage.accepted_gaps_required };
}

export async function lockResearch(workspace, runId, finalBrief, decision) {
  rejectCredentials(decision);
  assert(validDecision(decision, 'research-and-requirements') && decision.approve_research === true && decision.approve_requirements === true, 'explicit-dual-approval-required');
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    await assertNoCanvasRejections(root);
    const reviewed = await reviewInput(workspace, runId, finalBrief);
    assert(decision.research_hash === reviewed.research_hash && decision.requirements_hash === reviewed.requirements_hash, 'stale-review-approval');
    assert(Array.isArray(decision.accepted_gap_ids) && reviewed.required_gap_ids.every(id => decision.accepted_gap_ids.includes(id)) &&
      decision.accepted_gap_ids.every(id => reviewed.required_gap_ids.includes(id)), 'gap-acceptance-required');
    const { hashes } = await corpus(root);
    const research = { schema_version: 1, run_id: runId, artifacts: hashes, approval: decision };
    const requirements = { schema_version: 1, run_id: runId, brief: finalBrief, research_lock_hash: hash(research), approval: decision };
    for (const [file, proposed] of [['research-lock.json', research], ['requirements-lock.json', requirements]]) {
      const existing = await optionalJson(root, file);
      assert(!existing || hash(existing) === hash(proposed), 'existing-lock-requires-amendment');
    }
    await writeJson(root, 'research-lock.json', research);
    await writeText(root, 'requirements.md', '# Approved Presentation Requirements\n\n' +
      Object.entries(finalBrief.fields).map(([name, field]) => '## ' + name + '\n\n' +
        (Array.isArray(field.value) ? field.value.join('; ') : String(field.value)) + '\n\nOrigin: ' + field.origin).join('\n\n') + '\n');
    await writeJson(root, 'requirements-lock.json', requirements);
    await writeJson(root, 'research-state.json', { schema_version: 1, status: 'requirements_locked', research_lock_hash: hash(research), requirements_lock_hash: hash(requirements) });
    return { status: 'requirements_locked' };
  });
}

export async function applyBriefResponse(workspace, runId, response) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    assert(!(await optionalJson(root, 'research-lock.json')), 'research-already-locked');
    assert(!(await optionalJson(root, 'research-plan.json')), 'brief-plan-already-prepared');
    const existing = await optionalJson(root, 'brief-draft.json');
    const normalized = normalizeBriefResponse(response, existing);
    const next = { schema_version: 1, fields: { ...(existing?.fields ?? {}), ...normalized.fields } };
    const check = validateBrief(next);
    await writeJson(root, 'brief-draft.json', next);
    await writeJson(root, 'brief-response.json', normalized);
    return { status: 'brief-fields-recorded', review_hash: hash(briefBasis(next)), research_missing: check.missing, approvals_written: 0 };
  });
}

export async function renderBriefForm(workspace, runId) {
  const root = await runDirectory(workspace, runId);
  assert(!(await optionalJson(root, 'research-lock.json')), 'research-already-locked');
  const existing = await optionalJson(root, 'brief-draft.json');
  const intake = briefIntake(existing);
  assert(intake.fields.length, 'brief-form-not-needed');
  const known = Object.entries(existing?.fields ?? {}).filter(([, field]) => field.origin !== 'model_suggestion').slice(0, 20);
  const title = known.find(([name]) => name === 'purpose')?.[1].value;
  const html = await renderWorkbench({
    schema_version: 1,
    title: typeof title === 'string' && title.trim() ? title.trim().slice(0, 160) : '制作方案',
    summary: '只填写这一步还没确定的制作信息。',
    demo: false,
    brief: known.map(([name, field]) => ({ label: INTAKE_FIELDS[name]?.label ?? name, value: String(field.value).slice(0, 500) })),
    sources: [], styles: [], chapters: [],
    previews: { layout: [], final: [], editable: [] },
    deliverables: [],
    intake,
  });
  await writeText(root, 'brief-form.html', html);
  return { output: 'brief-form.html', review_hash: intake.review_hash, fields: intake.fields.map(field => field.name), approvals_written: 0 };
}

export async function validateResearchLocks(workspace, runId) {
  await validateIntake(workspace, runId);
  const root = await runDirectory(workspace, runId);
  const research = await readJson(root, 'research-lock.json');
  const requirements = await readJson(root, 'requirements-lock.json');
  assert(research.run_id === runId && requirements.run_id === runId && research.schema_version === 1 && requirements.schema_version === 1, 'invalid-research-lock');
  const amended = validDecision(requirements.approval, 'requirements-amendment');
  assert(validDecision(research.approval, 'research-and-requirements') && research.approval.approve_research === true &&
    requirements.approval?.approve_requirements === true &&
    (amended || hash(research.approval) === hash(requirements.approval)), 'invalid-lock-approval');
  const reviewed = await reviewInput(workspace, runId, requirements.brief);
  const current = await corpus(root);
  assert(hash(research.artifacts) === hash(current.hashes) && research.approval.research_hash === reviewed.research_hash &&
    requirements.approval.requirements_hash === reviewed.requirements_hash &&
    requirements.approval.research_hash === reviewed.research_hash && requirements.research_lock_hash === hash(research), 'stale-research-lock');
  if (amended) {
    assert(typeof requirements.previous_lock_hash === 'string' && /^[a-f0-9]{64}$/.test(requirements.previous_lock_hash), 'invalid-amendment-history');
    const previous = await readJson(root, 'research/history/requirements/' + requirements.previous_lock_hash + '.json');
    assert(hash(previous) === requirements.previous_lock_hash && requirements.approval.before_lock_hash === requirements.previous_lock_hash, 'invalid-amendment-history');
    assert(previous.research_lock_hash === requirements.research_lock_hash, 'amendment-research-changed');
    const semanticFields = new Set([...Object.keys(previous.brief.fields), ...Object.keys(requirements.brief.fields)]);
    assert([...semanticFields].filter(k => !PRESENTATION_FIELDS.includes(k)).every(k =>
      hash(previous.brief.fields[k] ?? null) === hash(requirements.brief.fields[k] ?? null)), 'amendment-research-basis-changed');
  }
  assert(Array.isArray(research.approval.accepted_gap_ids) &&
    reviewed.required_gap_ids.every(id => research.approval.accepted_gap_ids.includes(id)), 'gap-acceptance-required');
  return { valid: true, next_step: 'flow-03-material-and-style', research_lock_hash: hash(research), requirements_lock_hash: hash(requirements) };
}

async function main([command, workspace, runId, inputFile]) {
  assert(workspace && runId, 'workspace-and-run-required');
  if (command === 'validate') return validateResearchLocks(workspace, runId);
  if (command === 'progress') return trackProgress(workspace, runId);
  if (command === 'readiness') return researchReadiness(workspace, runId);
  if (command === 'aggregate-saved') return aggregateResearch(workspace, runId);
  if (command === 'brief-form') return renderBriefForm(workspace, runId);
  assert(inputFile, 'input-file-required');
  const input = await readJson(path.dirname(path.resolve(inputFile)), path.basename(inputFile));
  if (command === 'apply-brief') return applyBriefResponse(workspace, runId, input);
  if (command === 'prepare') return prepareResearch(workspace, runId, input.brief, input.plan);
  if (command === 'aggregate') return aggregateResearch(workspace, runId, input.tracks);
  if (command === 'assess') return assessEvidence(workspace, runId, input);
  if (command === 'save-track') return saveTrack(workspace, runId, input.track, input.request_hash);
  if (command === 'review-input') return reviewInput(workspace, runId, input.brief);
  throw new Error('unknown-research-command');
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(x => process.stdout.write(JSON.stringify(x, null, 2) + '\n')).catch(e => {
    process.stderr.write(JSON.stringify({ error: e.code ?? (e instanceof SyntaxError ? 'invalid-json' : e.message) }) + '\n');
    process.exitCode = 1;
  });
}
