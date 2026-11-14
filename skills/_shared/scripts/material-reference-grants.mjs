import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { assert, record, hash, rejectCredentials, readJson, optionalJson, readBytes, writeJson } from './run-files.mjs';

export const referenceAmendmentDirectory = 'materials/provider-reference-amendments';
const scopeName = 'material-provider-reference-amendment';
const sha = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const id = value => typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,79}$/.test(value);
const fields = ['page_id', 'attempt_id', 'deck_plan_hash', 'page_spec_hash', 'endpoint', 'model', 'quality', 'size'];
const replacedSources = ['full-page-contract.mjs', 'layout-visual.mjs'];
const runtimeFiles = {
  'full-page-contract.mjs': new URL('./full-page-contract.mjs', import.meta.url),
  'layout-visual.mjs': new URL('../../ppt-imagegen/scripts/layout-visual.mjs', import.meta.url),
  'material-reference-grants.mjs': new URL('./material-reference-grants.mjs', import.meta.url),
};
const bytesHash = async (root, file) => crypto.createHash('sha256').update(await readBytes(root, file)).digest('hex');

export async function referenceRuntimeSources() {
  const result = {};
  for (const [name, url] of Object.entries(runtimeFiles)) {
    const file = fileURLToPath(url);
    result[name] = await bytesHash(path.dirname(file), path.basename(file));
  }
  return result;
}

function validDecision(decision, proposalHash) {
  return record(decision) && decision.scope === scopeName && decision.decision === 'approve' &&
    decision.approved_by === 'user' && decision.proposal_hash === proposalHash &&
    typeof decision.user_message_ref === 'string' && decision.user_message_ref.trim() &&
    typeof decision.approved_at === 'string' && Number.isFinite(Date.parse(decision.approved_at)) &&
    Date.parse(decision.approved_at) <= Date.now() + 60000;
}

function validateScope(scope) {
  assert(record(scope) && Object.keys(scope).length === fields.length &&
    fields.every(field => Object.hasOwn(scope, field)), 'invalid-reference-grant-scope');
  assert(id(scope.page_id) && id(scope.attempt_id) && sha(scope.deck_plan_hash) && sha(scope.page_spec_hash) &&
    scope.quality === 'low' && scope.size === '1280x720' &&
    typeof scope.model === 'string' && /^[a-zA-Z0-9._-]{1,100}$/.test(scope.model), 'invalid-reference-grant-scope');
  const endpoint = new URL(scope.endpoint);
  assert(endpoint.protocol === 'https:' && !endpoint.username && !endpoint.password &&
    !endpoint.search && !endpoint.hash && endpoint.pathname.endsWith('/images/edits'), 'invalid-reference-grant-endpoint');
}

async function validateProposal(root, proposal) {
  rejectCredentials(proposal);
  assert(record(proposal) && proposal.schema_version === 1 && proposal.run_id === path.basename(root) &&
    sha(proposal.material_freeze_hash) && Array.isArray(proposal.grants) &&
    proposal.grants.length > 0 && proposal.grants.length <= 20 &&
    Array.isArray(proposal.preserve_jobs) && proposal.preserve_jobs.length <= 200 &&
    record(proposal.before_sources) && Object.keys(proposal.before_sources).length === replacedSources.length &&
    replacedSources.every(name => sha(proposal.before_sources[name])) &&
    hash(proposal.after_sources) === hash(await referenceRuntimeSources()), 'invalid-reference-amendment-proposal');
  const frozen = await readJson(root, 'materials/material-freeze.json');
  assert(hash(frozen) === proposal.material_freeze_hash, 'stale-reference-amendment-material');
  assert(await bytesHash(root, 'materials/asset-usage-policy.json') ===
    frozen.artifacts['materials/asset-usage-policy.json'], 'reference-amendment-policy-changed');
  const policies = await readJson(root, 'materials/asset-usage-policy.json');
  const pack = await readJson(root, 'materials/material-pack.json');
  const specs = await readJson(root, 'narrative/page-specs.json');
  const active = await readJson(root, 'imagegen/layout/full-deck/state.json');
  const seen = new Set();
  for (const grant of proposal.grants) {
    validateScope(grant.scope);
    assert(id(grant.asset_id) && sha(grant.source_sha256) && !seen.has(hash(grant)), 'invalid-reference-grant');
    seen.add(hash(grant));
    const policy = policies.find(asset => asset.asset_id === grant.asset_id);
    const snapshot = pack.snapshots.find(asset => asset.asset_id === grant.asset_id);
    const page = specs.pages.find(page => page.page_id === grant.scope.page_id);
    assert(policy?.sensitivity === 'public' && ['authorized', 'open'].includes(policy.license) &&
      policy.permissions.local_analysis && policy.permissions.final_embed &&
      snapshot?.source_hash === grant.source_sha256 && snapshot.snapshot_hash === grant.source_sha256 &&
      frozen.artifacts[snapshot.file] === grant.source_sha256 &&
      await bytesHash(root, snapshot.file) === grant.source_sha256, 'reference-grant-asset-not-eligible');
    assert(active.plan_hash === grant.scope.deck_plan_hash && page && hash(page) === grant.scope.page_spec_hash &&
      page.visual_plan.structured_objects.some(object => object.type === 'picture' && object.asset_id === grant.asset_id),
    'stale-reference-grant-page');
  }
  const jobIds = new Set();
  for (const retained of proposal.preserve_jobs) {
    assert(sha(retained.job_hash) && id(retained.page_id) && id(retained.attempt_id) &&
      !jobIds.has(retained.job_hash), 'invalid-reference-retained-job');
    jobIds.add(retained.job_hash);
    const base = 'imagegen/layout/visual-jobs/' + retained.job_hash;
    const job = await readJson(root, base + '/job.json');
    const state = await readJson(root, base + '/state.json');
    assert(hash(job) === retained.job_hash && job.page_id === retained.page_id &&
      job.attempt_id === retained.attempt_id && job.run_id === proposal.run_id &&
      job.pipeline_contract === 'full-page-text-v1' && state.status === 'succeeded' &&
      state.job_hash === retained.job_hash && job.reference_images.every(image => image.asset_ids.length === 0) &&
      replacedSources.every(name => job.source_hashes[name] === proposal.before_sources[name]),
    'ineligible-reference-retained-job');
  }
}

export async function referenceAmendmentProposal(root, input) {
  rejectCredentials(input);
  assert(record(input) && Array.isArray(input.grants) && record(input.before_sources), 'invalid-reference-amendment-input');
  assert(!(await optionalJson(root, 'imagegen/layout/layout-lock.json')), 'reference-amendment-layout-already-locked');
  const active = await readJson(root, 'imagegen/layout/full-deck/state.json');
  const prepared = await readJson(root, `imagegen/layout/full-deck/plans/${active.plan_hash}/preparation.json`);
  const selection = await optionalJson(root, `imagegen/layout/full-deck/plans/${active.plan_hash}/composition-state.json`);
  const selected = [...prepared.plan.calibration_pages, ...Object.values(selection?.pages ?? {})];
  const preserveJobs = [];
  for (const entry of selected) {
    const manifest = await readJson(root, 'imagegen/layout/compositions/' + entry.composition_hash + '/manifest.json');
    assert(hash(manifest) === entry.manifest_hash, 'reference-amendment-selection-changed');
    const jobHash = manifest.basis.visual_job_hash;
    const job = await readJson(root, 'imagegen/layout/visual-jobs/' + jobHash + '/job.json');
    preserveJobs.push({ job_hash: jobHash, page_id: job.page_id, attempt_id: job.attempt_id });
  }
  const proposal = {
    schema_version: 1, run_id: path.basename(root),
    material_freeze_hash: hash(await readJson(root, 'materials/material-freeze.json')),
    grants: input.grants, before_sources: input.before_sources,
    after_sources: await referenceRuntimeSources(), preserve_jobs: preserveJobs,
  };
  await validateProposal(root, proposal);
  return { proposal, proposal_hash: hash(proposal), provider_requests: 0, original_materials_unchanged: true };
}

async function amendments(root) {
  const state = await optionalJson(root, referenceAmendmentDirectory + '/state.json');
  if (!state) return [];
  assert(state.schema_version === 1 && Array.isArray(state.amendments) && state.amendments.length <= 100 &&
    state.amendments.every(sha) && new Set(state.amendments).size === state.amendments.length,
  'invalid-reference-amendment-state');
  const result = [];
  for (const amendmentHash of state.amendments) {
    const amendment = await readJson(root, referenceAmendmentDirectory + '/records/' + amendmentHash + '.json');
    assert(hash(amendment) === amendmentHash && amendment.schema_version === 1 &&
      hash(amendment.proposal) === amendment.proposal_hash &&
      validDecision(amendment.decision, amendment.proposal_hash), 'invalid-reference-amendment-record');
    await validateProposal(root, amendment.proposal);
    result.push({ amendment_hash: amendmentHash, ...amendment });
  }
  return result;
}

export async function applyReferenceAmendmentInWriter(root, proposal, decision) {
  rejectCredentials(decision);
  await validateProposal(root, proposal);
  assert(!(await optionalJson(root, 'imagegen/layout/layout-lock.json')), 'reference-amendment-layout-already-locked');
  const proposalHash = hash(proposal);
  assert(validDecision(decision, proposalHash), 'exact-reference-amendment-decision-required');
  const amendment = { schema_version: 1, proposal_hash: proposalHash, proposal, decision };
  const amendmentHash = hash(amendment);
  const previous = await amendments(root);
  if (previous.some(item => item.amendment_hash === amendmentHash)) {
    return { status: 'reference_amendment_applied', amendment_hash: amendmentHash, reused: true, provider_requests: 0 };
  }
  for (const item of previous) for (const old of item.proposal.grants) for (const grant of proposal.grants) {
    assert(old.asset_id !== grant.asset_id || hash(old.scope) !== hash(grant.scope), 'reference-amendment-scope-already-recorded');
  }
  const file = referenceAmendmentDirectory + '/records/' + amendmentHash + '.json';
  const orphan = await optionalJson(root, file);
  assert(!orphan || hash(orphan) === amendmentHash, 'reference-amendment-history-conflict');
  if (!orphan) await writeJson(root, file, amendment);
  await writeJson(root, referenceAmendmentDirectory + '/state.json', {
    schema_version: 1, amendments: [...previous.map(item => item.amendment_hash), amendmentHash],
  });
  return { status: 'reference_amendment_applied', amendment_hash: amendmentHash, reused: false,
    provider_requests: 0, original_materials_unchanged: true, retained_jobs: proposal.preserve_jobs.length };
}

export async function scopedReferencePermission(root, recipe, assetId, scope) {
  if (!scope) return null;
  const context = { ...scope, page_id: recipe.page_id, page_spec_hash: recipe.page_spec_hash };
  for (const item of await amendments(root)) {
    const grant = item.proposal.grants.find(grant => grant.asset_id === assetId &&
      fields.every(field => grant.scope[field] === context[field]));
    if (grant) return item.amendment_hash;
  }
  return null;
}

// Preserve exact no-asset jobs for reads after the explicit code-only amendment,
// never for another dispatch. Every other field still matches by hash.
export async function retainedReferenceJob(root, current, readOnly) {
  for (const item of await amendments(root)) {
    const retained = item.proposal.preserve_jobs.find(job =>
      job.page_id === current.page_id && job.attempt_id === current.attempt_id);
    if (!retained) continue;
    const saved = await readJson(root, 'imagegen/layout/visual-jobs/' + retained.job_hash + '/job.json');
    const sources = { ...current.source_hashes };
    for (const name of replacedSources) {
      assert(sources[name] === item.proposal.after_sources[name], 'reference-runtime-source-changed');
      sources[name] = item.proposal.before_sources[name];
    }
    assert(hash({ ...current, source_hashes: sources }) === retained.job_hash &&
      hash(saved) === retained.job_hash, 'reference-retained-job-inputs-changed');
    assert(readOnly, 'reference-retained-job-read-only-use-inspect');
    return saved;
  }
  return null;
}
