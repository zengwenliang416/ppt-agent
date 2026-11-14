import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { assert, hash, optionalJson, runDirectory, withWriter, writeJson, rejectCredentials } from '../../_shared/scripts/run-files.mjs';
import { validDecision } from '../../ppt-research/scripts/research.mjs';
import { currentStylePlan, inspectStyleCandidate, planStyles } from './style-preview.mjs';

async function validateRevisionAttempts(root, plan, decision, options) {
  const unresolved = [];
  for (const candidate of plan.candidates) {
    const candidateId = candidate.direction.candidate_id;
    const state = await optionalJson(root, 'imagegen/style/candidates/' + candidateId + '/state.json');
    if (!state || state.status === 'succeeded') continue;
    assert(state.status === 'requires-review' && state.error === 'provider-transport-uncertain' &&
      state.automatic_retry === false, 'unsettled-style-attempt-requires-review');
    const retry = await inspectStyleCandidate(root, plan, candidateId, options);
    if (retry.status === 'ready') {
      assert(retry.image === 'imagegen/style/retry/attempts/' + candidateId + '/image.png',
        'unsettled-style-attempt-requires-review');
      unresolved.push({ candidate_id: candidateId, original_state_hash: hash(state), retry_receipt_hash: retry.receipt_hash });
      continue;
    }
    const retryFolder = 'imagegen/style/retry/attempts/' + candidateId;
    const retryState = await optionalJson(root, retryFolder + '/state.json');
    assert(retry.status === 'requires-review' && retryState?.status === 'requires-review' &&
      retryState.error === 'provider-http-524' && retryState.automatic_retry === false &&
      decision.acknowledge_failed_retry_outcome_unknown === true, 'unsettled-style-attempt-requires-review');
    for (const name of ['original-image.bin', 'image.png', 'receipt.json']) {
      assert(!(await fs.lstat(path.join(root, retryFolder, name)).catch(error => {
        if (error.code === 'ENOENT') return null;
        throw error;
      })), 'failed-style-retry-retained-output-requires-review');
    }
    unresolved.push({ candidate_id: candidateId, original_state_hash: hash(state), retry_state_hash: hash(retryState),
      retry_error: retryState.error });
  }
  if (unresolved.length) {
    assert(decision.acknowledge_original_outcome_unknown === true &&
      hash(decision.unresolved_origins) === hash(unresolved), 'explicit-unresolved-style-origin-acknowledgement-required');
  } else {
    assert(decision.unresolved_origins === undefined || hash(decision.unresolved_origins) === hash([]),
      'unexpected-unresolved-style-origins');
  }
  return unresolved;
}

// Explicitly revise unapproved candidates only. Approved styles need downstream revision.
export async function reviseStyleDraft(workspace, runId, input, decision, options = {}) {
  rejectCredentials(input); rejectCredentials(decision);
  assert(validDecision(decision, 'style-draft-revision') && decision.input_hash === hash(input), 'explicit-style-revision-required');
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    for (const file of ['style-lock.json', 'materials/material-freeze.json', 'narrative/narrative-plan.json',
      'imagegen/layout/layout-workflow-state.json', 'imagegen/final/final-image-lock.json', 'editable-ppt/deck_manifest.json']) {
      assert(!(await optionalJson(root, file)), 'style-change-requires-downstream-revision');
    }
    const previous = await currentStylePlan(workspace, runId);
    assert(decision.previous_plan_hash === previous.plan_hash, 'stale-style-revision');
    assert(hash(input) !== hash(previous.plan.input), 'style-revision-unchanged');
    const unresolved = await validateRevisionAttempts(root, previous.plan, decision, options);
    // Validate with the existing planner before touching live files; use the same Run ID.
    const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'ppt-style-revision-'));
    const stagedRoot = path.join(temporary, 'openspec/changes', runId);
    const staging = path.join(root, 'imagegen/.style-revision-' + hash(input));
    let ownsStaging = false;
    try {
      await fs.cp(root, stagedRoot, { recursive: true, filter: async source => {
        const relative = path.relative(root, source);
        if (['imagegen', 'workbench', '.research-write-lock'].includes(relative.split(path.sep)[0])) return false;
        assert(!(await fs.lstat(source)).isSymbolicLink(), 'style-revision-symlink');
        return true;
      } });
      const next = await planStyles(temporary, runId, input, { fixture: previous.plan.fixture });
      if (unresolved.some(origin => origin.retry_state_hash)) {
        const nextPlan = JSON.parse(await fs.readFile(path.join(stagedRoot, 'imagegen/style/plan.json'), 'utf8'));
        const oldPayloads = new Set(previous.plan.candidates.map(candidate => hash(candidate.payload)));
        assert(nextPlan.candidates.every(candidate => !oldPayloads.has(hash(candidate.payload))),
          'style-revision-cannot-replay-previous-request');
      }
      // Recheck upstream content after staging; no approval is migrated to the new plan.
      assert((await currentStylePlan(workspace, runId)).plan_hash === previous.plan_hash, 'stale-style-revision');
      assert(hash(await validateRevisionAttempts(root, previous.plan, decision, options)) === hash(unresolved),
        'style-revision-attempts-changed');
      const history = 'imagegen/style-history/' + previous.plan_hash;
      await fs.mkdir(path.join(root, 'imagegen/style-history'), { recursive: true });
      for (const folder of ['imagegen', 'imagegen/style', 'imagegen/style-history']) {
        const stat = await fs.lstat(path.join(root, folder));
        assert(stat.isDirectory() && !stat.isSymbolicLink(), 'style-revision-symlink');
      }
      for (const target of [history, path.relative(root, staging)]) {
        assert(!(await fs.lstat(path.join(root, target)).catch(e => { if (e.code === 'ENOENT') return null; throw e; })), 'style-revision-target-exists');
      }
      await fs.mkdir(staging); ownsStaging = true;
      // Reserve our staging directory exclusively, then copy into absent child
      // paths. Node 24 rejects cp(sourceDirectory, existingDirectory) with
      // errorOnExist, even when that directory is the empty one we just created.
      const preparedStyle = path.join(stagedRoot, 'imagegen/style');
      for (const name of await fs.readdir(preparedStyle)) {
        await fs.cp(path.join(preparedStyle, name), path.join(staging, name), {
          recursive: true, errorOnExist: true, force: false,
          filter: async source => { assert(!(await fs.lstat(source)).isSymbolicLink(), 'style-revision-symlink'); return true; },
        });
      }
      await writeJson(staging, 'revision.json', { schema_version: 1, decision, previous_plan_hash: previous.plan_hash,
        plan_hash: next.plan_hash, archived_style: history, unresolved_origins: unresolved, provider_requests: 0 });
      await fs.rename(path.join(root, 'imagegen/style'), path.join(root, history));
      try { await fs.rename(staging, path.join(root, 'imagegen/style')); }
      catch (error) { await fs.rename(path.join(root, history), path.join(root, 'imagegen/style')); throw error; }
      return { status: 'style_draft_revised', plan_hash: next.plan_hash, archived_style: history, provider_requests: 0 };
    } finally {
      await fs.rm(temporary, { recursive: true, force: true });
      if (ownsStaging) await fs.rm(staging, { recursive: true, force: true });
    }
  });
}
