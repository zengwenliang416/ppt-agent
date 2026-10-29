import { hash } from '../../skills/_shared/scripts/run-files.mjs';

export function fixture() {
  const date = new Date().toISOString();
  const field = value => ({ value, origin: 'user_explicit' });
  const brief = { fields: { purpose: field('Explain the public sample'), audience: field('Engineers'),
    use_context: field('Team review'), time_range: field('Current'), source_policy: field('Public primary sources'),
    confidentiality: field('public'), key_messages: field(['Sample conclusion']), scope: field('One topic'),
    page_budget: field(5), duration_minutes: field(10) } };
  const plan = {
    questions: [{ id: 'question-one', question: 'What is supported?', critical: true }],
    tracks: [{ id: 'facts', question_ids: ['question-one'] }],
    budgets: { queries: 10, sources: 10, seconds: 600, retries: 2, concurrency: 1 },
    risks: Object.fromEntries(['broad_scope', 'conflicting_directions', 'long_running', 'paid', 'authenticated', 'private', 'sensitive', 'strict_sources'].map(k => [k, false])),
    source_policy: { allowed_tiers: ['primary', 'quality'], max_age_days: 90 }, fact_cutoff: date
  };
  const source = (source_id, tier) => ({ source_id, tier, access: 'public', publisher: source_id, independence_key: source_id,
    location: 'https://example.com/' + source_id, evidence_ref: 'Synthetic excerpt, not research evidence', content_hash: hash(source_id), retrieved_at: date, published_at: date });
  const tracks = [{
    track_id: 'facts', usage: { queries: 2, seconds: 30, retries: 0, peak_concurrency: 1 },
    sources: [source('primary-one', 'primary'), source('quality-two', 'quality')],
    claims: [{ claim_id: 'claim-one', statement: 'Synthetic supported claim', criticality: 'critical', status: 'verified',
      supporting: ['primary-one', 'quality-two'], contradicting: [], evidence_ref: 'Synthetic source locations', limitations: [], allowed_usage: ['body'] }],
    outcomes: [{ question_id: 'question-one', status: 'verified', claim_ids: ['claim-one'] }], gaps: []
  }];
  return { brief, plan, tracks };
}
