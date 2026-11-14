import test from 'node:test';
import assert from 'node:assert/strict';
import { hash } from '../skills/_shared/scripts/run-files.mjs';
import { buildRenderModePlan } from '../skills/ppt-imagegen/scripts/final-render-plan.mjs';
import { buildFinalRenderJob } from '../skills/ppt-imagegen/scripts/final-render.mjs';

function inputs() {
  const pageSpecs = [1, 2, 3, 4, 5].map(n => ({ page_id: 'page-' + n, density: 'low', visual_weight: n === 5 ? 'high' : 'medium',
    dataset_ids: [], asset_ids: [], quantitative: false, copy: { title: 'Synthetic', body: 'Exact copy' } }));
  const manifest = { pages: pageSpecs.map(p => ({ page_id: p.page_id, composition_hash: hash(p.page_id), manifest_hash: hash(p) })) };
  const lock = { manifest_hash: hash(manifest) };
  return { pageSpecs, manifest, lock };
}

test('final planning preserves calibration selection and uses full-page generation for every page', () => {
  const c = inputs();
  const plan = buildRenderModePlan(c.manifest, c.lock, hash('source'), c.pageSpecs, ['page-1', 'page-2', 'page-3']);
  assert.deepEqual(plan.calibration_page_ids, ['page-1', 'page-2', 'page-3']);
  assert.equal(plan.pages[4].mode, 'full-slide');
  assert.equal(plan.pages[0].mode, 'full-slide');
  assert.deepEqual(plan.standard_4k, { width: 3840, height: 2160 });
  assert.equal(plan.provider_execution, false);
  assert.equal(plan.final_calibration_approved, false);
  assert.equal(plan.final_image_locked, false);
  assert(plan.blockers_before_execution.includes('final-calibration-and-final-image-approval-required'));
});

test('exact assets, quantitative data and long copy remain authoritative inputs to full-page generation', () => {
  const c = inputs(), ids = ['page-1', 'page-2', 'page-3'];
  for (const change of [{ asset_ids: ['logo'] }, { quantitative: true }, { copy: { title: 'a'.repeat(161) } }]) {
    const specs = structuredClone(c.pageSpecs);
    Object.assign(specs[4], change);
    const plan = buildRenderModePlan(c.manifest, c.lock, hash('source'), specs, ids);
    assert.equal(plan.pages[4].mode, 'full-slide');
    assert.equal(plan.pages[4].page_spec_hash, hash(specs[4]));
  }
  assert.throws(() => buildRenderModePlan(c.manifest, { manifest_hash: hash('wrong') }, hash('source'), c.pageSpecs, ids), /stale-layout-manifest/);
  assert.throws(() => buildRenderModePlan(c.manifest, c.lock, hash('source'), c.pageSpecs, ['page-1', 'page-1', 'page-3']), /final-calibration-page-set-required/);
  assert.throws(() => buildRenderModePlan(c.manifest, c.lock, hash('source'), [], ids), /final-page-specs-required/);
});

test('final render job binds highest quality, locked page provenance and one exact 4K request', async () => {
  const c = inputs();
  const plan = buildRenderModePlan(c.manifest, c.lock, hash('source'), c.pageSpecs, ['page-1', 'page-2', 'page-3']);
  const input = { plan_hash: hash(plan), run_id: 'sample', page_id: 'page-1', attempt_id: 'calibration-1',
    scope: 'calibration', visual_direction: 'Quiet editorial depth with restrained texture', max_cost: 2,
    capability: { model: 'synthetic-final', qualities: ['low', 'highest'], highest_quality: 'highest',
      native_size: '3840x2160', sizes: ['3840x2160'], cost_per_image: 2,
      pricing_ref: 'synthetic-price', evidence_ref: 'synthetic-capability' },
    provider: { base_url: 'https://example.invalid/v1' }, fixture: false };
  const reference = { semantic_prompt: 'Approved copy: ' + c.pageSpecs[0].copy.body, content_manifest: { copy: c.pageSpecs[0].copy }, reference_images: [{path:'imagegen/references/a.png',sha256:hash('reference'),mime_type:'image/png',role:'content-layout-reference'}] };
  const { job, job_hash } = await buildFinalRenderJob(plan, input, reference);
  assert.equal(job.request.quality, 'highest');
  assert.equal(job.request.size, '3840x2160');
  assert.deepEqual(job.standard_dimensions, { width: 3840, height: 2160 });
  assert.deepEqual(job.native_dimensions, { width: 3840, height: 2160 });
  assert.equal(job.request.n, 1);
  assert.equal(job.render_mode, 'full-slide');
  assert.equal(job.page_spec_hash, plan.pages[0].page_spec_hash);
  assert.equal(job.layout_composition_hash, plan.pages[0].layout_composition_hash);
  assert.equal(job.final_image_locked, false);
  assert.equal(job_hash, hash(job));
  assert(job.payload.prompt.includes(c.pageSpecs[0].copy.body));
  assert.equal(job.endpoint, 'https://example.invalid/v1/images/edits');
  assert.equal(job.pipeline_contract, 'full-page-text-v1');
  await assert.rejects(buildFinalRenderJob(plan,input), /full-page-content-and-image-reference-required/);
  await assert.rejects(buildFinalRenderJob(plan, { ...input, capability: { ...input.capability, sizes: ['1024x576'], native_size: '1536x864' } }, reference), /size-unsupported/);
  await assert.rejects(buildFinalRenderJob(plan, { ...input, plan_hash: hash('stale') }), /stale-final-render-plan/);
});
