import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assert, hash, rejectCredentials, readJson, optionalJson, runDirectory, withWriter, writeJson, writeText } from '../../_shared/scripts/run-files.mjs';
import { validateBrief, validateResearchLocks, reviewInput, validDecision, PRESENTATION_FIELDS } from '../../ppt-research/scripts/research.mjs';

export function amendmentImpact(before, after) {
  assert(validateBrief(after, true).ready, 'final-brief-incomplete');
  const fields = [...new Set([...Object.keys(before.fields), ...Object.keys(after.fields)])];
  const changed = fields.filter(k => hash(before.fields[k] ?? null) !== hash(after.fields[k] ?? null));
  const presentationOnly = new Set(PRESENTATION_FIELDS);
  return { changed_fields: changed, preserve_research: changed.every(k => presentationOnly.has(k)),
    affected: changed.some(k => !presentationOnly.has(k)) ? ['research', 'requirements', 'downstream'] :
      changed.length ? ['requirements', 'narrative', 'page-spec', 'layout', 'final-images', 'editable-ppt', 'delivery'] : [] };
}

export async function previewAmendment(workspace, runId, brief) {
  await validateResearchLocks(workspace, runId);
  const root = await runDirectory(workspace, runId);
  const previous = await readJson(root, 'requirements-lock.json');
  const impact = amendmentImpact(previous.brief, brief);
  return { ...impact, before_lock_hash: hash(previous), requirements_hash: hash(brief),
    research_hash: previous.approval.research_hash, status: impact.preserve_research ? 'ready-for-requirements-review' : 'research-replan-required' };
}

export async function amendRequirements(workspace, runId, brief, decision) {
  rejectCredentials(decision);
  assert(validDecision(decision, 'requirements-amendment') && decision.approve_requirements === true, 'explicit-amendment-approval-required');
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    const preview = await previewAmendment(workspace, runId, brief);
    assert(preview.preserve_research, 'research-replan-required');
    assert(preview.changed_fields.length, 'no-requirements-change');
    assert(decision.before_lock_hash === preview.before_lock_hash &&
      decision.requirements_hash === preview.requirements_hash && decision.research_hash === preview.research_hash, 'stale-amendment-approval');
    await reviewInput(workspace, runId, brief);
    const previous = await readJson(root, 'requirements-lock.json');
    const historyPath = 'research/history/requirements/' + preview.before_lock_hash + '.json';
    const history = await optionalJson(root, historyPath);
    assert(!history || hash(history) === hash(previous), 'history-conflict');
    await writeJson(root, historyPath, previous);
    const next = { schema_version: 1, run_id: runId, brief, research_lock_hash: previous.research_lock_hash,
      previous_lock_hash: preview.before_lock_hash, approval: decision, invalidates: preview.affected };
    // The old research and downstream artifacts stay intact; consumers must validate dependency hashes.
    await writeText(root, 'requirements.md', '# Approved Presentation Requirements\n\n' +
      Object.entries(brief.fields).map(([name, field]) => '## ' + name + '\n\n' +
        (Array.isArray(field.value) ? field.value.join('; ') : String(field.value)) + '\n\nOrigin: ' + field.origin).join('\n\n') + '\n');
    await writeJson(root, 'requirements-lock.json', next);
    return { status: 'requirements_locked', requirements_lock_hash: hash(next), preserved_research_lock_hash: previous.research_lock_hash, invalidates: preview.affected };
  });
}

async function main([mode, workspace, runId, inputFile]) {
  assert(['preview', 'apply'].includes(mode) && workspace && runId && inputFile, 'usage: amend-requirements.mjs preview|apply WORKSPACE RUN_ID INPUT_JSON');
  const input = await readJson(path.dirname(path.resolve(inputFile)), path.basename(inputFile));
  return mode === 'preview' ? previewAmendment(workspace, runId, input.brief) : amendRequirements(workspace, runId, input.brief, input.decision);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(x => process.stdout.write(JSON.stringify(x, null, 2) + '\n')).catch(e => {
    process.stderr.write(JSON.stringify({ error: e.code ?? (e instanceof SyntaxError ? 'invalid-json' : e.message) }) + '\n'); process.exitCode = 1;
  });
}
