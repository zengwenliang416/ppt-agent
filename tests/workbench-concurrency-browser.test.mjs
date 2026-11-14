// Disposable Runs and independent browser contexts; no real approvals or Provider calls.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { initializeRun } from '../skills/ppt/scripts/intake.mjs';
import { startWorkbench } from '../skills/ppt/scripts/workbench.mjs';
import { readJson } from '../skills/_shared/scripts/run-files.mjs';

const version = 'a'.repeat(64), xKey = 'x/' + version, yKey = 'y/' + version;

test('independent browsers merge disjoint edits and require explicit reconciliation only for competing edits', async t => {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'ppt-concurrent-browser-'));
  let browser, server;
  t.after(async () => {
    if (browser) await browser.close();
    if (server) await server.close();
    await fs.rm(workspace, { recursive: true, force: true });
  });
  await initializeRun({ workspace, runId: 'sample', input: {
    intent: 'new-deck', text: 'Synthetic concurrent draft recovery', reason: 'Isolated regression; no user approval',
  } });
  const root = await fs.realpath(path.join(workspace, 'openspec/changes/sample'));
  server = await startWorkbench({ workspace, runId: 'sample' });
  const modules = process.env.PPT_AGENT_NODE_MODULES ?? path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules');
  const { chromium } = createRequire(path.join(modules, '.concurrent-browser.cjs'))('playwright');
  browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const contextA = await browser.newContext(), contextB = await browser.newContext();
  const a = await contextA.newPage(), b = await contextB.newPage(), errors = [];
  let downloads = 0, operationPosts = 0;
  for (const page of [a, b]) {
    page.on('pageerror', error => errors.push(error.message));
    page.on('download', () => downloads++);
    page.on('request', request => { if (request.method() === 'POST' && request.url().endsWith('/material-operation')) operationPosts++; });
  }
  await a.goto(server.url); await a.waitForFunction(() => window.pptWorkbenchMaterial);
  assert.equal(await a.evaluate(async version => {
    const material = window.pptWorkbenchMaterial;
    material.setDraft('x', version, { note: 'X original' });
    material.setDraft('y', version, { note: 'Y original' });
    return material.flush();
  }, version), true);
  // B reads the same baseline, but its storage is independent of A's.
  await b.goto(server.url); await b.waitForFunction(() => window.pptWorkbenchMaterial);
  assert.equal(await b.evaluate(async version => {
    const material = window.pptWorkbenchMaterial;
    material.setDraft('y', version, { note: 'Y updated by B' });
    return material.flush();
  }, version), true);
  const conflict = await a.evaluate(async version => {
    const material = window.pptWorkbenchMaterial;
    material.setDraft('x', version, { note: 'X updated by A' });
    return { saved: await material.flush(), disconnected: material.disconnected };
  }, version);
  assert.equal(conflict.saved, false);
  assert.equal((await readJson(root, 'workbench/material-state.json')).drafts[yKey].note, 'Y updated by B');

  // Previously this refresh silently replaced B's newer Y using A's state timestamp.
  await a.reload(); await a.waitForFunction(() => window.pptWorkbenchMaterial);
  const recovered = await a.evaluate(version => ({
    x: window.pptWorkbenchMaterial.getDraft('x', version),
    y: window.pptWorkbenchMaterial.getDraft('y', version),
    state: JSON.parse(document.getElementById('workbench-session-state').textContent),
  }), version);
  assert.equal(recovered.x.note, 'X updated by A');
  assert.equal(recovered.y.note, 'Y updated by B');
  assert.deepEqual(recovered.state.draft_conflicts ?? [], [], 'disjoint draft changes must not require extra user choices');
  assert.equal(await a.locator('#material-records').isVisible(), false);
  assert.equal(await a.evaluate(() => window.pptWorkbenchMaterial.flush()), true);
  let persisted = await readJson(root, 'workbench/material-state.json');
  assert.equal(persisted.drafts[xKey].note, 'X updated by A');
  assert.equal(persisted.drafts[yKey].note, 'Y updated by B');

  // Both browsers now change Y from the same baseline, so neither may win silently.
  await b.reload(); await b.waitForFunction(() => window.pptWorkbenchMaterial);
  assert.equal(await b.evaluate(async version => {
    const material = window.pptWorkbenchMaterial;
    material.setDraft('y', version, { note: 'Y competing version from B' });
    return material.flush();
  }, version), true);
  assert.equal(await a.evaluate(async version => {
    const material = window.pptWorkbenchMaterial;
    material.setDraft('y', version, { note: 'Y competing version from A' });
    return material.flush();
  }, version), false);
  await a.reload(); await a.waitForFunction(() => window.pptWorkbenchMaterial);
  const competing = await a.evaluate(version => ({
    y: window.pptWorkbenchMaterial.getDraft('y', version),
    state: JSON.parse(document.getElementById('workbench-session-state').textContent),
  }), version);
  assert.equal(competing.y.note, 'Y competing version from B');
  assert.equal(competing.state.draft_conflicts.length, 1);
  const yConflict = competing.state.draft_conflicts[0];
  assert.equal(yConflict.key, yKey);
  assert.equal(yConflict.local.note, 'Y competing version from A');
  assert.equal(yConflict.remote.note, 'Y competing version from B');
  const blocked = await a.evaluate(async () => {
    try {
      await window.pptWorkbenchMaterial.submit({ type: 'review-opinion', input: {
        stage: 'research', content_hash: 'a'.repeat(64), decision: 'comment', note: 'Synthetic blocked submission',
      } });
      return false;
    } catch { return true; }
  });
  assert.equal(blocked, true);
  assert.equal(operationPosts, 0, 'draft conflicts must stop dispatch before any explicit operation POST');
  assert.equal((await readJson(root, 'workbench/material-state.json')).drafts[yKey].note, 'Y competing version from B');

  // Resolve each version explicitly in the ordinary records UI, then resume work.
  if (!await a.locator('#material-records').isVisible()) await a.locator('#material-records-open').click();
  await a.locator('[data-draft-choice="local"][data-draft-key="' + yKey + '"]').click();
  await a.waitForFunction(() => !(JSON.parse(document.getElementById('workbench-session-state').textContent).draft_conflicts ?? []).length);
  assert.equal(await a.evaluate(() => window.pptWorkbenchMaterial.flush()), true);
  persisted = await readJson(root, 'workbench/material-state.json');
  assert.equal(persisted.drafts[xKey].note, 'X updated by A');
  assert.equal(persisted.drafts[yKey].note, 'Y competing version from A');
  await a.reload(); await a.waitForFunction(() => window.pptWorkbenchMaterial);
  assert.equal(await a.evaluate(async version => {
    const material = window.pptWorkbenchMaterial;
    material.setDraft('x', version, { note: 'X A continues after reconciliation' });
    return material.flush();
  }, version), true);
  persisted = await readJson(root, 'workbench/material-state.json');
  assert.equal(persisted.drafts[xKey].note, 'X A continues after reconciliation');
  assert.equal(persisted.drafts[yKey].note, 'Y competing version from A');
  assert.equal(operationPosts, 0); assert.equal(downloads, 0); assert.deepEqual(errors, []);
  await assert.rejects(fs.stat(path.join(root, 'research-lock.json')), { code: 'ENOENT' });
});
