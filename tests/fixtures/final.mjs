import fs from 'node:fs/promises';
import path from 'node:path';
import { compositionFixture } from './composition.mjs';
import { composeLayoutPage } from '../../skills/ppt-imagegen/scripts/layout-compose.mjs';
import { inspectCalibration, recordCalibrationOperation, calibrationChecks } from '../../skills/ppt-imagegen/scripts/layout-calibration.mjs';
import { approveLayoutCalibration } from '../../skills/ppt/scripts/approve-layout-calibration.mjs';
import { prepareFullDeck } from '../../skills/ppt-imagegen/scripts/layout-full-plan.mjs';
import { inspectFullDeck, recordFullDeckOperation } from '../../skills/ppt-imagegen/scripts/layout-full-review.mjs';
import { approveLayout, deckChecks } from '../../skills/ppt/scripts/approve-layout.mjs';
import { prepareFinalRenderPlan } from '../../skills/ppt-imagegen/scripts/final-render-plan.mjs';

export const decision = (scope, fields = {}) => ({ scope, decision: 'approve', approved_by: 'user',
  approved_at: new Date().toISOString(), user_message_ref: 'synthetic:regression-not-user-approval', ...fields });
export const checks = names => Object.fromEntries(names.map(name => [name, { result: 'pass', evidence_ref: 'synthetic:observation-not-visual-acceptance' }]));
function review(s, p) {
  return { schema_version: 1, actor: 'user', timestamp: new Date().toISOString(),
    user_message_ref: 'synthetic:regression-only', reason: 'Synthetic observation',
    before_hash: s.snapshot_hash, type: 'review-page', target_id: p.page_id,
    value: { composition_hash: p.composition_hash, checks: checks(calibrationChecks) } };
}
export async function lockedFinalFixture(t, prepareDesigns = () => {}, onRequest = async () => {}) {
  const c = await compositionFixture(t, { interceptHttps: true, prepareDesigns, onRequest });
  for (const id of c.prepared.calibration.page_ids) {
    await composeLayoutPage(c.workspace, c.runId, { visual_input: await c.generate(id) }, c.options);
  }
  for (const id of c.prepared.calibration.page_ids) {
    const s = await inspectCalibration(c.workspace, c.runId, c.options);
    await recordCalibrationOperation(c.workspace, c.runId, review(s, s.pages.find(p => p.page_id === id)), c.options);
  }
  const s = await inspectCalibration(c.workspace, c.runId, c.options);
  await approveLayoutCalibration(c.workspace, c.runId, decision('layout-calibration',
    { approve_calibration: true, snapshot_hash: s.snapshot_hash }), c.options);
  const full = await prepareFullDeck(c.workspace, c.runId, c.options);
  for (const id of full.remaining_page_ids) {
    await composeLayoutPage(c.workspace, c.runId, { visual_input: await c.generate(id, 'initial', full.plan_hash) }, c.options);
  }
  let whole = await inspectFullDeck(c.workspace, c.runId, c.options);
  for (const page of whole.pages) {
    await recordFullDeckOperation(c.workspace, c.runId, review(whole, page), c.options);
    whole = await inspectFullDeck(c.workspace, c.runId, c.options);
  }
  await approveLayout(c.workspace, c.runId, decision('layout', { approve_layout: true, snapshot_hash: whole.snapshot_hash,
    selected_versions: Object.fromEntries(whole.pages.map(p => [p.page_id, p.composition_hash])), deck_checks: checks(deckChecks) }), c.options);
  await prepareFinalRenderPlan(c.workspace, c.runId, c.options);
  const plan = JSON.parse(await fs.readFile(path.join(c.root, 'imagegen/final/render-mode-plan.json'), 'utf8'));
  return { ...c, plan };
}
