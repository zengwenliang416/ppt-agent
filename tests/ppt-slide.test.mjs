import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const repository = fileURLToPath(new URL('../', import.meta.url));
const python = process.env.PPT_AGENT_PYTHON ?? 'python3';
const script = path.join(repository, 'skills/ppt-slide/scripts/prepare-ppt-agent-run.py');
const cli = path.join(repository, 'skills/ppt-slide/cli/editppt/cli.py');
function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: repository, ...options });
    let stdout = '', stderr = '';
    child.stdout.on('data', b => { stdout += b; });
    child.stderr.on('data', b => { stderr += b; });
    child.on('error', reject);
    child.on('close', code => resolve({ code, stdout, stderr }));
  });
}

test('public preparation refuses a forged approval flag without creating an editable run', async t => {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'ppt-slide-gate-'));
  t.after(() => fs.rm(workspace, { recursive: true, force: true }));
  const root = path.join(workspace, 'openspec/changes/sample');
  await fs.mkdir(path.join(root, 'imagegen/final'), { recursive: true });
  await fs.writeFile(path.join(root, 'imagegen/final/final-image-lock.json'),
    JSON.stringify({ run_id: 'sample', final_image_locked: true, pages: [] }));
  const result = await run(python, [script, workspace, 'sample', '--font-file', '/not-needed-before-gate']);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /final-image-lock-approval-required/);
  const editable = path.join(root, 'editable-ppt');
  await fs.mkdir(editable);
  const finalize = await run(python, [cli, 'run', 'finalize', editable, '--font-file', '/not-needed-before-gate']);
  assert.notEqual(finalize.code, 0);
  assert.match(finalize.stderr, /final-image-lock-approval-required/);
  await assert.rejects(fs.stat(path.join(editable, 'final')), { code: 'ENOENT' });
  await fs.rmdir(editable);
  await assert.rejects(fs.stat(path.join(root, 'editable-ppt')), { code: 'ENOENT' });
  await assert.rejects(fs.stat(path.join(root, '.research-write-lock')), { code: 'ENOENT' });
});

test('plugin CLI rejects generic input and removed backend/config/OCR routes', async () => {
  for (const args of [
    ['image', 'generate'], ['config'], ['setup'], ['run', 'backend', '/tmp'],
    ['run', 'hints', '/tmp'], ['prepare', 'image.png'],
  ]) {
    const result = await run(python, [cli, ...args]);
    assert.notEqual(result.code, 0, args.join(' '));
    assert.match(result.stderr, /invalid choice|required/);
  }
  const help = await run(python, [cli, '--help']);
  assert.equal(help.code, 0, help.stderr);
  assert(!help.stdout.includes('image,'));
});

test('internal adapter and real CLI exercise stable IDs, claims, resume and atomic staging', async () => {
  const result = await run(python, ['-B', path.join(repository, 'tests/ppt_slide_runtime_test.py')]);
  assert.equal(result.code, 0, result.stdout + result.stderr);
  assert.match(result.stderr, /OK/);
});

test('native line/bar charts, tables, picture bytes, formula and Chinese notes survive real OOXML and Office', {
  skip: process.env.PPT_AGENT_TEST_OFFICE_RENDER !== '1' ? 'Explicit real Office renderer test opt-in required' : false,
}, async () => {
  const result = await run(python, ['-B', path.join(repository, 'tests/ppt_slide_native_objects_test.py')]);
  assert.equal(result.code, 0, result.stdout + result.stderr);
  assert.match(result.stderr, /OK/);
});

test('real LibreOffice rendering, evidence-bound page review and guarded recording', {
  skip: process.env.PPT_AGENT_TEST_OFFICE_RENDER !== '1' ? 'Explicit real Office renderer test opt-in required' : false,
}, async () => {
  const result = await run(python, ['-B', path.join(repository, 'tests/ppt_slide_render_test.py')]);
  assert.equal(result.code, 0, result.stdout + result.stderr);
  assert.match(result.stderr, /OK/);
});

test('whole-deck rendering, current-envelope checks and immutable explicit lock', {
  skip: process.env.PPT_AGENT_TEST_OFFICE_RENDER !== '1' ? 'Explicit real Office renderer test opt-in required' : false,
}, async () => {
  const result = await run(python, ['-B', path.join(repository, 'tests/ppt_slide_deck_test.py')]);
  assert.equal(result.code, 0, result.stdout + result.stderr);
  assert.match(result.stderr, /OK/);
});

test('source display survives native reconstruction, evidence notes and Office rendering', async () => {
  const result = await run(python, ['-B', path.join(repository, 'tests/ppt_slide_source_display_test.py')]);
  assert.equal(result.code, 0, result.stdout + result.stderr);
  assert.match(result.stderr, /OK/);
});
