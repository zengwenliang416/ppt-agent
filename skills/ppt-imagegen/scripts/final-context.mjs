import path from 'node:path';
import { assert, hash, readJson, readBytes, runDirectory } from '../../_shared/scripts/run-files.mjs';
import { validateFinalRenderPlanInWriter } from './final-render-plan.mjs';
import { bytesHash } from './images-provider.mjs';

export async function finalContextInWriter(workspace, runId, suppliedPlan, options) {
  // A locked layout is never a fixture. Final transport mode must not change
  // how the already-approved low-quality jobs are revalidated.
  const valid = await validateFinalRenderPlanInWriter(workspace, runId, { ...options, fixture: false });
  const root = await runDirectory(workspace, runId);
  const plan = await readJson(root, 'imagegen/final/render-mode-plan.json');
  assert(hash(suppliedPlan) === valid.plan_hash && hash(plan) === valid.plan_hash, 'stale-final-render-plan');
  const specs = await readJson(root, 'narrative/page-specs.json');
  return { root, plan, specs: specs.pages, workspace, runId };
}

export async function finalPageBasis(ctx, pageId) {
  const page = ctx.plan.pages.find(p => p.page_id === pageId);
  assert(page, 'final-page-not-in-plan');
  const folder = 'imagegen/layout/compositions/' + page.layout_composition_hash;
  const composition = await readJson(ctx.root, folder + '/manifest.json');
  assert(hash(composition) === page.layout_manifest_hash, 'final-layout-manifest-changed');
  const preparation = await readJson(ctx.root, 'imagegen/layout/preparation/' + composition.basis.preparation_hash + '/manifest.json')
    .catch(async e => {
      if (e.code !== 'ENOENT' || !composition.input.visual_input.deck_plan_hash) throw e;
      return readJson(ctx.root, 'imagegen/layout/full-deck/plans/' + composition.input.visual_input.deck_plan_hash + '/preparation.json');
    });
  const source = preparation.pages.find(p => p.page_id === pageId);
  assert(source, 'final-source-recipe-required');
  const recipe = await readJson(ctx.root, source.files.recipe);
  const spec = ctx.specs.find(p => p.page_id === pageId);
  assert(hash(spec) === page.page_spec_hash && hash(recipe) === composition.basis.source_recipe_hash &&
    hash(recipe.copy) === hash(spec.copy), 'final-copy-or-recipe-changed');
  assert(!spec.quantitative && !spec.dataset_ids.length && !spec.asset_ids.length, 'final-data-assets-renderer-required');
  return { page, composition, recipe, system: preparation.plan.system, style_direction: preparation.plan.style_direction ?? null, spec, folder };
}

export async function fontHash(options) {
  return bytesHash(await readBytes(path.dirname(options.font_file), path.basename(options.font_file), 64 * 1024 * 1024));
}
