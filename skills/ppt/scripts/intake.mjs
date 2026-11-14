import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { failureCode } from '../../_shared/scripts/run-files.mjs';
import { DEFAULT_TYPOGRAPHY } from '../../_shared/scripts/presentation-typography.mjs';

export const PLUGIN_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
export const INTENTS = ['new-deck', 'style-exploration', 'review', 'revision', 'resume', 'delivery', 'material-preparation'];
const NEXT_STEPS = Object.freeze({
  'new-deck': 'flow-02-clarification',
  'style-exploration': 'flow-02-research-and-requirements-lock-check',
  review: 'target-review', revision: 'target-amendment',
  resume: 'target-checkpoint-validation', delivery: 'flow-08-input-validation',
  'material-preparation': 'flow-03-upstream-lock-check'
});
const RUN_ID = /^[a-z0-9][a-z0-9-]{0,79}$/;
const MATERIAL = /\.(pptx?|pdf|docx?|xlsx?|csv|md|txt|png|jpe?g|webp|svg)$/i;
const SKIP = new Set(['node_modules', 'openspec', 'skills', 'vendor', 'dist', 'coverage']);
const ARTIFACTS = ['request.json', 'context-inventory.json', 'route.json'];
const digest = value => crypto.createHash('sha256').update(value).digest('hex');
const serialize = value => JSON.stringify(value, null, 2) + '\n';

function requireValue(condition, code) {
  if (!condition) throw new Error(code);
}

// Reject credential-shaped input before persisting the user's original request.
function validateInput(input) {
  requireValue(input && typeof input === 'object' && !Array.isArray(input), 'invalid-request');
  requireValue(typeof input.text === 'string' && input.text.trim() && input.text.length <= 32000, 'invalid-request-text');
  requireValue(INTENTS.includes(input.intent), 'explicit-intent-required');
  requireValue(typeof input.reason === 'string' && input.reason.trim() && input.reason.length <= 2000, 'intent-reason-required');
  requireValue(Array.isArray(input.constraints ?? []) && (input.constraints ?? []).every(x => typeof x === 'string' && x.length <= 4000), 'invalid-constraints');
  requireValue(!/(?:sk-[A-Za-z0-9_-]{12,}|Bearer\s+\S+|(?:api[_-]?key|password|secret|token)\s*[:=]\s*\S+)/i.test(JSON.stringify(input)), 'credential-shaped-input');
  requireValue(input.target_run === undefined || (typeof input.target_run === 'string' && RUN_ID.test(input.target_run)), 'invalid-target-run');
  return { text: input.text.trim(), intent: input.intent, reason: input.reason.trim(), constraints: input.constraints ?? [], target_run: input.target_run ?? null };
}

async function safeDirectory(parent, segment, create = false) {
  const target = path.join(parent, segment);
  if (create) await fs.mkdir(target).catch(error => { if (error.code !== 'EEXIST') throw error; });
  const stat = await fs.lstat(target);
  requireValue(stat.isDirectory() && !stat.isSymbolicLink(), 'unsafe-directory');
  return target;
}

export async function discover(workspace, { maxEntries = 200, maxDepth = 2 } = {}) {
  const facts = [];
  let scanned = 0;
  let truncated = false;
  const queue = [{ dir: workspace, depth: 0 }];
  while (queue.length && !truncated) {
    const { dir, depth } = queue.shift();
    const handle = await fs.opendir(dir);
    for await (const entry of handle) {
      if (++scanned > maxEntries) { truncated = true; break; }
      if (entry.name.startsWith('.') || SKIP.has(entry.name) || entry.isSymbolicLink()) continue;
      const target = path.join(dir, entry.name);
      if (entry.isDirectory() && depth < maxDepth) {
        queue.push({ dir: target, depth: depth + 1 });
      } else if (entry.isFile() && MATERIAL.test(entry.name)) {
        const stat = await fs.lstat(target);
        if (!stat.isFile() || stat.isSymbolicLink()) continue;
        facts.push({ path: path.relative(workspace, target), size: stat.size, modified_at: stat.mtime.toISOString(), source: 'filesystem-metadata', content_read: false });
      }
    }
  }
  return { schema_version: 1, materials: facts.sort((a, b) => a.path.localeCompare(b.path)), scanned_entries: scanned, truncated, max_entries: maxEntries, max_depth: maxDepth };
}

async function runCandidates(workspace) {
  let dir;
  try {
    dir = await safeDirectory(await safeDirectory(workspace, 'openspec'), 'changes');
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  const candidates = [];
  const handle = await fs.opendir(dir);
  let count = 0;
  for await (const entry of handle) {
    requireValue(++count <= 500, 'run-inventory-limit');
    if (entry.isDirectory() && !entry.isSymbolicLink() && RUN_ID.test(entry.name)) {
      try {
        const file = path.join(dir, entry.name, 'request.json');
        const stat = await fs.lstat(file);
        if (stat.isFile() && !stat.isSymbolicLink()) candidates.push(entry.name);
      } catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
  }
  return candidates.sort();
}

export async function planIntake(workspacePath, rawInput) {
  const input = validateInput(rawInput);
  const workspace = await fs.realpath(workspacePath);
  requireValue((await fs.stat(workspace)).isDirectory(), 'invalid-workspace');
  const inventory = await discover(workspace);
  inventory.existing_runs = await runCandidates(workspace);
  const blockers = [];
  const continuation = ['review', 'revision', 'resume', 'delivery'].includes(input.intent);
  if (continuation && !input.target_run) blockers.push('target-run-required');
  if (input.target_run && !inventory.existing_runs.includes(input.target_run)) blockers.push('target-run-not-found');
  if (!continuation && input.target_run) blockers.push('target-run-not-allowed-for-new-work');
  let checkpoint = null;
  // Resolve supported checkpoints without treating unknown later locks as approval.
  if (continuation && input.target_run && !blockers.length) {
    if (input.intent === 'resume') {
      const { inspectCheckpoint } = await import('./checkpoint.mjs');
      try {
        checkpoint = await inspectCheckpoint(workspace, input.target_run);
        if (!checkpoint.valid) blockers.push(...checkpoint.blockers);
      } catch (error) { blockers.push(failureCode(error)); }
    } else blockers.push('target-lock-validation-required');
  }
  const next = NEXT_STEPS[input.intent];
  return {
    workspace, input, inventory,
    route: { schema_version: 1, intent: input.intent, target_run: input.target_run, next_step: next, checkpoint, reason: input.reason, reason_source: 'lead-classification', blockers, status: blockers.length ? 'blocked' : 'ready-for-next-step', approval_inferred: false }
  };
}

export async function initializeRun({ workspace, runId, input, dryRun = false }) {
  requireValue(typeof runId === 'string' && RUN_ID.test(runId), 'invalid-run-id');
  const plan = await planIntake(workspace, input);
  const documents = {
    'request.json': { schema_version: 1, run_id: runId, captured_at: new Date().toISOString(), original_request: plan.input.text, explicit_constraints: plan.input.constraints, constraints_source: 'user', presentation_defaults: { typography: DEFAULT_TYPOGRAPHY }, classification: { intent: plan.input.intent, reason: plan.input.reason, source: 'lead' } },
    'context-inventory.json': plan.inventory,
    'route.json': plan.route
  };
  if (dryRun) return { dry_run: true, documents, blockers: plan.route.blockers };
  const runs = await safeDirectory(await safeDirectory(plan.workspace, 'openspec', true), 'changes', true);
  const run = path.join(runs, runId);
  try { await fs.mkdir(run, { mode: 0o700 }); }
  catch (error) { if (error.code === 'EEXIST') throw new Error('run-already-exists'); throw error; }
  const hashes = {};
  // Write the commit marker last. A crash leaves a visibly incomplete Run.
  for (const [name, document] of Object.entries(documents)) {
    const bytes = serialize(document);
    await fs.writeFile(path.join(run, name), bytes, { flag: 'wx', mode: 0o600 });
    hashes[name] = digest(bytes);
  }
  await fs.writeFile(path.join(run, 'workflow-state.json'), serialize({
    schema_version: 1, run_id: runId, stage: 'intake',
    status: plan.route.status, next_step: plan.route.next_step,
    blockers: plan.route.blockers, artifacts: hashes, approvals: []
  }), { flag: 'wx', mode: 0o600 });
  return { run_dir: run, status: plan.route.status, next_step: plan.route.next_step, blockers: plan.route.blockers };
}

export async function validateIntake(workspacePath, runId) {
  requireValue(typeof runId === 'string' && RUN_ID.test(runId), 'invalid-run-id');
  const workspace = await fs.realpath(workspacePath);
  const run = await safeDirectory(await safeDirectory(await safeDirectory(workspace, 'openspec'), 'changes'), runId);
  async function read(name) {
    const file = path.join(run, name);
    const stat = await fs.lstat(file);
    requireValue(stat.isFile() && !stat.isSymbolicLink() && stat.size <= 1024 * 1024, 'unsafe-artifact');
    return fs.readFile(file, 'utf8');
  }
  const state = JSON.parse(await read('workflow-state.json'));
  requireValue(state.schema_version === 1 && state.run_id === runId && state.stage === 'intake', 'invalid-intake-state');
  const documents = {};
  for (const name of ARTIFACTS) {
    const bytes = await read(name);
    requireValue(state.artifacts?.[name] === digest(bytes), 'artifact-hash-mismatch');
    documents[name] = JSON.parse(bytes);
  }
  requireValue(documents['request.json'].run_id === runId, 'request-run-mismatch');
  const route = documents['route.json'];
  requireValue(route?.schema_version === 1 && INTENTS.includes(route.intent) && Array.isArray(route.blockers) && route.blockers.every(x => typeof x === 'string' && x.length > 0), 'invalid-route');
  requireValue(route.next_step === NEXT_STEPS[route.intent] && documents['request.json'].classification?.intent === route.intent, 'invalid-route');
  requireValue(route.target_run === null || (typeof route.target_run === 'string' && RUN_ID.test(route.target_run)), 'invalid-route');
  requireValue(route.status === (route.blockers.length ? 'blocked' : 'ready-for-next-step'), 'invalid-intake-status');
  requireValue(state.status === route.status && state.next_step === route.next_step && JSON.stringify(state.blockers) === JSON.stringify(route.blockers), 'route-state-mismatch');
  requireValue(Array.isArray(state.approvals) && state.approvals.length === 0 && route.approval_inferred === false, 'intake-cannot-approve');
  return { valid: true, run_dir: run, next_step: route.next_step, blockers: route.blockers, downstream_validated: false };
}

async function main(args) {
  const [command, ...rest] = args;
  requireValue(['init', 'plan', 'validate'].includes(command), 'usage: intake.mjs init|plan|validate --workspace PATH --run-id ID --input FILE');
  const options = {};
  for (let i = 0; i < rest.length; i += 2) {
    requireValue(['--workspace', '--run-id', '--input'].includes(rest[i]) && rest[i + 1] && !options[rest[i]], 'invalid-cli-option');
    options[rest[i]] = rest[i + 1];
  }
  requireValue(options['--workspace'], 'workspace-required');
  if (command === 'validate') return validateIntake(options['--workspace'], options['--run-id']);
  requireValue(options['--input'], 'input-file-required');
  const stat = await fs.stat(options['--input']);
  requireValue(stat.isFile() && stat.size <= 65536, 'invalid-input-file');
  return initializeRun({ workspace: options['--workspace'], runId: options['--run-id'], input: JSON.parse(await fs.readFile(options['--input'], 'utf8')), dryRun: command === 'plan' });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(value => process.stdout.write(serialize(value))).catch(error => {
    // Filesystem errors may contain private absolute paths; return only safe codes.
    process.stderr.write(serialize({ error: error.code ?? (error instanceof SyntaxError ? 'invalid-json' : error.message) }));
    process.exitCode = 1;
  });
}
