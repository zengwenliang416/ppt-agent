import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { assert, hash, optionalJson, runDirectory, withWriter, writeJson, rejectCredentials } from '../../_shared/scripts/run-files.mjs';
import { validDecision } from '../../ppt-research/scripts/research.mjs';
import { currentStylePlan, planStyles } from './style-preview.mjs';

// Explicitly revise unapproved candidates only. Approved styles need downstream revision.
export async function reviseStyleDraft(workspace, runId, input, decision) {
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
    for (const candidate of previous.plan.candidates) {
      const state = await optionalJson(root, 'imagegen/style/candidates/' + candidate.direction.candidate_id + '/state.json');
      assert(!state || state.status === 'succeeded', 'unsettled-style-attempt-requires-review');
    }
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
      // Recheck upstream content after staging; no approval is migrated to the new plan.
      assert((await currentStylePlan(workspace, runId)).plan_hash === previous.plan_hash, 'stale-style-revision');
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
      await fs.cp(path.join(stagedRoot, 'imagegen/style'), staging, { recursive: true, errorOnExist: true, force: false });
      await writeJson(staging, 'revision.json', { schema_version: 1, decision, previous_plan_hash: previous.plan_hash,
        plan_hash: next.plan_hash, archived_style: history, provider_requests: 0 });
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
