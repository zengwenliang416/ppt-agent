import path from 'node:path';
import { assert, readJson, failureCode } from '../../_shared/scripts/run-files.mjs';
import { approveNarrative, approvePageSpecs } from '../../ppt-content/scripts/narrative.mjs';

async function main([mode, workspace, runId, inputFile]) {
  assert(['narrative', 'pages'].includes(mode) && workspace && runId && inputFile, 'usage: approve-narrative.mjs narrative|pages WORKSPACE RUN_ID DECISION_JSON');
  const input = await readJson(path.dirname(path.resolve(inputFile)), path.basename(inputFile));
  return mode === 'narrative' ? approveNarrative(workspace, runId, input.decision) : approvePageSpecs(workspace, runId, input.decision);
}
main(process.argv.slice(2)).then(x=>process.stdout.write(JSON.stringify(x)+'\n')).catch(e=>{process.stderr.write(JSON.stringify({error:failureCode(e)})+'\n');process.exitCode=1});
