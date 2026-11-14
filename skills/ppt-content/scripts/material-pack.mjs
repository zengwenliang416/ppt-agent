import { assertNoCanvasRejections } from '../../_shared/scripts/workbench-feedback.mjs';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assert, record, hash, rejectCredentials, readBytes, writeBytes, readText, readJson, optionalJson, writeJson, writeText, runDirectory, withWriter, failureCode } from '../../_shared/scripts/run-files.mjs';
import { validateResearchLocks, validDecision } from '../../ppt-research/scripts/research.mjs';
import { validateStyleLock } from '../../ppt-imagegen/scripts/style-lock.mjs';
import { runtimeNodeModules } from '../../_shared/scripts/runtime-context.mjs';

const PRIORITIES = ['must-use', 'recommended', 'reserve', 'forbidden'];
const PERMISSIONS = ['local_analysis', 'provider_reference', 'final_embed', 'external_publish'];
const id = value => typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,79}$/.test(value);
const text = value => typeof value === 'string' && value.trim().length > 0;
const bytesHash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const lines = raw => raw.trim() ? raw.trim().split('\n').map(x => JSON.parse(x)) : [];
const escape = value => String(value).replace(/[&<>"']/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[x]));

function keyed(values, key) {
  assert(Array.isArray(values) && values.length <= 500, 'invalid-material-list');
  assert(values.every(v => record(v) && id(v[key])), 'invalid-material-id');
  assert(new Set(values.map(v => v[key])).size === values.length, 'duplicate-material-id');
  return new Map(values.map(v => [v[key], v]));
}

async function upstream(workspace, runId) {
  const locks = await validateResearchLocks(workspace, runId);
  const root = await runDirectory(workspace, runId);
  const requirements = await readJson(root, 'requirements-lock.json');
  const claims = keyed(lines(await readText(root, 'research/claims.jsonl')), 'claim_id');
  const sources = keyed(lines(await readText(root, 'research/sources.jsonl')), 'source_id');
  const plan = await readJson(root, 'research-plan.json');
  const style = requirements.brief.fields.style;
  const selected = await optionalJson(root, 'style-lock.json');
  const exploring = await optionalJson(root, 'imagegen/style/plan.json');
  return { locks, root, requirements, claims, sources, plan,
    style: selected ? (await validateStyleLock(workspace, runId, { node_modules: runtimeNodeModules() })).style :
      !exploring && style?.origin === 'user_explicit' ? { mode: 'explicit', constraints: style.value, hash: hash(style) } : null };
}

export async function inventoryAssets(workspace, assets) {
  rejectCredentials(assets);
  keyed(assets, 'asset_id');
  const workspaceRoot = await fs.realpath(workspace);
  const inventory = [];
  for (const asset of assets) {
    assert(text(asset.path) && text(asset.source) && text(asset.owner) && text(asset.license_basis), 'asset-provenance-required');
    assert(['authorized', 'open', 'unknown'].includes(asset.license) &&
      ['public', 'private', 'sensitive', 'unknown'].includes(asset.sensitivity), 'invalid-asset-rights');
    assert(PRIORITIES.includes(asset.priority) && text(asset.reason), 'asset-priority-required');
    assert(record(asset.permissions) && PERMISSIONS.every(k => typeof asset.permissions[k] === 'boolean'), 'explicit-asset-permissions-required');
    if (asset.permissions.final_embed || asset.permissions.provider_reference || asset.permissions.external_publish) {
      assert(asset.license !== 'unknown', 'unknown-license-use-forbidden');
      assert(!['private', 'sensitive', 'unknown'].includes(asset.sensitivity) || !asset.permissions.provider_reference, 'private-provider-reference-forbidden');
    }
    const entry = { ...asset, schema_version: 1, availability: 'available', parse_status: 'not-extracted', content_hash: null, size: null, type: path.extname(asset.path).toLowerCase() || 'unknown' };
    if (!asset.permissions.local_analysis) entry.availability = 'analysis-not-permitted';
    else {
      try {
        const bytes = await readBytes(workspaceRoot, asset.path);
        entry.content_hash = bytesHash(bytes); entry.size = bytes.length;
      } catch (error) {
        if (error.code === 'ENOENT') entry.availability = 'missing';
        else if (error.message === 'unsafe-or-oversized-artifact') entry.availability = 'manual-inspection-required';
        else throw error;
      }
    }
    inventory.push(entry);
  }
  return inventory;
}

export function normalizeDataset(dataset, claims, sources) {
  rejectCredentials(dataset);
  assert(id(dataset.dataset_id) && Number.isInteger(dataset.version) && dataset.version > 0, 'invalid-dataset');
  assert(text(dataset.definition) && text(dataset.units) && text(dataset.time_range) && text(dataset.fact_cutoff), 'dataset-semantics-required');
  assert(['reject', 'keep-null'].includes(dataset.missing_policy), 'missing-value-policy-required');
  assert(dataset.verification?.status === 'source-verified' && text(dataset.verification.evidence_ref), 'dataset-source-verification-required');
  assert(Array.isArray(dataset.claim_ids) && dataset.claim_ids.length &&
    dataset.claim_ids.every(c => claims.get(c)?.status === 'verified'), 'dataset-claim-invalid');
  assert(Array.isArray(dataset.source_ids) && dataset.source_ids.length && dataset.source_ids.every(s => sources.has(s)), 'dataset-source-invalid');
  assert(dataset.source_ids.every(s => dataset.claim_ids.some(c => claims.get(c).supporting.includes(s))), 'dataset-source-claim-mismatch');
  assert(Array.isArray(dataset.columns) && dataset.columns.length && dataset.columns.every(text) &&
    new Set(dataset.columns).size === dataset.columns.length, 'invalid-dataset-columns');
  assert(Array.isArray(dataset.original_rows) && dataset.original_rows.length > 0 && dataset.original_rows.length <= 10000, 'invalid-dataset-rows');
  for (const row of dataset.original_rows) {
    assert(record(row) && Object.keys(row).length === dataset.columns.length && dataset.columns.every(c => Object.hasOwn(row, c)), 'dataset-column-mismatch');
    assert(Object.values(row).every(v => (typeof v === 'number' && Number.isFinite(v)) || typeof v === 'string' ||
      (v === null && dataset.missing_policy === 'keep-null')), 'invalid-dataset-value');
  }
  assert(Array.isArray(dataset.transformations) && dataset.transformations.length <= 20, 'invalid-transformations');
  let rows = structuredClone(dataset.original_rows);
  if(dataset.column_units!==undefined)assert(record(dataset.column_units)&&Object.entries(dataset.column_units).every(([column,unit])=>dataset.columns.includes(column)&&text(unit)), 'invalid-column-units');
  const outputUnits = Object.fromEntries(dataset.columns.filter(c => rows.some(r => typeof r[c] === 'number')).map(c => [c, dataset.column_units?.[c]??dataset.units]));
  for (const operation of dataset.transformations) {
    assert(record(operation) && operation.type === 'scale' && dataset.columns.includes(operation.column) &&
      Number.isFinite(operation.factor) && text(operation.reason) && text(operation.output_units), 'unsupported-data-transformation');
    rows = rows.map(row => {
      if (row[operation.column] === null) return row;
      assert(typeof row[operation.column] === 'number', 'scale-requires-number');
      const value = row[operation.column] * operation.factor;
      assert(Number.isFinite(value), 'nonfinite-derived-value');
      return { ...row, [operation.column]: value };
    });
    outputUnits[operation.column] = operation.output_units;
  }
  return { ...dataset, rows, output_units: outputUnits, input_hash: hash(dataset.original_rows), output_hash: hash(rows),
    tool: { name: 'ppt-material-data', version: '1' } };
}

function curate(input, ctx, inventory, datasets) {
  const modules = keyed(input.modules, 'module_id');
  const assets = keyed(inventory, 'asset_id');
  const data = keyed(datasets, 'dataset_id');
  const blockers = [];
  const decisions = [];
  let seconds = 0, pages = 0;
  const usedAssets = new Set();
  for (const module of modules.values()) {
    assert(text(module.message) && PRIORITIES.includes(module.priority) && text(module.reason), 'module-priority-required');
    assert(!['page_index', 'slide_number', 'layout', 'section_order'].some(k => Object.hasOwn(module, k)), 'premature-page-planning');
    assert(text(module.audience_relevance) && text(module.intended_use) && Array.isArray(module.limitations) &&
      Number.isFinite(module.estimated_seconds) && module.estimated_seconds >= 0 &&
      Number.isFinite(module.estimated_pages) && module.estimated_pages > 0, 'module-semantics-required');
    assert(['low', 'medium', 'high'].includes(module.density) && ['low', 'medium', 'high'].includes(module.visual_complexity) &&
      Array.isArray(module.visual_forms) && module.visual_forms.every(text), 'module-visual-metadata-required');
    for (const key of ['claim_ids', 'conflicting_claim_ids', 'dataset_ids', 'asset_ids', 'covers', 'conflicts']) assert(Array.isArray(module[key]), 'module-links-required');
    assert(module.claim_ids.every(c => ctx.claims.has(c)) && module.conflicting_claim_ids.every(c => ctx.claims.has(c)) &&
      module.dataset_ids.every(d => data.has(d)) && module.asset_ids.every(a => assets.has(a)), 'unknown-module-reference');
    assert(module.conflicts.every(m => modules.has(m) && m !== module.module_id), 'unknown-module-conflict');
    if (!['must-use', 'recommended'].includes(module.priority)) continue;
    if (!module.claim_ids.length || module.claim_ids.some(c => ctx.claims.get(c).status !== 'verified' ||
      !ctx.claims.get(c).allowed_usage.includes(module.intended_use))) blockers.push('module-claim-not-allowed:' + module.module_id);
    if (module.quantitative === true && !module.dataset_ids.length) blockers.push('quantitative-module-needs-dataset:' + module.module_id);
    for (const c of module.conflicting_claim_ids) if (!module.limitations.length) blockers.push('conflict-without-limitation:' + c);
    if (module.conflicts.some(m => ['must-use', 'recommended'].includes(modules.get(m).priority))) blockers.push('mutually-exclusive-modules:' + module.module_id);
    for (const a of module.asset_ids) {
      usedAssets.add(a);
      const asset = assets.get(a);
      if (asset.availability !== 'available' || asset.priority === 'forbidden' || !asset.permissions.final_embed ||
        asset.license === 'unknown' || asset.sensitivity !== 'public') blockers.push('selected-asset-not-usable:' + a);
    }
    seconds += module.estimated_seconds; pages += module.estimated_pages;
  }
  const required = ctx.requirements.brief.fields.must_use?.value ?? [];
  assert(Array.isArray(required) && required.every(text), 'invalid-must-use-requirements');
  for (const requirement of required) if (![...modules.values()].some(m =>
    ['must-use', 'recommended'].includes(m.priority) && m.covers.includes(requirement))) blockers.push('must-use-uncovered:' + requirement);
  for (const asset of inventory) if (asset.priority === 'must-use' && !usedAssets.has(asset.asset_id)) blockers.push('must-use-asset-uncovered:' + asset.asset_id);
  if (![...modules.values()].some(m => ['must-use', 'recommended'].includes(m.priority))) blockers.push('no-usable-modules');
  if (!ctx.style) blockers.push('style-approval-required');
  if (seconds > ctx.requirements.brief.fields.duration_minutes.value * 60 ||
    pages > ctx.requirements.brief.fields.page_budget.value) decisions.push('material-overload');
  if (input.explicit_review === true) decisions.push('explicit-material-review');
  return { blockers: [...new Set(blockers)], decision_reasons: decisions, estimated_seconds: seconds, estimated_pages: pages, selected_asset_ids: [...usedAssets] };
}

async function planPack(workspace, runId, input) {
  rejectCredentials(input);
  assert(record(input) && Array.isArray(input.assets) && Array.isArray(input.datasets), 'invalid-material-input');
  const ctx = await upstream(workspace, runId);
  const inventory = await inventoryAssets(workspace, input.assets);
  keyed(input.datasets, 'dataset_id');
  const datasets = input.datasets.map(d => normalizeDataset(d, ctx.claims, ctx.sources));
  assert(datasets.every(d => Date.parse(d.fact_cutoff) === Date.parse(ctx.plan.fact_cutoff)), 'dataset-cutoff-mismatch');
  const coverage = curate(input, ctx, inventory, datasets);
  const pack = { schema_version: 1, run_id: runId, upstream: ctx.locks, style: ctx.style,
    inventory, modules: input.modules, datasets, coverage, explicit_review: input.explicit_review === true };
  return { ctx, pack, package_hash: hash(pack) };
}

export async function previewMaterials(workspace, runId, input) {
  const { pack, package_hash } = await planPack(workspace, runId, input);
  return { package_hash, ...pack.coverage, approval_required: pack.coverage.decision_reasons.length > 0 };
}

function reviewHtml(pack, packageHash) {
  const dump = value => escape(JSON.stringify(value, null, 2));
  return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>素材评审</title>' +
    '<style>body{margin:0;background:#f6f1e8;color:#213040;font:17px/1.6 Georgia,serif}main{max-width:1000px;margin:auto;padding:32px 20px}h1{font-size:40px}h2{border-top:2px solid #d96645;padding-top:16px}pre{white-space:pre-wrap;overflow-wrap:anywhere;padding:16px;background:#fffaf2}article{padding:12px 0;border-bottom:1px solid #c9c3b8}@media(max-width:600px){h1{font-size:30px}}</style><main><p>PPT AGENT / MATERIAL REVIEW</p><h1>内容、来源与可用素材</h1><p>本页是只读评审快照，不授予权限或审批。</p><h2>内容模块</h2>' +
    pack.modules.map(m => '<article><strong>' + escape(m.module_id) + ' · ' + escape(m.priority) + '</strong><p>' + escape(m.message) + '</p><p>' + escape(m.reason) + '</p></article>').join('') +
    '<h2>覆盖与负载</h2><pre>' + dump(pack.coverage) + '</pre><h2>素材与独立用途权限</h2><pre>' + dump(pack.inventory) +
    '</pre><h2>数据与转换</h2><pre>' + dump(pack.datasets) + '</pre><h2>风格及上游绑定</h2><pre>' + dump({ style: pack.style, upstream: pack.upstream, package_hash: packageHash }) + '</pre></main></html>';
}

export async function buildMaterialPack(workspace, runId, input, decision = null) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    const { pack, package_hash } = await planPack(workspace, runId, input);
    assert(!(await optionalJson(root, 'materials/material-freeze.json')), 'material-already-frozen');
    await writeJson(root, 'materials/material-review-data.json', {input,pack,package_hash});
    await writeText(root, 'materials/material-review.html', reviewHtml(pack, package_hash));
    if (pack.coverage.blockers.length) return { status: 'blocked', package_hash, blockers: pack.coverage.blockers };
    const approvalRequired = pack.coverage.decision_reasons.length > 0;
    if (approvalRequired && decision === null) return { status: 'awaiting-material-decision', package_hash, reasons: pack.coverage.decision_reasons };
    if (approvalRequired) {
      rejectCredentials(decision);
      assert(validDecision(decision, 'material-pack') && decision.package_hash === package_hash, 'invalid-material-decision');
      assert(Array.isArray(decision.accepted_reasons) && pack.coverage.decision_reasons.every(r => decision.accepted_reasons.includes(r)), 'material-decision-incomplete');
    }
    await assertNoCanvasRejections(root);
    const files = {};
    const save = async (name, value) => { await writeJson(root, name, value); files[name] = bytesHash(await readBytes(root, name)); };
    const snapshots = [];
    for (const asset of pack.inventory.filter(a => pack.coverage.selected_asset_ids.includes(a.asset_id))) {
      const bytes = await readBytes(await fs.realpath(workspace), asset.path);
      assert(bytesHash(bytes) === asset.content_hash, 'asset-changed-during-build');
      const suffix = /^\.[a-z0-9]{1,8}$/.test(asset.type) ? asset.type : '.bin';
      const file = 'materials/snapshots/' + asset.asset_id + '-' + asset.content_hash + suffix;
      await writeBytes(root, file, bytes);
      files[file] = bytesHash(await readBytes(root, file));
      assert(files[file] === asset.content_hash, 'snapshot-hash-mismatch');
      snapshots.push({ asset_id: asset.asset_id, source_hash: asset.content_hash, snapshot_hash: files[file], file,
        copied_at: new Date().toISOString(), module_ids: pack.modules.filter(m => ['must-use', 'recommended'].includes(m.priority) && m.asset_ids.includes(asset.asset_id)).map(m => m.module_id) });
    }
    await save('materials/asset-inventory.json', pack.inventory);
    await save('materials/asset-usage-policy.json', pack.inventory.map(a => ({ asset_id: a.asset_id, permissions: a.permissions, license: a.license, license_basis: a.license_basis, sensitivity: a.sensitivity })));
    await save('materials/content-modules.json', pack.modules);
    await save('materials/material-coverage.json', pack.coverage);
    for (const dataset of pack.datasets) await save('materials/data-pack/' + dataset.dataset_id + '.json', dataset);
    if (approvalRequired) await save('materials/material-decisions.json', decision);
    await save('materials/material-pack.json', { ...pack, snapshots, package_hash });
    files['materials/material-review.html'] = bytesHash(await readBytes(root, 'materials/material-review.html'));
    const frozen = { schema_version: 1, run_id: runId, package_hash, upstream: pack.upstream, style_hash: pack.style.hash,
      artifacts: files, approval_required: approvalRequired, decision_hash: approvalRequired ? hash(decision) : null, validation: 'passed' };
    await writeJson(root, 'materials/material-freeze.json', frozen);
    return { status: 'material_frozen', package_hash, approval_required: approvalRequired };
  });
}

export async function validateMaterialFreeze(workspace, runId) {
  const ctx = await upstream(workspace, runId);
  const freeze = await readJson(ctx.root, 'materials/material-freeze.json');
  assert(freeze.schema_version === 1 && freeze.run_id === runId && freeze.validation === 'passed', 'invalid-material-freeze');
  assert(hash(freeze.upstream) === hash(ctx.locks) && freeze.style_hash === ctx.style?.hash, 'stale-material-upstream');
  assert(record(freeze.artifacts), 'invalid-material-artifacts');
  for (const [file, expected] of Object.entries(freeze.artifacts)) assert(bytesHash(await readBytes(ctx.root, file)) === expected, 'material-artifact-changed');
  const pack = await readJson(ctx.root, 'materials/material-pack.json');
  const input = { assets: pack.inventory.map(a => {
    const { schema_version, availability, parse_status, content_hash, size, type, ...original } = a;
    return original;
  }), modules: pack.modules, datasets: pack.datasets, explicit_review: pack.explicit_review };
  const rebuilt = await planPack(workspace, runId, input);
  assert(rebuilt.package_hash === freeze.package_hash && pack.package_hash === freeze.package_hash, 'material-input-changed');
  const { snapshots, package_hash, ...packCore } = pack;
  assert(hash(packCore) === hash(rebuilt.pack), 'material-pack-core-mismatch');
  assert(Array.isArray(snapshots) && snapshots.length === rebuilt.pack.coverage.selected_asset_ids.length &&
    new Set(snapshots.map(s => s.asset_id)).size === snapshots.length, 'incomplete-selected-snapshots');
  for (const snapshot of snapshots) {
    const asset = rebuilt.pack.inventory.find(a => a.asset_id === snapshot.asset_id);
    assert(asset && rebuilt.pack.coverage.selected_asset_ids.includes(asset.asset_id), 'unexpected-snapshot');
    const suffix = /^\.[a-z0-9]{1,8}$/.test(asset.type) ? asset.type : '.bin';
    const expectedPath = 'materials/snapshots/' + asset.asset_id + '-' + asset.content_hash + suffix;
    assert(snapshot.file === expectedPath && snapshot.source_hash === asset.content_hash &&
      snapshot.snapshot_hash === asset.content_hash && freeze.artifacts[expectedPath] === asset.content_hash, 'snapshot-lineage-mismatch');
    const owners = pack.modules.filter(m => ['must-use', 'recommended'].includes(m.priority) && m.asset_ids.includes(asset.asset_id)).map(m => m.module_id);
    assert(hash(snapshot.module_ids) === hash(owners), 'snapshot-owner-mismatch');
  }
  const expectedFiles = {
    'materials/asset-inventory.json': rebuilt.pack.inventory,
    'materials/asset-usage-policy.json': rebuilt.pack.inventory.map(a => ({ asset_id: a.asset_id, permissions: a.permissions, license: a.license, license_basis: a.license_basis, sensitivity: a.sensitivity })),
    'materials/content-modules.json': rebuilt.pack.modules,
    'materials/material-coverage.json': rebuilt.pack.coverage
  };
  for (const d of rebuilt.pack.datasets) expectedFiles['materials/data-pack/' + d.dataset_id + '.json'] = d;
  for (const [file, expected] of Object.entries(expectedFiles)) assert(hash(await readJson(ctx.root, file)) === hash(expected), 'material-derived-file-mismatch');
  assert(!rebuilt.pack.coverage.blockers.length, 'material-coverage-blocked');
  for (const file of ['materials/asset-inventory.json', 'materials/asset-usage-policy.json', 'materials/content-modules.json', 'materials/material-coverage.json', 'materials/material-pack.json', 'materials/material-review.html',
    ...pack.datasets.map(d => 'materials/data-pack/' + d.dataset_id + '.json'), ...pack.snapshots.map(s => s.file)]) assert(Object.hasOwn(freeze.artifacts, file), 'incomplete-material-freeze');
  if (rebuilt.pack.coverage.decision_reasons.length) {
    const decision = await readJson(ctx.root, 'materials/material-decisions.json');
    assert(freeze.approval_required === true && validDecision(decision, 'material-pack') && decision.package_hash === freeze.package_hash &&
      hash(decision) === freeze.decision_hash && Object.hasOwn(freeze.artifacts, 'materials/material-decisions.json') &&
      rebuilt.pack.coverage.decision_reasons.every(r => decision.accepted_reasons?.includes(r)), 'invalid-material-decision');
  } else assert(freeze.approval_required === false && freeze.decision_hash === null, 'false-material-approval');
  return { valid: true, stage: 'material_frozen', next_step: 'flow-04-narrative', material_freeze_hash: hash(freeze) };
}

async function main([command, workspace, runId, inputFile]) {
  assert(workspace && runId, 'workspace-and-run-required');
  if (command === 'validate') return validateMaterialFreeze(workspace, runId);
  assert(['preview', 'build'].includes(command) && inputFile, 'usage: material-pack.mjs preview|build|validate WORKSPACE RUN_ID INPUT_JSON');
  const input = await readJson(path.dirname(path.resolve(inputFile)), path.basename(inputFile));
  return command === 'preview' ? previewMaterials(workspace, runId, input) : buildMaterialPack(workspace, runId, input, input.decision ?? null);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(x => process.stdout.write(JSON.stringify(x, null, 2) + '\n')).catch(e => {
    process.stderr.write(JSON.stringify({ error: failureCode(e) }) + '\n'); process.exitCode = 1;
  });
}
