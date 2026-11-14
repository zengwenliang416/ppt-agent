import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { hash } from '../skills/_shared/scripts/run-files.mjs';
import { assertProviderAssetPermissions } from '../skills/_shared/scripts/full-page-contract.mjs';
import {
  referenceAmendmentProposal, applyReferenceAmendmentInWriter, referenceRuntimeSources,
  retainedReferenceJob, referenceAmendmentDirectory,
} from '../skills/_shared/scripts/material-reference-grants.mjs';

const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
async function fixture(t) {
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'ppt-scoped-reference-'));
  t.after(() => fs.rm(temporary, { recursive: true, force: true }));
  const root = path.join(temporary, 'synthetic-run');
  const write = async (file, value) => {
    await fs.mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await fs.writeFile(path.join(root, file), JSON.stringify(value));
  };
  const photo = Buffer.from('synthetic-public-photo-not-a-provider-input');
  const sourceHash = digest(photo), snapshotFile = 'materials/snapshots/photo.bin';
  await fs.mkdir(path.join(root, 'materials/snapshots'), { recursive: true });
  await fs.writeFile(path.join(root, snapshotFile), photo);
  const policy = [{ asset_id: 'photo', sensitivity: 'public', license: 'authorized',
    permissions: { local_analysis: true, final_embed: true, provider_reference: false, external_publish: false } }];
  await write('materials/asset-usage-policy.json', policy);
  const frozen = { schema_version: 1, artifacts: {
    'materials/asset-usage-policy.json': digest(Buffer.from(JSON.stringify(policy))), [snapshotFile]: sourceHash,
  } };
  await write('materials/material-freeze.json', frozen);
  await write('materials/material-pack.json', { snapshots: [{
    asset_id: 'photo', source_hash: sourceHash, snapshot_hash: sourceHash, file: snapshotFile,
  }] });
  const page = { page_id: 'photo-page', visual_plan: { structured_objects: [{ type: 'picture', asset_id: 'photo' }] } };
  await write('narrative/page-specs.json', { pages: [page] });
  const planHash = 'c'.repeat(64);
  const scope = { page_id: page.page_id, page_spec_hash: hash(page), attempt_id: 'one-attempt',
    deck_plan_hash: planHash, endpoint: 'https://example.com/v1/images/edits',
    model: 'synthetic-image-model', quality: 'low', size: '1280x720' };
  const beforeSources = { 'full-page-contract.mjs': 'a'.repeat(64), 'layout-visual.mjs': 'b'.repeat(64) };
  const oldJob = { schema_version: 2, run_id: path.basename(root), page_id: 'retained-page',
    attempt_id: 'retained-attempt', pipeline_contract: 'full-page-text-v1',
    payload: { prompt: 'Synthetic exact content', model: 'synthetic-image-model' },
    reference_images: [{ asset_ids: [], sha256: 'e'.repeat(64) }],
    source_hashes: { ...beforeSources, 'images-provider.mjs': 'd'.repeat(64) } };
  const jobHash = hash(oldJob), jobBase = 'imagegen/layout/visual-jobs/' + jobHash;
  await write(jobBase + '/job.json', oldJob);
  await write(jobBase + '/state.json', { status: 'succeeded', job_hash: jobHash });
  const manifest = { basis: { visual_job_hash: jobHash } };
  const composition = 'f'.repeat(64);
  await write('imagegen/layout/compositions/' + composition + '/manifest.json', manifest);
  await write('imagegen/layout/full-deck/state.json', { plan_hash: planHash });
  await write(`imagegen/layout/full-deck/plans/${planHash}/preparation.json`, {
    plan: { calibration_pages: [{ composition_hash: composition, manifest_hash: hash(manifest) }] },
  });
  const input = { grants: [{ asset_id: 'photo', source_sha256: sourceHash, scope }], before_sources: beforeSources };
  const recipe = { page_id: page.page_id, page_spec_hash: hash(page), structured_scene: { pictures: [{ asset_id: 'photo' }] } };
  const prepared = await referenceAmendmentProposal(root, input);
  const decision = { scope: 'material-provider-reference-amendment', decision: 'approve', approved_by: 'user',
    approved_at: new Date().toISOString(), user_message_ref: 'synthetic:test-not-user-approval',
    proposal_hash: prepared.proposal_hash };
  return { root, write, input, scope, recipe, prepared, decision, oldJob, jobHash, jobBase, policy, frozen };
}

test('scoped reference amendment is explicit, immutable, idempotent and does not mutate frozen rights', async t => {
  const c = await fixture(t);
  const before = await fs.readFile(path.join(c.root, 'materials/material-freeze.json'));
  await assert.rejects(assertProviderAssetPermissions(c.root, c.recipe, c.scope), /provider-reference-asset-permission-required/);
  await assert.rejects(applyReferenceAmendmentInWriter(c.root, c.prepared.proposal, {}), /exact-reference-amendment-decision-required/);
  const result = await applyReferenceAmendmentInWriter(c.root, c.prepared.proposal, c.decision);
  assert.equal(result.provider_requests, 0);
  assert.equal(result.retained_jobs, 1);
  assert.deepEqual(await assertProviderAssetPermissions(c.root, c.recipe, c.scope), [result.amendment_hash]);
  assert.equal((await applyReferenceAmendmentInWriter(c.root, c.prepared.proposal, c.decision)).reused, true);
  assert((await fs.readFile(path.join(c.root, 'materials/material-freeze.json'))).equals(before));
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(c.root, 'materials/asset-usage-policy.json'))), c.policy);
  await assert.rejects(applyReferenceAmendmentInWriter(c.root, c.prepared.proposal,
    { ...c.decision, user_message_ref: 'synthetic:different-decision' }), /scope-already-recorded/);
});

test('reference amendment never authorizes another page, provider, model, attempt, plan, size or quality', async t => {
  const c = await fixture(t);
  await applyReferenceAmendmentInWriter(c.root, c.prepared.proposal, c.decision);
  for (const [field, value] of Object.entries({
    endpoint: 'https://other.example/v1/images/edits', model: 'different', attempt_id: 'retry',
    deck_plan_hash: '0'.repeat(64), quality: 'high', size: '3840x2160',
  })) await assert.rejects(assertProviderAssetPermissions(c.root, c.recipe, { ...c.scope, [field]: value }), /provider-reference-asset-permission-required/);
  for (const recipe of [{ ...c.recipe, page_id: 'other-page' }, { ...c.recipe, page_spec_hash: '0'.repeat(64) }]) {
    await assert.rejects(assertProviderAssetPermissions(c.root, recipe, c.scope), /provider-reference-asset-permission-required/);
  }
  await assert.rejects(assertProviderAssetPermissions(c.root, c.recipe), /provider-reference-asset-permission-required/);
});

test('code-only retention replays exact existing jobs read-only and cannot hide content or transport changes', async t => {
  const c = await fixture(t);
  await applyReferenceAmendmentInWriter(c.root, c.prepared.proposal, c.decision);
  const after = await referenceRuntimeSources();
  const current = { ...c.oldJob, source_hashes: { ...c.oldJob.source_hashes,
    'full-page-contract.mjs': after['full-page-contract.mjs'], 'layout-visual.mjs': after['layout-visual.mjs'] } };
  assert.deepEqual(await retainedReferenceJob(c.root, current, true), c.oldJob);
  await assert.rejects(retainedReferenceJob(c.root, current, false), /read-only-use-inspect/);
  await assert.rejects(retainedReferenceJob(c.root, { ...current, payload: { ...current.payload, prompt: 'Changed' } }, true),
    /retained-job-inputs-changed/);
  await assert.rejects(retainedReferenceJob(c.root, { ...current, source_hashes: { ...current.source_hashes, 'images-provider.mjs': '0'.repeat(64) } }, true),
    /retained-job-inputs-changed/);
  assert.equal(await retainedReferenceJob(c.root, { ...current, attempt_id: 'new-attempt' }, true), null);
});

test('stale material, modified snapshots, revoked public status and damaged history fail closed', async t => {
  const c = await fixture(t);
  const result = await applyReferenceAmendmentInWriter(c.root, c.prepared.proposal, c.decision);
  await fs.writeFile(path.join(c.root, 'materials/snapshots/photo.bin'), 'changed bytes');
  await assert.rejects(assertProviderAssetPermissions(c.root, c.recipe, c.scope), /asset-not-eligible/);
  await fs.writeFile(path.join(c.root, 'materials/snapshots/photo.bin'), 'synthetic-public-photo-not-a-provider-input');
  await c.write('materials/material-freeze.json', { ...c.frozen, changed: true });
  await assert.rejects(assertProviderAssetPermissions(c.root, c.recipe, c.scope), /stale-reference-amendment-material/);
  await c.write('materials/material-freeze.json', c.frozen);
  await c.write('materials/asset-usage-policy.json', [{ ...c.policy[0], sensitivity: 'private' }]);
  await assert.rejects(assertProviderAssetPermissions(c.root, c.recipe, c.scope), /provider-reference-asset-permission-required/);
  await c.write('materials/asset-usage-policy.json', c.policy);
  await c.write(referenceAmendmentDirectory + '/records/' + result.amendment_hash + '.json', { forged: true });
  await assert.rejects(assertProviderAssetPermissions(c.root, c.recipe, c.scope), /invalid-reference-amendment-record/);
});

test('unsupported rights, cross-run proposals and layout-locked changes cannot be approved', async t => {
  const c = await fixture(t);
  await assert.rejects(applyReferenceAmendmentInWriter(c.root, { ...c.prepared.proposal, run_id: 'other' }, c.decision),
    /invalid-reference-amendment-proposal/);
  await c.write('imagegen/layout/layout-lock.json', { locked: true });
  await assert.rejects(applyReferenceAmendmentInWriter(c.root, c.prepared.proposal, c.decision), /layout-already-locked/);
});
