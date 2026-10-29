import { assertNoCanvasRejections } from '../../_shared/scripts/workbench-feedback.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { assert, hash, readJson, runDirectory, withWriter, failureCode, rejectCredentials } from '../../_shared/scripts/run-files.mjs';
import { withLayoutReadPass } from '../../ppt-imagegen/scripts/layout-read-pass.mjs';
import { editableEnvelopeInWriter } from './prepare-ppt-agent-run.mjs';

const ownFile = fileURLToPath(import.meta.url);
const runtime = fileURLToPath(new URL('../cli/editppt/runtime', import.meta.url));

function operate(target, action, envelope, decision, options) {
  const code = 'import json,sys;sys.path.insert(0,sys.argv[1]);from ppt_agent_deck import operate;print(json.dumps(operate(sys.argv[2],sys.argv[3],json.load(sys.stdin)),ensure_ascii=False))';
  return new Promise((resolve, reject) => {
    const child = spawn(options.python ?? process.env.PPT_AGENT_PYTHON ?? 'python3',
      ['-B', '-c', code, runtime, target, action], { stdio: ['pipe', 'pipe', 'pipe'] });
    let output = '', error = '';
    child.stdout.on('data', b => { output = (output + b).slice(-200000); });
    child.stderr.on('data', b => { error = (error + b).slice(-3000); });
    child.on('error', () => reject(new Error('editable-python-runtime-required')));
    child.stdin.on('error', () => {});
    child.on('close', status => {
      if (status !== 0) {
        const reason = error.match(/(?:ValueError|SystemExit): ([a-z][a-z0-9-]+)/)?.[1];
        return reject(new Error(reason ?? 'editable-deck-operation-failed'));
      }
      try { resolve(JSON.parse(output)); } catch { reject(new Error('invalid-editable-deck-result')); }
    });
    child.stdin.end(JSON.stringify({ envelope, decision }));
  });
}

export async function editableDeck(workspace, runId, action, decision = null, options = {}) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    if(action==='approve')await assertNoCanvasRejections(root);
    return editableDeckInWriter(workspace, runId, action, decision, options);
  });
}

// Shared delivery orchestration already owns the Run writer.
export async function editableDeckInWriter(workspace, runId, action, decision = null, options = {}) {
  assert(['finalize', 'review', 'approve', 'validate'].includes(action), 'invalid-editable-deck-action');
  if (decision !== null) rejectCredentials(decision);
  const root = await runDirectory(workspace, runId);
  const envelope = await withLayoutReadPass(() => editableEnvelopeInWriter(workspace, runId, options));
  const result = await operate(path.join(root, 'editable-ppt'), action, envelope, decision, options);
  const current = await withLayoutReadPass(() => editableEnvelopeInWriter(workspace, runId, options));
  assert(hash(current) === hash(envelope), 'editable-upstream-changed-during-operation');
  return result;
}

if (process.argv[1] && path.resolve(process.argv[1]) === ownFile) {
  const [workspace, runId, action, font, decisionFile] = process.argv.slice(2);
  Promise.resolve().then(async () => {
    assert(workspace && runId && font, 'editable-workspace-run-font-required');
    const decision = decisionFile ? await readJson(path.dirname(path.resolve(decisionFile)), path.basename(decisionFile)) : null;
    return editableDeck(workspace, runId, action, decision,
      { font_file: path.resolve(font), node_modules: process.env.PPT_AGENT_NODE_MODULES });
  }).then(result => process.stdout.write(JSON.stringify(result) + '\n')).catch(error => {
    process.stderr.write(JSON.stringify({ error: failureCode(error) }) + '\n'); process.exitCode = 1;
  });
}
