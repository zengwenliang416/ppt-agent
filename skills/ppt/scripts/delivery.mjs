import { assertNoCanvasRejections } from '../../_shared/scripts/workbench-feedback.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { assert, hash, readJson, optionalJson, readBytes, writeJson, runDirectory, withWriter, failureCode, rejectCredentials } from '../../_shared/scripts/run-files.mjs';
import { validDecision } from '../../ppt-research/scripts/research.mjs';
import { editableDeckInWriter } from '../../ppt-slide/scripts/editable-deck.mjs';
import { digest, publicText, normalizeDeliveryRequest, packageContent, packageManifest, validatePackage, stagePackage, publishPackage, recoverPublication, validatePublication } from './delivery-package.mjs';

const directory = path.dirname(fileURLToPath(import.meta.url));
const lockFile = 'delivery/delivery-lock.json';
const requestFile = 'delivery/delivery-request.json';

async function exists(file) { try { await fs.lstat(file); return true; } catch (e) { if (e.code === 'ENOENT') return false; throw e; } }

async function sourceContext(workspace, runId, options) {
  const root = await runDirectory(workspace, runId);
  const result = await editableDeckInWriter(workspace, runId, 'validate', null, options);
  assert(result.valid && result.editable_ppt_locked, 'validated-editable-lock-required');
  const lock = await readJson(root, 'editable-ppt/editable-ppt-lock.json');
  const prefix = 'editable-ppt/final/versions/' + lock.deck_id;
  const receipt = await readJson(root, prefix + '/receipt.json');
  const finalLock = await readJson(root, 'imagegen/final/final-image-lock.json');
  const load = async (file, expected) => {
    const bytes = await readBytes(root, file, 128 * 1024 * 1024);
    assert(digest(bytes) === expected, 'delivery-source-hash-mismatch');
    return bytes;
  };
  const pages = [];
  for (const page of lock.basis.pages) {
    const request = await readJson(root, 'editable-ppt/pages/' + page.page_id + '/page_request.json');
    const spec = request.structured_content;
    publicText({ copy: spec.copy, speaker: spec.speaker, rendered_text: request.render_contract.text_layers.map(layer => layer.text) });
    const selected = finalLock.pages.find(p => p.page_id === page.page_id);
    assert(selected, 'delivery-final-page-missing');
    // Flow 07 has revalidated this exact manifest against the live request,
    // including full source mappings in the native speaker notes.
    const manifest = await readJson(root, 'editable-ppt/pages/' + page.page_id + '/manifest.json');
    const notes = manifest.speaker_notes;
    assert(typeof notes === 'string', 'delivery-speaker-notes-required');
    assert(digest(Buffer.from(notes)) === page.notes_hash, 'delivery-notes-mapping-mismatch');
    const imageExport = receipt.image_exports?.find(p => p.page_id === page.page_id);
    assert(imageExport && imageExport.lineage === 'editable-pptx-to-office-pdf-to-poppler-png' &&
      imageExport.pptx_sha256 === lock.output_hash &&
      imageExport.pdf_sha256 === receipt.files['deck.pdf'] &&
      imageExport.file === 'pages/' + page.page_id + '/render-4k.png' &&
      imageExport.output_sha256 === receipt.files[imageExport.file], 'delivery-editable-4k-lineage-required');
    pages.push({ page_id: page.page_id, title: spec.copy.title, speaker: spec.speaker, notes,
      preview: await load(prefix + '/pages/' + page.page_id + '/render.png', receipt.files['pages/' + page.page_id + '/render.png']),
      image_4k: await load(prefix + '/' + imageExport.file, imageExport.output_sha256),
      image_provenance: { ...imageExport, source: prefix + '/' + imageExport.file,
        lineage: 'approved-editable-pptx-to-office-pdf-to-poppler-png', approved_editable_lock_hash: result.lock_hash } });
  }
  const code = {};
  for (const file of ['delivery.mjs', 'delivery-package.mjs', 'delivery-view.mjs']) code[file] = digest(await readBytes(directory, file));
  code.entrypoint = digest(await readBytes(path.resolve(directory, '../../_shared/scripts'), 'deliver-deck.mjs'));
  return { root, run_id: runId, pages, upstream: { editable_lock_hash: result.lock_hash,
      editable_lock_file_hash: digest(await readBytes(root, 'editable-ppt/editable-ppt-lock.json')),
      final_image_lock_hash: hash(finalLock), ...lock.basis.upstream_lock_hashes },
    runtime_hash: hash({ code, node: process.version, platform: process.platform }),
    pptx: await load('editable-ppt/' + lock.output, lock.output_hash),
    pdf: await load(prefix + '/deck.pdf', receipt.files['deck.pdf']),
    pdf_provenance: { converter: 'LibreOffice Impress', version: receipt.basis.renderer.tools.soffice.version,
      platform: process.platform, command_profile: 'impress_pdf_Export', lineage: 'reuse-flow07-validated-export-from-exact-pptx',
      input_hash: lock.output_hash, output_hash: receipt.files['deck.pdf'], page_count: pages.length,
      powerpoint_verified: false } };
}

async function requestRecord(root, source, input) {
  const request = normalizeDeliveryRequest(input);
  const identity = { request, upstream: source.upstream, runtime_hash: source.runtime_hash };
  const key = hash(identity), file = 'delivery/requests/' + key + '.json';
  let record = await optionalJson(root, file);
  if (record) assert(hash({ request: record.request, upstream: record.upstream, runtime_hash: record.runtime_hash }) === key && record.run_id === source.run_id && typeof record.created_at === 'string', 'delivery-request-history-changed');
  else {
    record = { schema_version: 1, run_id: source.run_id, request_hash: key, created_at: new Date().toISOString(), ...identity };
    await writeJson(root, file, record);
  }
  return record;
}

function acceptedLock(manifest, decision) {
  rejectCredentials(decision);
  assert(validDecision(decision, 'delivery') && decision.accept_delivery === true && decision.package_hash === hash(manifest), 'explicit-current-delivery-acceptance-required');
  return { schema_version: 1, run_id: manifest.run_id, delivery_locked: true, package_hash: hash(manifest),
    request_hash: hash(manifest.request), manifest: 'output/delivery-manifest.json', output: 'output',
    upstream: manifest.upstream, files: manifest.files, requested_formats_satisfied: true, issue_count: 0, decision };
}

async function validateAcceptance(root, manifest) {
  const actual = await readJson(root, lockFile), expected = acceptedLock(manifest, actual.decision);
  assert(hash(actual) === hash(expected) && hash(await readJson(root, 'delivery/approvals/' + hash(expected) + '.json')) === hash(expected), 'delivery-lock-history-changed');
  return expected;
}

export async function deliver(workspace, runId, action, input = null, decision = null, options = {}) {
  assert(['build', 'review', 'approve', 'validate', 'recover'].includes(action), 'invalid-delivery-action');
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    if(action==='approve')await assertNoCanvasRejections(root);
    let staging = null;
    try {
      const source = await sourceContext(workspace, runId, options);
      const journal = await optionalJson(root, 'delivery/publication.json');
      if (journal) validatePublication(journal);
      assert(!journal || journal.status === 'complete' || action === 'recover', 'delivery-publication-recovery-required');
      const existingLock = await optionalJson(root, lockFile);
      const record = action === 'build' ? await requestRecord(root, source, input) : await readJson(root, requestFile);
      assert(record.run_id === runId && /^[a-f0-9]{64}$/.test(record.request_hash) &&
        hash({ request: record.request, upstream: source.upstream, runtime_hash: source.runtime_hash }) === record.request_hash, 'stale-delivery-request');
      assert(hash(await readJson(root, 'delivery/requests/' + record.request_hash + '.json')) === hash(record), 'delivery-request-history-changed');
      const content = packageContent(record.request, source);
      const expected = packageManifest(record, source, content);
      if (action === 'build') {
        let previous = null;
        if (await exists(path.join(root, 'output'))) {
          previous = await validatePackage(path.join(root, 'output'));
          if (previous.package_hash !== hash(expected)) {
            assert(!existingLock, 'accepted-delivery-reopen-required');
            assert(record.request.replace_package_hash === previous.package_hash, 'explicit-delivery-replacement-required');
          }
        }
        assert(!existingLock || previous?.package_hash === hash(expected), 'accepted-delivery-reopen-required');
        if (previous?.package_hash !== hash(expected)) {
          staging = await stagePackage(root, record, source, content);
          assert(staging.package_hash === hash(expected), 'delivery-staging-content-mismatch');
          const current = await sourceContext(workspace, runId, options);
          assert(hash(current.upstream) === hash(source.upstream) && current.runtime_hash === source.runtime_hash, 'delivery-upstream-changed-before-publication');
          await writeJson(root, requestFile, record);
          await publishPackage(root, staging, previous?.package_hash ?? null);
          staging = null;
        }
      } else if (action === 'recover') {
        assert(journal?.status === 'pending', 'no-pending-delivery-publication');
        const output = path.join(root, 'output');
        let selected = false;
        if (await exists(output)) selected = (await validatePackage(output)).package_hash === journal.package_hash;
        const target = selected ? output : path.join(root, journal.staging);
        assert(/^\.output-staging-[a-zA-Z0-9_-]+$/.test(journal.staging), 'invalid-delivery-publication');
        await validatePackage(target, expected);
        await recoverPublication(root);
      }
      const valid = await validatePackage(path.join(root, 'output'), expected);
      assert(hash(await readJson(root, requestFile)) === hash(record), 'delivery-current-request-changed');
      const current = await sourceContext(workspace, runId, options);
      assert(hash(current.upstream) === hash(source.upstream) && current.runtime_hash === source.runtime_hash, 'delivery-upstream-changed-during-operation');
      if (action === 'approve') {
        const lock = acceptedLock(expected, decision);
        if (existingLock) assert(hash(await validateAcceptance(root, expected)) === hash(lock), 'delivery-already-accepted');
        else {
          const history = 'delivery/approvals/' + hash(lock) + '.json';
          const old = await optionalJson(root, history);
          assert(!old || hash(old) === hash(lock), 'delivery-lock-history-changed');
          await writeJson(root, history, lock); await writeJson(root, lockFile, lock);
        }
      }
      const locked = Boolean(await optionalJson(root, lockFile));
      if (locked) await validateAcceptance(root, expected);
      if (action === 'validate') assert(locked, 'explicit-delivery-acceptance-required');
      return { status: locked ? 'delivery_locked' : 'delivery_technically_ready', technical_ready: true, delivery_locked: locked,
        package_hash: valid.package_hash, output: path.join(root, 'output'), preview: path.join(root, 'output/index.html'),
        files: expected.files, formats: { pdf: record.request.pdf, images_4k: record.request.images_4k }, provider_requests: 0 };
    } catch (error) {
      const journal = await optionalJson(root, 'delivery/publication.json');
      // A pending publication owns its staging path until explicit recovery.
      if (staging && journal?.status !== 'pending') await fs.rm(staging.directory, { recursive: true, force: true });
      if (action === 'build' || action === 'recover') await writeJson(root, 'delivery/failures/' + crypto.randomUUID() + '.json', {
        schema_version: 1, stage: 'delivery-' + action, error: failureCode(error), previous_output_preserved: journal?.status !== 'pending',
        next_action: journal?.status === 'pending' ? 'recover-delivery-publication' : 'repair-inputs-and-retry', automatic_retry: false });
      throw error;
    }
  });
}
