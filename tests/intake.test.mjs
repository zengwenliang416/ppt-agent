import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import { initializeRun, validateIntake, planIntake, PLUGIN_ROOT } from '../skills/ppt/scripts/intake.mjs';

const input = { text: 'Create a product presentation', intent: 'new-deck', reason: 'User requests a new presentation', constraints: ['16:9'] };
async function workspace(t) {
  const p = await fs.mkdtemp(path.join(os.tmpdir(), 'ppt-intake-'));
  t.after(() => fs.rm(p, { recursive: true, force: true }));
  return p;
}

test('initialization stores provenance, hashes and no inferred approvals', async t => {
  const p = await workspace(t);
  await fs.writeFile(path.join(p, 'brief.md'), 'content not read');
  const r = await initializeRun({ workspace: p, runId: 'deck-one', input });
  assert.equal(r.next_step, 'flow-02-clarification');
  assert.equal((await validateIntake(p, 'deck-one')).valid, true);
  const inv = JSON.parse(await fs.readFile(path.join(r.run_dir, 'context-inventory.json')));
  assert.equal(inv.materials[0].content_read, false);
  await fs.appendFile(path.join(r.run_dir, 'request.json'), ' ');
  await assert.rejects(validateIntake(p, 'deck-one'), /artifact-hash-mismatch/);
});

test('same topic never silently resumes or replaces an existing Run', async t => {
  const p = await workspace(t);
  const r = await initializeRun({ workspace: p, runId: 'deck-one', input });
  const original = await fs.readFile(path.join(r.run_dir, 'request.json'));
  await assert.rejects(initializeRun({ workspace: p, runId: 'deck-one', input }), /run-already-exists/);
  assert.deepEqual(await fs.readFile(path.join(r.run_dir, 'request.json')), original);
  assert.deepEqual((await planIntake(p, { ...input, intent: 'resume' })).route.blockers, ['target-run-required']);
  const resume = (await planIntake(p, { ...input, intent: 'resume', target_run: 'deck-one' })).route;
  assert.deepEqual(resume.blockers, []);
  assert.equal(resume.checkpoint.stage, 'intake');
});

test('dry plan does not create a Run; style route does not bypass research', async t => {
  const p = await workspace(t);
  const r = await initializeRun({ workspace: p, runId: 'plan', input: { ...input, intent: 'style-exploration' }, dryRun: true });
  assert.equal(r.documents['route.json'].next_step, 'flow-02-research-and-requirements-lock-check');
  assert.deepEqual(await fs.readdir(p), []);
});

test('unsafe IDs, credentials and symlink storage fail before writes', async t => {
  const p = await workspace(t);
  const outside = await workspace(t);
  await assert.rejects(initializeRun({ workspace: p, runId: '../escape', input }), /invalid-run-id/);
  await assert.rejects(initializeRun({ workspace: p, runId: 'secret', input: { ...input, text: 'api_key=not-for-storage' } }), /credential-shaped-input/);
  await fs.symlink(outside, path.join(p, 'openspec'));
  await assert.rejects(initializeRun({ workspace: p, runId: 'safe', input }), /unsafe-directory/);
  assert.deepEqual(await fs.readdir(outside), []);
});

test('concurrent initialization has only one owner', async t => {
  const p = await workspace(t);
  const r = await Promise.allSettled([0, 1].map(() => initializeRun({ workspace: p, runId: 'race', input })));
  assert.equal(r.filter(x => x.status === 'fulfilled').length, 1);
  assert.equal((await validateIntake(p, 'race')).valid, true);
});

test('CLI resolves independently of caller cwd', async t => {
  const p = await workspace(t);
  const file = path.join(p, 'input.json');
  await fs.writeFile(file, JSON.stringify(input));
  const result = execFileSync(process.execPath, [path.join(PLUGIN_ROOT, 'skills/ppt/scripts/intake.mjs'), 'init', '--workspace', p, '--run-id', 'cli', '--input', file], { cwd: os.tmpdir(), encoding: 'utf8' });
  assert.equal(JSON.parse(result).status, 'ready-for-next-step');
});

test('target Run IDs must be strings, even when coercion would look valid', async t => {
  const p = await workspace(t);
  for (const target_run of [null, 123, ['deck-one']]) {
    await assert.rejects(planIntake(p, { ...input, intent: 'resume', target_run }), /invalid-target-run/);
  }
});

test('matching hashes cannot make an invalid route or status valid', async t => {
  const p = await workspace(t);
  const { run_dir } = await initializeRun({ workspace: p, runId: 'invalid-route', input });
  const routePath = path.join(run_dir, 'route.json');
  const statePath = path.join(run_dir, 'workflow-state.json');
  const originalRoute = JSON.parse(await fs.readFile(routePath));
  const originalState = JSON.parse(await fs.readFile(statePath));
  for (const change of [{ next_step: 'flow-08-input-validation' }, { status: 'completed' }]) {
    const route = { ...originalRoute, ...change };
    const bytes = JSON.stringify(route);
    const state = { ...originalState, ...change, artifacts: { ...originalState.artifacts, 'route.json': crypto.createHash('sha256').update(bytes).digest('hex') } };
    await fs.writeFile(routePath, bytes);
    await fs.writeFile(statePath, JSON.stringify(state));
    await assert.rejects(validateIntake(p, 'invalid-route'), /invalid-route|invalid-intake-status/);
  }
});
