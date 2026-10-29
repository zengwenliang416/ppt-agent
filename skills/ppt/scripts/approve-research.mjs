import path from 'node:path';
import { readJson, assert } from '../../_shared/scripts/run-files.mjs';
import { approvePlan, lockResearch } from '../../ppt-research/scripts/research.mjs';

// The lead creates this input only after the user approves the displayed hashes.
async function main([mode, workspace, runId, input]) {
  assert(['plan', 'final'].includes(mode) && workspace && runId && input, 'usage: approve-research.mjs plan|final WORKSPACE RUN_ID DECISION_JSON');
  const payload = await readJson(path.dirname(path.resolve(input)), path.basename(input));
  return mode === 'plan' ? approvePlan(workspace, runId, payload.decision) : lockResearch(workspace, runId, payload.brief, payload.decision);
}
main(process.argv.slice(2)).then(x => process.stdout.write(JSON.stringify(x) + '\n')).catch(e => {
  process.stderr.write(JSON.stringify({ error: e.code ?? (e instanceof SyntaxError ? 'invalid-json' : e.message) }) + '\n'); process.exitCode = 1;
});
