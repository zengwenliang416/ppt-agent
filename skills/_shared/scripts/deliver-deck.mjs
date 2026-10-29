#!/usr/bin/env node
import path from 'node:path';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { assert, readJson, runDirectory, failureCode } from './run-files.mjs';
import { deliver } from '../../ppt/scripts/delivery.mjs';

export async function deliveryCommand(argv) {
  const args = {};
  const allowed = ['run-dir', 'profile', 'font-file', 'request', 'action', 'decision'];
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i].slice(2), value = argv[i + 1];
    assert(argv[i].startsWith('--') && allowed.includes(key) && !(key in args) && value && !value.startsWith('--'), 'invalid-delivery-command');
    args[key] = value;
  }
  assert(args['run-dir'] && args['font-file'], 'delivery-run-dir-and-font-required');
  assert(!args.profile || args.profile === 'standard-professional', 'unsupported-delivery-profile');
  const action = args.action ?? 'build';
  assert(['build', 'review', 'approve', 'validate', 'recover'].includes(action), 'invalid-delivery-action');
  assert(action === 'build' ? args.request && !args.decision : !args.request && (action === 'approve' ? args.decision : !args.decision), 'delivery-command-input-mismatch');
  const selected = path.resolve(args['run-dir']), runId = path.basename(selected);
  const changes = path.dirname(selected), openspec = path.dirname(changes), workspace = path.dirname(openspec);
  assert(path.basename(changes) === 'changes' && path.basename(openspec) === 'openspec', 'canonical-run-directory-required');
  const root = await runDirectory(workspace, runId);
  assert(await fs.realpath(selected) === root, 'canonical-run-directory-required');
  const load = file => file ? readJson(path.dirname(path.resolve(file)), path.basename(file)) : null;
  return deliver(workspace, runId, action, await load(args.request), await load(args.decision), {
    font_file: path.resolve(args['font-file']), node_modules: process.env.PPT_AGENT_NODE_MODULES,
    python: process.env.PPT_AGENT_PYTHON,
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  deliveryCommand(process.argv.slice(2)).then(result => process.stdout.write(JSON.stringify(result, null, 2) + '\n'))
    .catch(error => { process.stderr.write(JSON.stringify({ error: failureCode(error) }) + '\n'); process.exitCode = 1; });
}
