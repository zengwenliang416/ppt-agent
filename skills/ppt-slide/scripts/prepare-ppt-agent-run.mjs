import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { assert, record, hash, readJson, readBytes, optionalJson, runDirectory, withWriter, failureCode } from '../../_shared/scripts/run-files.mjs';
import { validDecision } from '../../ppt-research/scripts/research.mjs';
import { finalContextInWriter, finalPageBasis } from '../../ppt-imagegen/scripts/final-context.mjs';
import { validateFinalImageLockInWriter } from '../../ppt-imagegen/scripts/final-approval.mjs';
import { withLayoutReadPass } from '../../ppt-imagegen/scripts/layout-read-pass.mjs';
import { presentationTypography, inspectReferenceFont } from '../../_shared/scripts/presentation-typography.mjs';

const ownFile = fileURLToPath(import.meta.url);
const skillRoot = fileURLToPath(new URL('../', import.meta.url));

function buildRun(envelope, target, python) {
  // Pass only the validated envelope on stdin; no shell or user-supplied code.
  const code = 'import json,sys;sys.path.insert(0,sys.argv[1]);from ppt_agent_prepare import build_prepared_run;build_prepared_run(sys.argv[2],json.load(sys.stdin))';
  return new Promise((resolve, reject) => {
    const child = spawn(python, ['-B', '-c', code, path.join(skillRoot, 'cli/editppt/runtime'), target], { stdio: ['pipe', 'ignore', 'pipe'] });
    let error = '';
    child.stderr.on('data', b => { error = (error + b.toString()).slice(-4000); });
    child.on('error', () => reject(new Error('editable-python-runtime-required')));
    child.stdin.on('error', () => {});
    child.on('close', status => status === 0 ? resolve() : reject(new Error(
      error.includes('editable-run-already-exists') ? 'editable-run-already-exists' : 'editable-state-build-failed')));
    child.stdin.end(JSON.stringify(envelope));
  });
}

// Caller holds the shared Run writer and starts a fresh layout read pass.
export async function editableEnvelopeInWriter(workspace, runId, options = {}) {
  const root = await runDirectory(workspace, runId);
    const finalLock = await readJson(root, 'imagegen/final/final-image-lock.json');
    assert(record(finalLock) && finalLock.run_id === runId && finalLock.final_image_locked === true &&
      validDecision(finalLock.decision, 'final-image') && finalLock.decision.approve_final_image === true,
      'final-image-lock-approval-required');
    const plan = await readJson(root, 'imagegen/final/render-mode-plan.json');
    assert(plan.pipeline_contract === 'full-page-text-v1', 'editable-full-page-image-contract-required');
    const ctx = await finalContextInWriter(workspace, runId, plan, options);
    const validated = await validateFinalImageLockInWriter(ctx, options);
    const pages = [];
    for (const selected of validated.lock.pages) {
      const basis = await finalPageBasis(ctx, selected.page_id);
      const composition = await readJson(root, selected.composition_manifest);
      assert(composition.pipeline_contract === 'full-page-text-v1', 'editable-full-page-image-contract-required');
      const pictures = [];
      for (const picture of basis.recipe.structured_scene.pictures ?? []) {
        // readBytes enforces Run containment and rejects symlink traversal.
        await readBytes(root, picture.source_file);
        pictures.push({ ...picture, source: path.join(root, picture.source_file) });
      }
      pages.push({ page_id: selected.page_id, pipeline_contract: 'full-page-text-v1', source: path.join(root, selected.standard_image),
        source_hash: selected.standard_image_hash, page_spec: basis.spec,
        composition_recipe: basis.composition.recipe, selected_version: selected,
        render_contract: { schema_version: 1, canvas: basis.recipe.canvas,
          source_display: basis.recipe.source_display ?? 'show', typography: presentationTypography(basis.system),
          text_layers: composition.content, colors: basis.system.colors,
          structured_objects: basis.composition.recipe.structured_objects,
          structured_scene: basis.recipe.structured_scene,
          evidence_scene: basis.recipe.evidence_scene ?? basis.recipe.structured_scene,
          source_evidence: basis.recipe.source_evidence ?? [],
          structured_layer_hash: basis.composition.recipe.structured_layer_hash,
          dataset_ids: basis.recipe.dataset_ids, asset_ids: basis.recipe.asset_ids },
        pictures,
        reference_font_report: await inspectReferenceFont(options.font_file, basis.system.font_family, basis.system),
        font: { family: basis.system.font_family, sizes: basis.system.font_sizes, path: options.font_file,
          hash: validated.lock.configuration.font_hash, role: 'layout-reference-only' } });
    }
    const provenance = await readJson(skillRoot, 'source-provenance.json');
    const envelope = { run_id: runId, pages, provenance,
      upstream_lock_hashes: { final_image_lock: validated.final_image_lock_hash,
        layout_lock: plan.layout_lock_hash, render_plan: hash(plan) } };
    return envelope;
}

export async function prepareEditableRun(workspace, runId, options = {}) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, () => withLayoutReadPass(async () => {
    assert(!(await optionalJson(root, 'editable-ppt/editable-ppt-lock.json')), 'editable-ppt-already-locked');
    const envelope = await editableEnvelopeInWriter(workspace, runId, options);
    const target = path.join(root, 'editable-ppt');
    await buildRun(envelope, target, options.python ?? process.env.PPT_AGENT_PYTHON ?? 'python3');
    return { status: 'editable_run_prepared', run_dir: target, page_count: envelope.pages.length,
      final_image_lock_hash: envelope.upstream_lock_hashes.final_image_lock, provider_requests: 0, editable_ppt_locked: false };
  }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === ownFile) {
  const [workspace, runId, fontFile] = process.argv.slice(2);
  Promise.resolve().then(() => {
    assert(workspace && runId && fontFile, 'editable-workspace-run-font-required');
    return prepareEditableRun(workspace, runId, { font_file: path.resolve(fontFile), node_modules: process.env.PPT_AGENT_NODE_MODULES });
  }).then(value => process.stdout.write(JSON.stringify(value) + '\n')).catch(error => {
    process.stderr.write(JSON.stringify({ error: failureCode(error) }) + '\n');
    process.exitCode = 1;
  });
}
