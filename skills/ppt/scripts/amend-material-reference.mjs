import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assert, readJson, runDirectory, withWriter, failureCode } from '../../_shared/scripts/run-files.mjs';
import { validateMaterialFreeze } from '../../ppt-content/scripts/material-pack.mjs';
import { referenceAmendmentProposal, applyReferenceAmendmentInWriter } from '../../_shared/scripts/material-reference-grants.mjs';

export async function previewMaterialReferenceAmendment(workspace, runId, input) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    await validateMaterialFreeze(workspace, runId);
    return referenceAmendmentProposal(root, input);
  });
}

export async function applyMaterialReferenceAmendment(workspace, runId, proposal, decision) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    await validateMaterialFreeze(workspace, runId);
    return applyReferenceAmendmentInWriter(root, proposal, decision);
  });
}

async function main([mode, workspace, runId, inputFile]) {
  assert(['preview', 'apply'].includes(mode) && workspace && runId && inputFile, 'invalid-material-reference-amendment-command');
  const input = await readJson(path.dirname(path.resolve(inputFile)), path.basename(inputFile));
  return mode === 'preview' ? previewMaterialReferenceAmendment(workspace, runId, input) :
    applyMaterialReferenceAmendment(workspace, runId, input.proposal, input.decision);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(result => process.stdout.write(JSON.stringify(result, null, 2) + '\n')).catch(error => {
    process.stderr.write(JSON.stringify({ error: failureCode(error) }) + '\n'); process.exitCode = 1;
  });
}
