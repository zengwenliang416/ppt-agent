import { FULL_PAGE_CONTRACT } from '../../_shared/scripts/full-page-contract.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assert, hash, readJson, optionalJson, readBytes, writeJson, writeBytes, withWriter, runDirectory, failureCode } from '../../_shared/scripts/run-files.mjs';
import { runtime, context, renderPage } from './layout-preview.mjs';
import { bytesHash } from './images-provider.mjs';
import { validateLayoutCalibrationInWriter } from '../../ppt/scripts/approve-layout-calibration.mjs';
import { reuseFullPlanRead } from './layout-read-pass.mjs';

export const fullDirectory = 'imagegen/layout/full-deck';
const ownFile = fileURLToPath(import.meta.url);
export const fullPlanDirectory = id => {
  assert(typeof id === 'string' && /^[a-f0-9]{64}$/.test(id), 'invalid-full-deck-plan-hash');
  return fullDirectory + '/plans/' + id;
};

async function planContext(workspace, runId, options) {
  const approval = await validateLayoutCalibrationInWriter(workspace, runId, options);
  const ctx = await context(workspace, runId), rt = await runtime(options);
  const smoke = await readJson(ctx.root, 'imagegen/layout/smoke/layout-smoke-manifest.json');
  const prep = await readJson(ctx.root, 'imagegen/layout/preparation/' + smoke.preparation_hash + '/manifest.json');
  const plan = { schema_version: 1, pipeline_contract: FULL_PAGE_CONTRACT, run_id: runId, scope: 'full-deck-layout-preview',
    calibration_lock_hash: approval.calibration_lock_hash, calibration_manifest_hash: hash(smoke),
    upstream: ctx.upstream, system: prep.plan.system, runtime: rt.fingerprint, canvas: prep.plan.canvas,
    ...(prep.plan.style_direction ? { style_direction: prep.plan.style_direction } : {}),
    page_ids: ctx.document.pages.map(p => p.page_id), calibration_pages: smoke.pages,
    remaining_page_ids: ctx.document.pages.filter(p => !smoke.page_ids.includes(p.page_id)).map(p => p.page_id),
    page_specs: ctx.document.pages.map(p => ({ page_id: p.page_id, page_spec_hash: hash(p) })),
    profile: 'layout-preview', quality: 'low', source_hash: bytesHash(await readBytes(path.dirname(ownFile), path.basename(ownFile))) };
  return { ctx, rt, plan, plan_hash: hash(plan) };
}

async function expectedPage(ctx, rt, plan, planHash, id) {
  const rendered = await renderPage(ctx, ctx.document.pages.find(p => p.page_id === id), plan.system, rt);
  const base = fullPlanDirectory(planHash) + '/content/' + id;
  const files = { content: base + '.svg', structured: base + '-structured.svg', recipe: base + '.json', composite: base + '.png', thumbnail: base + '-thumbnail.png' };
  const buffers = { content: Buffer.from(rendered.svg), structured: Buffer.from(rendered.structuredSvg), composite: rendered.png, thumbnail: rendered.thumbnail };
  const page = { page_id: id, status: 'placeholder', files,
    hashes: { content: bytesHash(buffers.content), structured: bytesHash(buffers.structured), composite: bytesHash(buffers.composite), thumbnail: bytesHash(buffers.thumbnail), recipe: hash(rendered.recipe) },
    issues: rendered.recipe.issues };
  return { rendered, buffers, page };
}

async function validateManifest(c, manifest) {
  assert(manifest.schema_version === 1 && hash(manifest.plan) === c.plan_hash && manifest.layout_approved === false &&
    manifest.provider_executed === false && hash(manifest.pages.map(p => p.page_id)) === hash(c.plan.remaining_page_ids), 'invalid-full-deck-preparation');
  for (const page of manifest.pages) {
    const expected = await expectedPage(c.ctx, c.rt, c.plan, c.plan_hash, page.page_id);
    assert(hash(page) === hash(expected.page), 'full-deck-content-lineage-changed');
    assert(hash(await readJson(c.ctx.root, page.files.recipe)) === hash(expected.rendered.recipe), 'full-deck-recipe-changed');
    for (const [kind, bytes] of Object.entries(expected.buffers))
      assert((await readBytes(c.ctx.root, page.files[kind])).equals(bytes), 'full-deck-content-changed');
  }
}

// Every entry point holds the shared writer; the calibration validator is read-only.
export async function validateFullDeckPlanInWriter(workspace, runId, planHash, options) {
  const key = hash({ workspace, runId, planHash, font: options.font_file, modules: options.node_modules ?? null, fixture: options.fixture === true });
  return reuseFullPlanRead(key, () => readFullDeckPlan(workspace, runId, planHash, options));
}

async function readFullDeckPlan(workspace, runId, planHash, options) {
  const base = fullPlanDirectory(planHash), c = await planContext(workspace, runId, options);
  assert(c.plan_hash === planHash, 'stale-full-deck-plan');
  const state = await readJson(c.ctx.root, fullDirectory + '/state.json');
  const manifest = await readJson(c.ctx.root, base + '/preparation.json');
  assert(state.schema_version === 1 && state.plan_hash === planHash && state.manifest_hash === hash(manifest), 'invalid-full-deck-state');
  await validateManifest(c, manifest);
  return { root: c.ctx.root, plan: c.plan, plan_hash: planHash, manifest, page_ids: c.plan.remaining_page_ids };
}

export async function prepareFullDeck(workspace, runId, options) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    assert(!(await optionalJson(root, 'imagegen/layout/layout-lock.json')), 'layout-already-locked');
    const c = await planContext(workspace, runId, options), base = fullPlanDirectory(c.plan_hash);
    let manifest = await optionalJson(root, base + '/preparation.json');
    const reused = Boolean(manifest);
    if (manifest) await validateManifest(c, manifest);
    else {
      const pages = [];
      for (const id of c.plan.remaining_page_ids) {
        const expected = await expectedPage(c.ctx, c.rt, c.plan, c.plan_hash, id);
        for (const [kind, bytes] of Object.entries(expected.buffers)) await writeBytes(root, expected.page.files[kind], bytes);
        await writeJson(root, expected.page.files.recipe, expected.rendered.recipe);
        pages.push(expected.page);
      }
      manifest = { schema_version: 1, plan: c.plan, pages, provider_executed: false, layout_approved: false };
      await writeJson(root, base + '/preparation.json', manifest);
    }
    await writeJson(root, fullDirectory + '/state.json', { schema_version: 1, plan_hash: c.plan_hash, manifest_hash: hash(manifest) });
    return { status: 'full_deck_prepared', plan_hash: c.plan_hash, reused, page_ids: c.plan.page_ids,
      remaining_page_ids: c.plan.remaining_page_ids, reused_calibration_page_ids: c.plan.calibration_pages.map(p => p.page_id),
      issues: manifest.pages.flatMap(p => p.issues.map(i => p.page_id + ':' + i)), layout_approved: false, provider_requests: 0 };
  });
}

async function main([mode, workspace, runId, fontFile]) {
  assert(['prepare', 'validate'].includes(mode) && workspace && runId && fontFile, 'invalid-full-deck-command');
  const options = { font_file: path.resolve(fontFile), node_modules: process.env.PPT_AGENT_NODE_MODULES };
  if (mode === 'prepare') return prepareFullDeck(workspace, runId, options);
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    const state = await readJson(root, fullDirectory + '/state.json');
    const c = await validateFullDeckPlanInWriter(workspace, runId, state.plan_hash, options);
    return { valid: true, plan_hash: c.plan_hash, page_ids: c.plan.page_ids, layout_approved: false };
  });
}
if (process.argv[1] && path.resolve(process.argv[1]) === ownFile) {
  main(process.argv.slice(2)).then(x => process.stdout.write(JSON.stringify(x, null, 2) + '\n')).catch(e => {
    process.stderr.write(JSON.stringify({ error: failureCode(e) }) + '\n'); process.exitCode = 1;
  });
}
