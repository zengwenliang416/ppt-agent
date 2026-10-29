import { assertNoCanvasRejections } from '../../_shared/scripts/workbench-feedback.mjs';
import path from 'node:path';
import { assert, record, hash, rejectCredentials, readJson, optionalJson, readBytes, readText, writeJson, writeBytes, writeText, runDirectory, withWriter } from '../../_shared/scripts/run-files.mjs';
import { validDecision } from '../../ppt-research/scripts/research.mjs';
import { styleSnapshot, styleChecks, styleReviewHtml } from './style-preview.mjs';
import { bytesHash } from './images-provider.mjs';

function selectedStyle(data, decision) {
  rejectCredentials(decision);
  assert(validDecision(decision, 'style') && decision.approve_style === true, 'explicit-style-approval-required');
  assert(decision.snapshot_hash === data.snapshot_hash, 'stale-style-review');
  assert(!data.plan.fixture && data.snapshot.candidates.every(c => c.status === 'ready' && !c.fixture), 'all-real-style-candidates-required');
  assert(new Set(data.snapshot.candidates.map(c => c.image_hash)).size === data.snapshot.candidates.length, 'duplicate-style-candidate-images');
  const selected = data.snapshot.candidates.find(c => c.candidate_id === decision.candidate_id);
  assert(selected, 'unknown-style-candidate');
  assert(record(decision.checks) && hash(Object.keys(decision.checks).sort()) === hash([...styleChecks].sort()) &&
    styleChecks.every(k => record(decision.checks[k]) && decision.checks[k].result === 'pass' &&
      typeof decision.checks[k].evidence_ref === 'string' && decision.checks[k].evidence_ref.trim() &&
      decision.checks[k].evidence_ref.length <= 2000), 'style-observations-required');
  // Trait borrowing changes the selected style; require a new preview rather than
  // treating an unseen hybrid as if the user had inspected it.
  assert(!decision.borrowed_traits || (Array.isArray(decision.borrowed_traits) && decision.borrowed_traits.length === 0), 'mixed-style-preview-required');
  const guide = '# PPT 风格指南\n\n' + selected.direction.name + '\n\n' +
    '批准的低画质风格参考，不是最终页面；样图文字不作为内容依据。\n\n```json\n' +
    JSON.stringify(selected.direction, null, 2) + '\n```\n\n风格哈希：' + hash(selected.direction) + '\n';
  const lock = { schema_version: 1, run_id: data.plan.run_id, style_locked: true,
    upstream: data.plan.upstream, plan_hash: data.snapshot.plan_hash, snapshot_hash: data.snapshot_hash,
    candidate_id: selected.candidate_id, direction: selected.direction, borrowed_traits: [],
    selected_receipt_hash: selected.receipt_hash, master: 'imagegen/style/masters/' + selected.image_hash + '.png',
    master_hash: selected.image_hash, guide_hash: bytesHash(Buffer.from(guide)), decision,
    issue_count: 0, final_image_locked: false };
  return { lock, guide, selected };
}

export async function validateStyleLock(workspace, runId, options = {}) {
  const root = await runDirectory(workspace, runId);
  const actual = await readJson(root, 'style-lock.json');
  const data = await styleSnapshot(workspace, runId, options);
  const { lock, guide } = selectedStyle(data, actual.decision);
  assert(hash(actual) === hash(lock) && hash(await readJson(root, 'imagegen/style/approvals/' + hash(lock) + '.json')) === hash(lock), 'style-lock-or-history-changed');
  assert(bytesHash(await readBytes(root, lock.master)) === lock.master_hash &&
    await readText(root, 'style-guide.md') === guide, 'style-master-or-guide-changed');
  assert(hash(await readJson(root, 'imagegen/style/reviews/' + data.snapshot_hash + '/snapshot.json')) === data.snapshot_hash, 'style-review-snapshot-changed');
  if(actual.decision.review_surface !== 'canvas') assert(await readText(root, 'imagegen/style/reviews/' + data.snapshot_hash + '/index.html') === styleReviewHtml(data), 'style-review-html-changed');
  return { valid: true, style_lock_hash: hash(lock), lock,
    style: { mode: 'selected', hash: hash(lock), constraints: lock.direction.name,
      system: lock.direction.system, direction: lock.direction, master: lock.master, master_hash: lock.master_hash } };
}

export async function approveStyle(workspace, runId, decision, options = {}) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    await assertNoCanvasRejections(root);
    const data = await styleSnapshot(workspace, runId, options);
    const { lock, guide, selected } = selectedStyle(data, decision);
    if(decision.review_surface === 'canvas') {
      const file='imagegen/style/reviews/' + data.snapshot_hash + '/snapshot.json';
      const prior=await optionalJson(root,file);assert(!prior||hash(prior)===data.snapshot_hash,'style-review-snapshot-changed');
      if(!prior)await writeJson(root,file,data.snapshot);
    }
    assert(hash(await readJson(root, 'imagegen/style/reviews/' + data.snapshot_hash + '/snapshot.json')) === data.snapshot_hash, 'style-review-required');
    if(decision.review_surface !== 'canvas') assert(await readText(root, 'imagegen/style/reviews/' + data.snapshot_hash + '/index.html') === styleReviewHtml(data), 'style-review-html-changed');
    const previous = await optionalJson(root, 'style-lock.json');
    if (previous) {
      assert(hash(previous) === hash(lock), 'style-already-locked-revision-required');
      return validateStyleLock(workspace, runId, options);
    }
    for (const file of ['materials/material-freeze.json', 'narrative/narrative-plan.json', 'imagegen/layout/layout-workflow-state.json'])
      assert(!(await optionalJson(root, file)), 'style-change-requires-downstream-revision');
    const history = 'imagegen/style/approvals/' + hash(lock) + '.json';
    const saved = await optionalJson(root, history);
    assert(!saved || hash(saved) === hash(lock), 'style-history-changed');
    await writeBytes(root, lock.master, await readBytes(root, selected.image));
    await writeText(root, 'style-guide.md', guide);
    await writeJson(root, history, lock);
    await writeJson(root, 'style-lock.json', lock);
    return { status: 'style_locked', style_lock_hash: hash(lock), master: path.join(root, lock.master),
      guide: path.join(root, 'style-guide.md'), system: lock.direction.system };
  });
}
