import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fixture } from './research.mjs';
import { initializeRun } from '../../skills/ppt/scripts/intake.mjs';
import { prepareResearch, aggregateResearch, reviewInput, lockResearch } from '../../skills/ppt-research/scripts/research.mjs';
const decision = (scope, extra) => ({ scope, approved_by: 'user', decision: 'approve', approved_at: new Date().toISOString(), user_message_ref: 'fixture:user-decision', ...extra });

export async function setup(t, explicitStyle = true, { pageBudget = 5 } = {}) {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'ppt-material-'));
  t.after(() => fs.rm(workspace, { recursive: true, force: true }));
  const { brief, plan, tracks } = fixture();
  brief.fields.page_budget.value = pageBudget;
  if (explicitStyle) brief.fields.style = { value: 'Minimal black and cream', origin: 'user_explicit' };
  brief.fields.must_use = { value: ['core-evidence'], origin: 'user_explicit' };
  await initializeRun({ workspace, runId: 'sample', input: { text: 'Prepare materials', intent: 'new-deck', reason: 'User requests a deck' } });
  await prepareResearch(workspace, 'sample', brief, plan);
  await aggregateResearch(workspace, 'sample', tracks);
  const reviewed = await reviewInput(workspace, 'sample', brief);
  await lockResearch(workspace, 'sample', brief, decision('research-and-requirements', { ...reviewed, approve_research: true, approve_requirements: true, accepted_gap_ids: [] }));
  await fs.writeFile(path.join(workspace, 'public.txt'), 'Public synthetic asset');
  await fs.writeFile(path.join(workspace, 'reserve.txt'), 'Reserve asset');
  const asset = (asset_id, file, priority) => ({ asset_id, path: file, source: 'user-designated fixture', owner: 'fixture', license: 'authorized',
    license_basis: 'Synthetic test permission', sensitivity: 'public', priority, reason: 'Fixture priority',
    permissions: { local_analysis: true, provider_reference: false, final_embed: true, external_publish: false } });
  const input = {
    assets: [asset('public', 'public.txt', 'must-use'), asset('reserve', 'reserve.txt', 'reserve')],
    modules: [{ module_id: 'core', message: 'Synthetic evidence', priority: 'must-use', reason: 'Required core evidence',
      audience_relevance: 'Useful to engineers', intended_use: 'body', claim_ids: ['claim-one'], conflicting_claim_ids: [],
      dataset_ids: ['metrics'], asset_ids: ['public'], covers: ['core-evidence'], conflicts: [], limitations: [],
      estimated_seconds: 60, estimated_pages: 1, density: 'low', visual_complexity: 'low', visual_forms: ['table'], quantitative: true }],
    datasets: [{ dataset_id: 'metrics', version: 1, definition: 'Synthetic metric', units: 'ratio', time_range: 'Current',
      fact_cutoff: plan.fact_cutoff, missing_policy: 'reject', claim_ids: ['claim-one'], source_ids: ['primary-one'],
      verification: { status: 'source-verified', evidence_ref: 'Synthetic checked values' }, columns: ['name', 'value'],
      original_rows: [{ name: 'sample', value: 0.5 }], transformations: [{ type: 'scale', column: 'value', factor: 100, output_units: 'percent', reason: 'Ratio to percent' }] }]
  };
  return { workspace, runId: 'sample', root: path.join(workspace, 'openspec/changes/sample'), input, brief, tracks };
}
