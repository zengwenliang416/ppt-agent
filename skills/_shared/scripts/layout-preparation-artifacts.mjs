import crypto from 'node:crypto';
import { assert, hash, optionalJson, readJson, readBytes } from './run-files.mjs';

const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const sha = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

// Read a saved preparation for display, including when its runtime has become
// stale. This proves recorded artifact integrity only; the stage validator still
// owns current dependencies and approval eligibility.
export async function readLayoutPreparationArtifacts(root, { full = false } = {}) {
  const stateFile = full ? 'imagegen/layout/full-deck/state.json' : 'imagegen/layout/layout-workflow-state.json';
  const state = await optionalJson(root, stateFile);
  const basis = { [stateFile]: hash(state) };
  if (!state) return { state: null, pages: [], basis };
  assert(state.schema_version === 1 && sha(state.plan_hash) && sha(state.manifest_hash), 'invalid-layout-state');
  const base = full ? 'imagegen/layout/full-deck/plans/' + state.plan_hash : 'imagegen/layout/preparation/' + state.plan_hash;
  const file = base + (full ? '/preparation.json' : '/manifest.json');
  const manifest = await readJson(root, file);
  assert(hash(manifest) === state.manifest_hash && hash(manifest.plan) === state.plan_hash &&
    manifest.schema_version === 1 && manifest.provider_executed === false && manifest.layout_approved === false, 'layout-manifest-changed');
  basis[file] = hash(manifest);
  const ids = full ? manifest.plan.remaining_page_ids : manifest.plan.calibration.page_ids;
  assert(hash(manifest.pages.map(p => p.page_id)) === hash(ids), 'invalid-calibration-page-set');
  const pages = [];
  for (const page of manifest.pages) {
    assert(['placeholder', 'failed'].includes(page.status) && /^[a-z0-9][a-z0-9-]{0,79}$/.test(page.page_id), 'invalid-preparation-status');
    if (page.status === 'failed') {
      assert(typeof page.error === 'string', 'missing-page-failure');
      pages.push({ page_id: page.page_id, status: 'failed', issues: [page.error] });
      continue;
    }
    const id = page.page_id;
    const expected = full ? {
      content: base + '/content/' + id + '.svg', structured: base + '/content/' + id + '-structured.svg',
      recipe: base + '/content/' + id + '.json', composite: base + '/content/' + id + '.png', thumbnail: base + '/content/' + id + '-thumbnail.png',
    } : {
      content: base + '/content-layers/' + id + '.svg', structured: base + '/structured-layers/' + id + '.svg',
      recipe: base + '/recipes/' + id + '.json', composite: base + '/composites/' + id + '.png', thumbnail: base + '/thumbnails/' + id + '.png',
    };
    assert(hash(page.files) === hash(expected), 'invalid-layout-artifact-path');
    const recipe = await readJson(root, page.files.recipe);
    assert(hash(recipe) === page.hashes.recipe && recipe.page_id === id && recipe.visual_layer.status === 'placeholder' &&
      hash(recipe.runtime) === hash(manifest.plan.runtime) && hash(recipe.issues) === hash(page.issues) &&
      page.issues.includes('visual-layer-placeholder'), 'layout-recipe-changed');
    basis[page.files.recipe] = hash(recipe);
    for (const kind of ['content', 'structured', 'composite', 'thumbnail']) {
      const actual = digest(await readBytes(root, page.files[kind], 64 * 1024 * 1024));
      assert(actual === page.hashes[kind], 'layout-artifact-changed');
      basis[page.files[kind]] = actual;
    }
    pages.push({ page_id: id, status: 'placeholder', image: page.files.composite,
      image_hash: page.hashes.composite, recipe_hash: page.hashes.recipe,
      ...(recipe.reference_font ? { reference_font: recipe.reference_font } : {}),
      source_evidence: recipe.source_evidence ?? [], issues: page.issues });
  }
  return { state, manifest, pages, basis };
}
