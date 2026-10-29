import crypto from 'node:crypto';
import { assert, record, hash, readBytes, optionalJson, rejectCredentials } from '../../_shared/scripts/run-files.mjs';

export const assessmentFile = 'research/evidence-assessment.json';
const text = x => typeof x === 'string' && x.trim().length > 0 && x.length <= 4000;
const strings = x => Array.isArray(x) && x.length > 0 && x.every(text);
const exactKeys = (x, keys) => record(x) && Object.keys(x).every(k => keys.includes(k));
const sha = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);

export function evidenceBasis(plan, tracks) {
  return { plan_hash: hash(plan), track_hashes: Object.fromEntries(tracks.map(t => [t.track_id, hash(t)])) };
}

// This is an attributed research assessment, never a user decision or a new source.
export function validateAssessment(plan, tracks, doc) {
  if (!doc) return;
  rejectCredentials(doc);
  assert(exactKeys(doc, ['schema_version','plan_hash','track_hashes','claims','questions']) && doc.schema_version === 1, 'invalid-evidence-assessment');
  assert(doc.plan_hash === hash(plan) && hash(doc.track_hashes) === hash(evidenceBasis(plan, tracks).track_hashes), 'stale-evidence-assessment');
  const claims = new Map(tracks.flatMap(t => t.claims).map(c => [c.claim_id, c]));
  const sources = new Map(tracks.flatMap(t => t.sources).map(s => [s.source_id, s]));
  const gaps = new Map(tracks.flatMap(t => t.gaps).map(g => [g.gap_id, g]));
  const outcomes = new Map(tracks.flatMap(t => t.outcomes).map(o => [o.question_id, o]));
  assert(Array.isArray(doc.claims) && new Set(doc.claims.map(c => c.claim_id)).size === doc.claims.length, 'invalid-claim-assessments');
  for (const item of doc.claims) {
    const claim = claims.get(item.claim_id);
    assert(claim && exactKeys(item, ['claim_id','kind','risk','rationale','attribution','source_ids','limitations','allowed_usage','method','artifacts']), 'invalid-claim-assessment');
    assert(['primary_record','derived_calculation','attributed_report','independent'].includes(item.kind) && ['standard','high'].includes(item.risk), 'invalid-verification-kind');
    assert(text(item.rationale) && strings(item.limitations) && strings(item.allowed_usage), 'verification-limits-required');
    assert(strings(item.source_ids) && new Set(item.source_ids).size === item.source_ids.length && item.source_ids.every(s => claim.supporting.includes(s) && sources.has(s)), 'invalid-verification-sources');
    if (item.kind !== 'independent') assert(text(item.attribution) && item.source_ids.some(s => sources.get(s).tier === 'primary'), 'primary-attribution-required');
    if (item.kind === 'derived_calculation') {
      assert(text(item.method) && Array.isArray(item.artifacts), 'calculation-evidence-required');
      assert(['data','method','result'].every(role => item.artifacts.some(a => a.role === role)), 'calculation-evidence-required');
      assert(new Set(item.artifacts.map(a => a.file)).size === item.artifacts.length, 'duplicate-calculation-artifact');
      for (const a of item.artifacts) assert(exactKeys(a, ['role','file','sha256']) && ['data','method','result'].includes(a.role) && text(a.file) && sha(a.sha256), 'invalid-calculation-artifact');
      assert(item.artifacts.some(a => a.role === 'data' && item.source_ids.some(s => sources.get(s).content_hash === a.sha256)), 'calculation-source-binding-required');
    } else assert(item.artifacts === undefined && item.method === undefined, 'unexpected-calculation-evidence');
  }
  assert(Array.isArray(doc.questions) && new Set(doc.questions.map(q => q.question_id)).size === doc.questions.length, 'invalid-question-assessments');
  for (const item of doc.questions) {
    const outcome = outcomes.get(item.question_id);
    assert(outcome && exactKeys(item, ['question_id','claim_ids','gap_ids','rationale']) && text(item.rationale) && strings(item.claim_ids) && strings(item.gap_ids), 'invalid-question-assessment');
    // A bounded limitation can concern only noncritical claims. Core uncertainties stay blocking.
    assert(item.claim_ids.every(c => outcome.claim_ids.includes(c) && claims.get(c).criticality !== 'critical'), 'critical-claim-cannot-be-waived');
    assert(item.gap_ids.every(g => gaps.get(g)?.question_id === item.question_id && gaps.get(g).severity === 'non-critical'), 'noncritical-question-gap-required');
  }
}

export async function checkAssessmentArtifacts(root, doc) {
  for (const item of doc?.claims ?? []) for (const a of item.artifacts ?? []) {
    const bytes = await readBytes(root, a.file);
    assert(crypto.createHash('sha256').update(bytes).digest('hex') === a.sha256, 'calculation-evidence-changed:' + item.claim_id);
  }
}

export async function readAssessment(root, plan, tracks) {
  const doc = await optionalJson(root, assessmentFile);
  validateAssessment(plan, tracks, doc);
  await checkAssessmentArtifacts(root, doc);
  return doc;
}

export function verificationGap(item, claim, questionId) {
  const kindLabel={primary_record:'一手原始记录',derived_calculation:'可复算结果',attributed_report:'明确归因的报告'}[item.kind];
  return { gap_id: 'verification-' + claim.claim_id, question_id: questionId, severity: 'non-critical',
    category: item.kind === 'derived_calculation' ? 'data' : item.kind === 'attributed_report' ? 'uncertainty' : 'sources',
    claim_ids: [claim.claim_id], description: '结论 ' + claim.claim_id + ' 使用单一证据来源；核验方式：' + kindLabel + '。' + item.rationale,
    safer_wording: item.attribution + '；使用范围：' + item.allowed_usage.join('；') + '；限制：' + item.limitations.join('；') };
}
