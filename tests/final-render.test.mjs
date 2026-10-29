import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { hash } from '../skills/_shared/scripts/run-files.mjs';
import { layoutFixture } from './fixtures/layout.mjs';
import { lockedFinalFixture, decision, checks } from './fixtures/final.mjs';
import { planFinalRender, executeFinalRender, recordFinalCalibrationApproval, recordFinalImageLock, validateFinalImageLock, finalDeckChecks } from '../skills/ppt-imagegen/scripts/final-render.mjs';
import { composeFinalPage } from '../skills/ppt-imagegen/scripts/final-compose.mjs';
import { finalPageChecks } from '../skills/ppt-imagegen/scripts/final-approval.mjs';
import { buildFinalReview } from '../skills/ppt-imagegen/scripts/final-review.mjs';
import { prepareEditableRun } from '../skills/ppt-slide/scripts/prepare-ppt-agent-run.mjs';
import { editableDeck } from '../skills/ppt-slide/scripts/editable-deck.mjs';
import { inspectCheckpoint } from '../skills/ppt/scripts/checkpoint.mjs';
import { deliver } from '../skills/ppt/scripts/delivery.mjs';
import { deliveryCommand } from '../skills/_shared/scripts/deliver-deck.mjs';
import { workbenchSnapshot } from '../skills/ppt/scripts/workbench-model.mjs';
import { buildRunWorkbench } from '../skills/ppt/scripts/workbench.mjs';
import { canvasReview, approveCanvasReview } from '../skills/ppt/scripts/canvas-review.mjs';
async function nativeApprove(c,stage,options=c.options){const v=await canvasReview(c.workspace,c.runId,stage,options);assert(v.can_approve,JSON.stringify(v.blockers));return (await approveCanvasReview(c.workspace,c.runId,{stage,content_hash:v.content_hash,decision:'approve',checks:Object.fromEntries(v.checks.map(c=>[c.id,true])),accepted:v.accept.map(g=>g.id),choice:null,note:''},options)).result;}

const integration = { skip: !process.env.PPT_AGENT_TEST_FONT || !process.env.PPT_AGENT_NODE_MODULES ? 'Explicit font and Sharp required' : false };
const read = async (c, file) => JSON.parse(await fs.readFile(path.join(c.root, file), 'utf8'));
const write = async (c, file, value) => fs.writeFile(path.join(c.root, file), JSON.stringify(value));
test('final execution refuses fabricated plans before transport', async t => {
  const c = await layoutFixture(t);
  let calls = 0; t.mock.method(globalThis, 'fetch', () => { calls++; throw new Error('unexpected-network'); });
  await assert.rejects(planFinalRender(c.workspace, c.runId, {}, {}, {}));
  await assert.rejects(executeFinalRender(c.workspace, c.runId, {}, {}, {}, {}));
  assert.equal(calls, 0);
});

test('locked layout to final composition, calibration and image lock with pixel revalidation', integration, async t => {
  const c = await lockedFinalFixture(t), plan = c.plan;
  let calls = 0, mutation = null;
  const native = await c.sharp({ create: { width: 1536, height: 864, channels: 3, background: '#517d78' } }).png().toBuffer();
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert(['https://example.invalid/v1/images/generations', 'http://127.0.0.1:9999/v1/images/generations'].includes(url));
    const payload = JSON.parse(init.body);
    assert.equal(payload.quality, 'high'); assert.equal(payload.size, '1536x864');
    assert.match(payload.prompt, /Locked geometry/);
    calls++;
    if (mutation) await mutation();
    return new Response(JSON.stringify({ data: [{ b64_json: native.toString('base64') }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  const input = id => ({ plan_hash: hash(plan), page_id: id, attempt_id: 'initial',
    scope: plan.calibration_page_ids.includes(id) ? 'calibration' : 'batch', visual_direction: 'Quiet editorial depth',
    max_cost: 1, capability: { model: 'synthetic-final', qualities: ['low', 'high'], highest_quality: 'high',
      native_size: '1536x864', sizes: ['1536x864'], cost_per_image: 1, pricing_ref: 'synthetic-price', evidence_ref: 'synthetic-capability' },
    provider: { base_url: 'https://example.invalid/v1' } });
  const compositions = {}, jobs = {};
  const render = async id => {
    const request = input(id);
    const planned = await planFinalRender(c.workspace, c.runId, plan, request, c.options);
    const approve = decision('final-render-execution', { job_hash: planned.job_hash, max_requests: 1,
      max_cost: 1, data_scope: 'visual-prompt-only-no-attachments' });
    jobs[id] = { request, approve };
    const result = await executeFinalRender(c.workspace, c.runId, plan, request, approve, c.options);
    assert.equal(result.receipt.native_4k_verified, false);
    assert.equal(result.receipt.upscaled_4k, true);
    assert.deepEqual(await fs.readFile(path.join(path.dirname(result.image), 'original-image.bin')), native);
    assert.equal((await executeFinalRender(c.workspace, c.runId, plan, request, approve, c.options)).reused, true);
    compositions[id] = await composeFinalPage(c.workspace, c.runId, plan, result.job_hash, c.options);
    const meta = await c.sharp(compositions[id].image).metadata();
    assert.equal(meta.width, 3840); assert.equal(meta.height, 2160);
    assert(compositions[id].content.some(l => l.id === 'citations'));
    assert.notEqual(compositions[id].hashes.composite, result.receipt.image_hash);
    return compositions[id];
  };
  const remaining = plan.pages.map(p => p.page_id).filter(id => !plan.calibration_page_ids.includes(id));
  await assert.rejects(planFinalRender(c.workspace, c.runId, plan, input(remaining[0]), c.options), /calibration-approval-required/);
  const first = plan.calibration_page_ids[0];
  const interrupted = { ...input(first), attempt_id: 'changed-in-flight' };
  const before = await planFinalRender(c.workspace, c.runId, plan, interrupted, c.options);
  const authorize = p => decision('final-render-execution', { job_hash: p.job_hash, max_requests: 1, max_cost: 1, data_scope: 'visual-prompt-only-no-attachments' });
  mutation = () => write(c, 'imagegen/final/render-mode-plan.json', { ...plan, target_quality: 'changed' });
  await assert.rejects(executeFinalRender(c.workspace, c.runId, plan, interrupted, authorize(before), c.options), /invalid-final-render-plan/);
  mutation = null;
  await write(c, 'imagegen/final/render-mode-plan.json', plan);
  await assert.rejects(executeFinalRender(c.workspace, c.runId, plan, interrupted, authorize(before), c.options), /no-auto-retry/);
  const mockOptions = { ...c.options, fixture: true };
  const mockInput = { ...input(first), attempt_id: 'fixture', provider: { base_url: 'http://127.0.0.1:9999/v1' } };
  const mockPlan = await planFinalRender(c.workspace, c.runId, plan, mockInput, mockOptions);
  const mockResult = await executeFinalRender(c.workspace, c.runId, plan, mockInput, authorize(mockPlan), mockOptions);
  await composeFinalPage(c.workspace, c.runId, plan, mockResult.job_hash, mockOptions);
  await assert.rejects(recordFinalCalibrationApproval(c.workspace, c.runId, plan, {}, c.options), /synthetic-final-not-approvable/);
  for (const id of plan.calibration_page_ids) await render(id);
  const approvalFor = (scope, ids, extra) => decision(scope, { plan_hash: hash(plan),
    selected_versions: Object.fromEntries(ids.map(id => [id, compositions[id].composition_hash])),
    page_checks: Object.fromEntries(ids.map(id => [id, checks(finalPageChecks)])), ...extra });
  const cal = approvalFor('final-calibration', plan.calibration_page_ids, { approve_final_calibration: true });
  await assert.rejects(recordFinalCalibrationApproval(c.workspace, c.runId, plan, { ...cal, page_checks: {} }, c.options), /page-checks/);
  const lockedCal = await nativeApprove(c,'final');
  assert.equal(lockedCal.pages.length, 3);
  assert.equal((await inspectCheckpoint(c.workspace, c.runId)).next_step, 'validate-final-calibration');
  assert.equal((await recordFinalCalibrationApproval(c.workspace, c.runId, plan, (await read(c,'imagegen/final/final-calibration-approval.json')).decision, c.options)).calibration_lock_hash, lockedCal.calibration_lock_hash);
  const changed = input(remaining[0]); changed.capability.model = 'different-model';
  await assert.rejects(planFinalRender(c.workspace, c.runId, plan, changed, c.options), /configuration-changed/);
  await assert.rejects(composeFinalPage(c.workspace, c.runId, plan, compositions[plan.calibration_page_ids[0]].basis.job_hash, c.options), /calibration-already-approved/);
  for (const id of remaining) await render(id);
  const ids = plan.pages.map(p => p.page_id);
  const final = approvalFor('final-image', ids, { approve_final_image: true,
    calibration_lock_hash: lockedCal.calibration_lock_hash, deck_checks: checks(finalDeckChecks) });
  const locked = await nativeApprove(c,'final');
  assert.equal(locked.page_count, 5);
  assert.equal((await inspectCheckpoint(c.workspace, c.runId)).next_step, 'validate-final-image-lock');
  const validated = await validateFinalImageLock(c.workspace, c.runId, plan, c.options);
  assert.equal(validated.valid, true);
  assert.equal(validated.lock.pages[0].standard_image, compositions[ids[0]].files.composite);
  assert.equal(calls, 7);
  const review = await buildFinalReview(c.workspace, c.runId, plan, c.options);
  assert.equal(review.composed_count, 5); assert.equal(review.final_image_locked, true);
  assert.match(await fs.readFile(review.review, 'utf8'), /compositions\//);
  if (process.env.PPT_AGENT_PYTHON) {
    const prepared = await prepareEditableRun(c.workspace, c.runId, { ...c.options, python: process.env.PPT_AGENT_PYTHON });
    assert.equal(prepared.page_count, 5);
    assert.deepEqual(await fs.readFile(path.join(prepared.run_dir, 'pages', ids[0], 'source.png')),
      await fs.readFile(compositions[ids[0]].image));
    const ledger = await read(c, 'editable-ppt/page_jobs.json');
    assert(ledger.pages.every(p => p.status === 'pending'));
    const request = await read(c, 'editable-ppt/pages/' + ids[0] + '/page_request.json');
    assert.equal(request.approved_assets.length, 1);
    assert.equal(request.font_decision.family, 'Arial Unicode MS');
    assert.deepEqual(request.render_contract.text_layers, compositions[ids[0]].content);
    assert.equal(request.render_contract.plates.length, request.render_contract.text_layers.length);
    const execute = promisify(execFile);
    const cli = fileURLToPath(new URL('../skills/ppt-slide/cli/editppt/cli.py', import.meta.url));
    const prompt = path.join(prepared.run_dir, 'pages', ids[0], 'synthetic-worker.md');
    await fs.writeFile(prompt, 'Synthetic integration dispatch, not a real worker or human approval.');
    await execute(process.env.PPT_AGENT_PYTHON, ['-B', cli, 'run', 'dispatch', prepared.run_dir,
      '--page', ids[0], '--agent-id', 'synthetic-bridge', '--prompt-file', prompt]);
    const built = await execute(process.env.PPT_AGENT_PYTHON, ['-B', cli, 'page', 'reconstruct', prepared.run_dir,
      '--page', ids[0], '--agent-id', 'synthetic-bridge']);
    assert.equal(JSON.parse(built.stdout).structural_passed, true);
    assert.equal(JSON.parse(built.stdout).passed, false);
    const manifest = await read(c, 'editable-ppt/pages/' + ids[0] + '/manifest.json');
    assert.deepEqual(manifest.text_boxes.map(t => t.text), compositions[ids[0]].content.map(l => l.text));
    assert(manifest.text_boxes.every(t => t.fit_text === false));
    await assert.rejects(prepareEditableRun(c.workspace, c.runId, { ...c.options, python: process.env.PPT_AGENT_PYTHON }), /already-exists/);
    if (process.env.PPT_AGENT_TEST_OFFICE_RENDER === '1') {
      const runCli = async args => JSON.parse((await execute(process.env.PPT_AGENT_PYTHON, ['-B', cli, ...args], { timeout: 180000 })).stdout);
      for (const id of ids) {
        if (id !== ids[0]) {
          const workerPrompt = path.join(prepared.run_dir, 'pages', id, 'synthetic-worker.md');
          await fs.writeFile(workerPrompt, 'Synthetic multi-page regression worker, not a real approval.');
          await execute(process.env.PPT_AGENT_PYTHON, ['-B', cli, 'run', 'dispatch', prepared.run_dir,
            '--page', id, '--agent-id', 'synthetic-bridge', '--prompt-file', workerPrompt]);
          await runCli(['page', 'reconstruct', prepared.run_dir, '--page', id, '--agent-id', 'synthetic-bridge']);
        }
        const rendered = await runCli(['page', 'render', prepared.run_dir, '--page', id, '--agent-id', 'synthetic-bridge']);
        assert.deepEqual(rendered.issues, [], id);
        const review = await runCli(['page', 'review', prepared.run_dir, '--page', id]);
        const decisionPath = path.join(c.root, 'synthetic-page-approval.json');
        await fs.writeFile(decisionPath, JSON.stringify(decision('editable-page', { approve_editable_page: true,
          page_id: id, render_id: review.render_id, review_hash: review.review_hash,
          checks: checks(review.required_checks), accept_powerpoint_unverified: true })));
        if(id===ids[0])await nativeApprove(c,'editable:'+id,{...c.options,python:process.env.PPT_AGENT_PYTHON});
        else await runCli(['page', 'approve', prepared.run_dir, '--page', id, '--decision', decisionPath]);
        await runCli(['run', 'record', prepared.run_dir, '--page', id, '--agent-id', 'synthetic-bridge']);
      }
      const options = { ...c.options, python: process.env.PPT_AGENT_PYTHON };
      const whole = await editableDeck(c.workspace, c.runId, 'finalize', null, options);
      assert.deepEqual(whole.issues, []);
      assert.equal(whole.editable_ppt_locked, false);
      assert.equal((await inspectCheckpoint(c.workspace, c.runId)).next_step, 'review-editable-ppt');
      const approve = decision('editable-deck', { approve_editable_deck: true, deck_id: whole.deck_id,
        deck_hash: whole.deck_hash, review_hash: whole.review_hash, checks: checks(whole.required_checks), accept_powerpoint_unverified: true });
      const complete = await nativeApprove(c,'editable',options);
      assert.equal(complete.editable_ppt_locked, true);
      assert.equal((await editableDeck(c.workspace, c.runId, 'validate', null, options)).valid, true);
      assert.equal((await inspectCheckpoint(c.workspace, c.runId)).next_step, 'validate-editable-ppt-lock');
      // Synthetic decisions test the gates, not real user acceptance.
      const deliveryInput = { title: 'Five-page delivery fixture', request_ref: 'synthetic delivery request', pdf: true, images_4k: true };
      const pack = await deliver(c.workspace, c.runId, 'build', deliveryInput, null, options);
      assert.equal(pack.technical_ready, true); assert.equal(pack.delivery_locked, false);
      assert.equal(pack.provider_requests, 0);
      assert.equal((await inspectCheckpoint(c.workspace, c.runId)).next_step, 'review-delivery-package');
      assert.deepEqual(await fs.readFile(path.join(pack.output, 'deck.editable.pptx')), await fs.readFile(whole.output));
      assert.deepEqual(await fs.readFile(path.join(pack.output, '4k-images', ids[0] + '.png')), await fs.readFile(compositions[ids[0]].image));
      const deliveryManifest = await read(c, 'output/delivery-manifest.json');
      const canvas = await workbenchSnapshot(c.workspace, c.runId);
      assert.equal(canvas.model.previews.layout.length, ids.length);
      assert.equal(canvas.model.previews.final.length, ids.length);
      assert.equal(canvas.model.previews.editable.length, ids.length);
      assert(canvas.model.deliverables.some(f => f.kind === 'PPTX'));
      await buildRunWorkbench(c.workspace, c.runId);
      assert.equal(deliveryManifest.pdf.converter, 'LibreOffice Impress');
      assert.equal((await deliveryCommand(['--run-dir', c.root, '--font-file', options.font_file, '--action', 'review'])).package_hash, pack.package_hash);
      await assert.rejects(deliver(c.workspace, c.runId, 'validate', null, null, options), /explicit-delivery-acceptance-required/);
      await assert.rejects(deliver(c.workspace, c.runId, 'approve', null,
        decision('delivery', { accept_delivery: true, package_hash: '0'.repeat(64) }), options), /explicit-current-delivery-acceptance/);
      const accepted = await nativeApprove(c,'delivery',options);
      assert.equal(accepted.delivery_locked, true);
      assert.equal((await deliver(c.workspace, c.runId, 'validate', null, null, options)).delivery_locked, true);
      assert.equal((await inspectCheckpoint(c.workspace, c.runId)).next_step, 'validate-delivery-lock');
      await assert.rejects(deliver(c.workspace, c.runId, 'build', { ...deliveryInput, title: 'Changed' }, null, options), /accepted-delivery-reopen-required/);
      const previewPath = path.join(pack.output, 'previews', ids[0] + '.png'), previewBytes = await fs.readFile(previewPath);
      await fs.writeFile(previewPath, 'corrupt');
      await assert.rejects(deliver(c.workspace, c.runId, 'validate', null, null, options), /delivery-files-changed-or-unmanaged/);
      await fs.writeFile(previewPath, previewBytes);
    }
  }
  await assert.rejects(planFinalRender(c.workspace, c.runId, plan, { ...input(remaining[0]), attempt_id: 'again' }, c.options), /already-locked/);
  const image = compositions[remaining[0]].image, bytes = await fs.readFile(image);
  await fs.writeFile(image, 'corrupt');
  await assert.rejects(validateFinalImageLock(c.workspace, c.runId, plan, c.options), /pixels-changed/);
  if (process.env.PPT_AGENT_TEST_OFFICE_RENDER === '1' && process.env.PPT_AGENT_PYTHON)
    await assert.rejects(editableDeck(c.workspace, c.runId, 'validate', null, c.options), /pixels-changed/);
  if (process.env.PPT_AGENT_TEST_OFFICE_RENDER === '1' && process.env.PPT_AGENT_PYTHON)
    await assert.rejects(deliver(c.workspace, c.runId, 'validate', null, null, c.options), /pixels-changed/);
  await fs.writeFile(image, bytes);
  const file = 'imagegen/final/final-image-lock.json', saved = await read(c, file);
  await write(c, file, { ...saved, decision: { ...saved.decision, page_checks: {} } });
  await assert.rejects(validateFinalImageLock(c.workspace, c.runId, plan, c.options), /page-checks/);
  await write(c, file, saved);
  assert.equal(calls, 7);
});
