import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { inspectCheckpoint } from '../skills/ppt/scripts/checkpoint.mjs';
import { fixture } from './fixtures/research.mjs';
import { initializeRun } from '../skills/ppt/scripts/intake.mjs';
import { prepareResearch, aggregateResearch, reviewInput, lockResearch } from '../skills/ppt-research/scripts/research.mjs';
import { inventoryAssets, buildMaterialPack, previewMaterials, validateMaterialFreeze, normalizeDataset } from '../skills/ppt-content/scripts/material-pack.mjs';
import { previewAmendment, amendRequirements } from '../skills/ppt/scripts/amend-requirements.mjs';
const decision = (scope, extra) => ({ scope, approved_by: 'user', decision: 'approve', approved_at: new Date().toISOString(), user_message_ref: 'fixture:user-decision', ...extra });

import { setup } from './fixtures/material.mjs';

test('normal pack copies only selected assets, normalizes data and freezes without user approval', async t => {
  const c = await setup(t);
  const result = await buildMaterialPack(c.workspace, c.runId, c.input);
  assert.equal(result.status, 'material_frozen');
  assert.equal(result.approval_required, false);
  assert.equal((await fs.readdir(path.join(c.root, 'materials/snapshots'))).length, 1);
  const data = JSON.parse(await fs.readFile(path.join(c.root, 'materials/data-pack/metrics.json')));
  assert.equal(data.original_rows[0].value, 0.5);
  assert.equal(data.rows[0].value, 50);
  assert.equal(data.output_units.value, 'percent');
  assert.equal((await validateMaterialFreeze(c.workspace, c.runId)).valid, true);
  assert.equal((await inspectCheckpoint(c.workspace, c.runId)).stage, 'material_frozen');
  await assert.rejects(buildMaterialPack(c.workspace, c.runId, c.input), /material-already-frozen/);
});

test('source bytes, permission file and dataset mutations invalidate freeze', async t => {
  const c = await setup(t);
  await buildMaterialPack(c.workspace, c.runId, c.input);
  const dataset = path.join(c.root, 'materials/data-pack/metrics.json');
  const original = await fs.readFile(dataset);
  await fs.writeFile(dataset, '{}');
  await assert.rejects(validateMaterialFreeze(c.workspace, c.runId), /material-artifact-changed/);
  await fs.writeFile(dataset, original);
  const policyFile = path.join(c.root, 'materials/asset-usage-policy.json');
  const oldPolicy = await fs.readFile(policyFile);
  await fs.writeFile(policyFile, '[]');
  await assert.rejects(validateMaterialFreeze(c.workspace, c.runId), /material-artifact-changed/);
  await fs.writeFile(policyFile, oldPolicy);
  await fs.writeFile(path.join(c.workspace, 'public.txt'), 'Changed source');
  await assert.rejects(validateMaterialFreeze(c.workspace, c.runId), /material-input-changed/);
});

test('missing style and missing required material do not produce a freeze', async t => {
  const c = await setup(t, false);
  c.input.modules[0].covers = [];
  const result = await buildMaterialPack(c.workspace, c.runId, c.input);
  assert(result.blockers.includes('style-approval-required'));
  assert(result.blockers.includes('must-use-uncovered:core-evidence'));
  await assert.rejects(fs.stat(path.join(c.root, 'materials/material-freeze.json')), { code: 'ENOENT' });
  assert((await fs.readFile(path.join(c.root, 'materials/material-review.html'), 'utf8')).includes('style-approval-required'));
});

test('overload requires exact user decision and cannot accept stale approval', async t => {
  const c = await setup(t);
  c.input.modules[0].estimated_pages = 8;
  const preview = await previewMaterials(c.workspace, c.runId, c.input);
  assert.equal((await buildMaterialPack(c.workspace, c.runId, c.input)).status, 'awaiting-material-decision');
  await assert.rejects(buildMaterialPack(c.workspace, c.runId, c.input, decision('material-pack', { package_hash: 'wrong', accepted_reasons: ['material-overload'] })), /invalid-material-decision/);
  await buildMaterialPack(c.workspace, c.runId, c.input, decision('material-pack', { package_hash: preview.package_hash, accepted_reasons: ['material-overload'] }));
  assert.equal((await validateMaterialFreeze(c.workspace, c.runId)).valid, true);
});

test('independent permissions block private uploads and unknown-license embedding', async t => {
  const c = await setup(t);
  c.input.assets[0].license = 'unknown';
  await assert.rejects(inventoryAssets(c.workspace, c.input.assets), /unknown-license/);
  c.input.assets[0].license = 'authorized';
  c.input.assets[0].sensitivity = 'private';
  c.input.assets[0].permissions.provider_reference = true;
  await assert.rejects(inventoryAssets(c.workspace, c.input.assets), /private-provider/);
  c.input.assets[0].permissions.provider_reference = false;
  assert((await previewMaterials(c.workspace, c.runId, c.input)).blockers.includes('selected-asset-not-usable:public'));
});

test('unsupported transformations, missing values, invented provenance and premature layout are rejected', async t => {
  const c = await setup(t);
  const claims = new Map(c.tracks[0].claims.map(x => [x.claim_id, x]));
  const sources = new Map(c.tracks[0].sources.map(x => [x.source_id, x]));
  const data = structuredClone(c.input.datasets[0]);
  data.transformations = [{ type: 'javascript', expression: 'process.exit()' }];
  assert.throws(() => normalizeDataset(data, claims, sources), /unsupported-data/);
  data.transformations = [];
  data.original_rows[0].value = null;
  assert.throws(() => normalizeDataset(data, claims, sources), /invalid-dataset-value/);
  c.input.modules[0].page_index = 1;
  await assert.rejects(previewMaterials(c.workspace, c.runId, c.input), /premature-page-planning/);
});

test('path traversal and symlink assets cannot enter durable snapshots', async t => {
  const c = await setup(t);
  c.input.assets[0].path = '../escape';
  await assert.rejects(inventoryAssets(c.workspace, c.input.assets), /invalid-artifact-path/);
  await fs.symlink(path.join(c.workspace, 'public.txt'), path.join(c.workspace, 'linked.txt'));
  c.input.assets[0].path = 'linked.txt';
  await assert.rejects(inventoryAssets(c.workspace, c.input.assets), { code: 'ELOOP' });
});

test('presentation budget amendment invalidates material freeze without deleting its snapshots', async t => {
  const c = await setup(t);
  await buildMaterialPack(c.workspace, c.runId, c.input);
  c.brief.fields.page_budget.value = 8;
  const preview = await previewAmendment(c.workspace, c.runId, c.brief);
  await amendRequirements(c.workspace, c.runId, c.brief, decision('requirements-amendment', { ...preview, approve_requirements: true }));
  await assert.rejects(validateMaterialFreeze(c.workspace, c.runId), /stale-material-upstream/);
  assert.equal((await fs.readdir(path.join(c.root, 'materials/snapshots'))).length, 1);
});

test('a rewritten manifest cannot hide missing selected snapshots', async t => {
  const c = await setup(t);
  await buildMaterialPack(c.workspace, c.runId, c.input);
  const packFile = path.join(c.root, 'materials/material-pack.json');
  const freezeFile = path.join(c.root, 'materials/material-freeze.json');
  const pack = JSON.parse(await fs.readFile(packFile));
  const freeze = JSON.parse(await fs.readFile(freezeFile));
  for (const s of pack.snapshots) delete freeze.artifacts[s.file];
  pack.snapshots = [];
  const bytes = JSON.stringify(pack);
  await fs.writeFile(packFile, bytes);
  freeze.artifacts['materials/material-pack.json'] = crypto.createHash('sha256').update(bytes).digest('hex');
  await fs.writeFile(freezeFile, JSON.stringify(freeze));
  await assert.rejects(validateMaterialFreeze(c.workspace, c.runId), /incomplete-selected-snapshots/);
});

test('datasets cannot silently use a different fact cutoff', async t => {
  const c = await setup(t);
  c.input.datasets[0].fact_cutoff = '2000-01-01';
  await assert.rejects(previewMaterials(c.workspace, c.runId, c.input), /dataset-cutoff-mismatch/);
});
