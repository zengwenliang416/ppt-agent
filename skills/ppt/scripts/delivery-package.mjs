// Internal byte packaging and publication. The public orchestrator verifies locks.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { assert, hash, rejectCredentials, readJson, optionalJson, readBytes, writeJson } from '../../_shared/scripts/run-files.mjs';
import { deliveryHtml, previewCss, previewJs } from './delivery-view.mjs';

export const digest = b => crypto.createHash('sha256').update(b).digest('hex');
const json = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');
const safe = name => typeof name === 'string' && name.split('/').every(p => p && p !== '.' && p !== '..' && !p.includes('\\')) && !path.isAbsolute(name);

export function publicText(value) {
  rejectCredentials(value);
  assert(!/(?:\/(?:Users|Volumes|private|home)\/|[A-Za-z]:\\)/.test(JSON.stringify(value)), 'delivery-private-path-forbidden');
}

export function normalizeDeliveryRequest(input) {
  rejectCredentials(input);
  assert(input && !Array.isArray(input) && Object.keys(input).every(k => ['title', 'profile', 'pdf', 'images_4k', 'source_archive', 'pptx_name', 'request_ref', 'replace_package_hash'].includes(k)), 'invalid-delivery-request');
  assert(typeof input.title === 'string' && input.title.trim() && input.title.length <= 200 && !/[\x00-\x1f]/.test(input.title), 'delivery-title-required');
  assert(typeof input.request_ref === 'string' && input.request_ref.trim() && input.request_ref.length <= 2000, 'delivery-request-reference-required');
  assert(input.profile === undefined || input.profile === 'standard-professional', 'unsupported-delivery-profile');
  for (const key of ['pdf', 'images_4k', 'source_archive']) assert(input[key] === undefined || typeof input[key] === 'boolean', 'invalid-delivery-format');
  assert(input.source_archive !== true, 'source-archive-allowlist-and-privacy-review-required');
  assert(input.pptx_name === undefined || typeof input.pptx_name === 'string', 'invalid-delivery-filename');
  const name = (input.pptx_name ?? 'deck.editable.pptx').replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').trim();
  assert(name.length <= 100 && /^[\p{L}\p{N}][\p{L}\p{N} ._-]*\.pptx$/u.test(name) && !/^(con|prn|aux|nul|com[0-9]|lpt[0-9])\./i.test(name), 'invalid-delivery-filename');
  assert(input.replace_package_hash === undefined || /^[a-f0-9]{64}$/.test(input.replace_package_hash), 'invalid-delivery-replacement-hash');
  const request = { profile: 'standard-professional', title: input.title.trim(), pptx_name: name, pdf: input.pdf ?? false,
    images_4k: input.images_4k ?? false, source_archive: false, request_ref: input.request_ref,
    replace_package_hash: input.replace_package_hash ?? null };
  publicText(request);
  return request;
}

export function packageContent(request, source) {
  const pages = source.pages.map((p, i) => ({ page_id: p.page_id, page_index: i + 1, title: p.title,
    seconds: p.speaker.seconds ?? null, notes: p.notes, speaker: p.speaker, preview: 'previews/' + p.page_id + '.png' }));
  publicText({ title: request.title, pages });
  const files = new Map([[request.pptx_name, source.pptx]]);
  for (const p of source.pages) files.set('previews/' + p.page_id + '.png', p.preview);
  const links = [{ path: request.pptx_name, label: '可编辑 PPTX' }, { path: 'speaker-notes.md', label: '讲稿' },
    { path: 'validation.html', label: '验证说明' }, { path: 'delivery-manifest.json', label: '交付清单' }];
  if (request.pdf) { assert(source.pdf, 'delivery-pdf-required'); files.set('deck.pdf', source.pdf); links.push({ path: 'deck.pdf', label: 'PDF' }); }
  let images = null;
  if (request.images_4k) {
    images = source.pages.map((p, i) => {
      assert(p.image_4k && p.image_provenance, 'delivery-4k-image-required');
      const provenance = p.image_provenance;
      assert(provenance.quality === 'PPTX_RENDERED_4K' &&
        provenance.lineage === 'approved-editable-pptx-to-office-pdf-to-poppler-png' &&
        provenance.pptx_sha256 === digest(source.pptx) && provenance.pdf_sha256 === digest(source.pdf) &&
        provenance.output_sha256 === digest(p.image_4k) &&
        provenance.dimensions?.width === 3840 && provenance.dimensions?.height === 2160 &&
        provenance.page_index === i + 1, 'delivery-editable-4k-lineage-required');
      assert(p.image_4k.length >= 24 && p.image_4k.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) &&
        p.image_4k.toString('ascii',12,16) === 'IHDR' && p.image_4k.readUInt32BE(16) === 3840 &&
        p.image_4k.readUInt32BE(20) === 2160, 'delivery-4k-dimensions-mismatch');
      const file = '4k-images/' + p.page_id + '.png';
      files.set(file, p.image_4k);
      return { ...provenance, page_id: p.page_id, page_index: i + 1, file,
        input_hash: provenance.pptx_sha256, pdf_hash: provenance.pdf_sha256, output_hash: digest(p.image_4k) };
    });
    files.set('4k-images-manifest.json', json({ schema_version: 1, images }));
    links.push({ path: '4k-images-manifest.json', label: '4K 图片清单' });
  }
  // Preserve text exactly in code blocks; delimiter length exceeds any source fence.
  const block = value => { const fence = '`'.repeat(Math.max(3, ...((value.match(/`+/g) ?? []).map(v => v.length + 1)))); return fence + 'text\n' + value + '\n' + fence; };
  const notes = '# 演讲备注\n\n' + pages.map(p => '## ' + p.page_index + '. ' + p.page_id + '\n\n' +
    block(p.title) + '\n\n时长（秒）：' + (p.seconds ?? '未指定') + '\n\n' + block(p.notes || '此页无讲稿') + '\n\n' +
    '批准的完整演讲字段（不改写）：\n\n' + block(JSON.stringify(p.speaker, null, 2))).join('\n\n') + '\n';
  files.set('speaker-notes.md', Buffer.from(notes));
  files.set('index.html', Buffer.from(deliveryHtml(request.title, pages, links)));
  files.set('preview.css', Buffer.from(previewCss)); files.set('preview.js', Buffer.from(previewJs));
  const validation = { schema_version: 1, technical_ready: true, user_accepted: false,
    canonical_pptx_sha256: digest(source.pptx), page_count: pages.length, issues: [],
    checks: { upstream_verified: true, editable_pptx_exact_copy: true, real_editable_previews: true,
      notes_mapping: true, local_assets_only: true, requested_formats: true },
    warnings: ['LibreOffice rendering is not Microsoft PowerPoint acceptance.',
      ...(request.images_4k ? ['4K describes the exact PPTX/PDF raster size; photo and visual-layer source resolutions remain listed separately.'] : [])],
    pdf: request.pdf ? source.pdf_provenance : null, images_4k: request.images_4k, source_archive: false };
  publicText(validation); if (images) publicText(images);
  files.set('validation.json', json(validation));
  files.set('validation.html', Buffer.from('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>交付验证说明</title><link rel="stylesheet" href="preview.css"><main><section><h1>交付包技术验证通过</h1><p>这不是用户最终验收记录。实际接受状态由 delivery-lock 校验决定。</p><p>可编辑 PPTX 为批准文件的逐字节副本；预览来自该文件的真实 LibreOffice 渲染。未做 Microsoft PowerPoint 实机验证。</p><p>页数：' + pages.length + '</p><p>PDF：' + (request.pdf ? '已包含' : '未请求') + '；4K 图片：' + (request.images_4k ? '已包含，从批准 PPTX 导出的 PDF 直接渲染为 3840×2160；照片原始分辨率与放大血缘见清单' : '未请求') + '</p><a href="index.html">返回预览</a></section></main></html>'));
  assert([...files.values()].reduce((n, b) => n + b.length, 0) <= 512 * 1024 * 1024, 'delivery-package-too-large');
  return { files, pages, validation };
}

export async function inventory(directory) {
  const entries = [];
  let total = 0;
  async function walk(relative = '') {
    const dir = path.join(directory, relative), info = await fs.lstat(dir);
    assert(info.isDirectory() && !info.isSymbolicLink(), 'unsafe-delivery-directory');
    const children = (await fs.readdir(dir)).sort();
    assert(!relative || children.length > 0, 'delivery-empty-directory-forbidden');
    for (const entry of children) {
      const name = relative ? relative + '/' + entry : entry;
      assert(safe(name), 'unsafe-delivery-file');
      const stat = await fs.lstat(path.join(directory, name));
      assert(!stat.isSymbolicLink(), 'delivery-symlink-forbidden');
      if (stat.isDirectory()) await walk(name);
      else {
        assert(stat.isFile() && stat.size <= 128 * 1024 * 1024, 'unsafe-delivery-file');
        total += stat.size;
        assert(total <= 514 * 1024 * 1024 && entries.length < 10000, 'delivery-package-too-large');
        entries.push({ path: name, size: stat.size, sha256: digest(await readBytes(directory, name, 128 * 1024 * 1024)) });
      }
    }
  }
  await walk();
  return entries.sort((a,b) => a.path.localeCompare(b.path, 'en'));
}

export async function validatePackage(directory, expected = null) {
  const actual = await inventory(directory);
  const manifest = await readJson(directory, 'delivery-manifest.json');
  assert(manifest.schema_version === 1 && manifest.owner === 'ppt-agent-delivery-v1' && manifest.technical_ready === true &&
    Array.isArray(manifest.files) && manifest.issues?.length === 0, 'invalid-delivery-manifest');
  assert(hash(actual.filter(f => f.path !== 'delivery-manifest.json')) === hash(manifest.files), 'delivery-files-changed-or-unmanaged');
  if (expected) assert(hash(manifest) === hash(expected), 'stale-delivery-package');
  return { manifest, package_hash: hash(manifest) };
}

export function packageManifest(requestRecord, source, content) {
  const files = [...content.files].map(([file, bytes]) => ({ path: file, size: bytes.length, sha256: digest(bytes) }))
    .sort((a,b) => a.path.localeCompare(b.path, 'en'));
  const manifest = { schema_version: 1, owner: 'ppt-agent-delivery-v1', run_id: source.run_id,
    request: requestRecord, upstream: source.upstream, runtime_hash: source.runtime_hash, files,
    canonical_pptx: { path: requestRecord.request.pptx_name, sha256: digest(source.pptx) },
    pages: content.pages.map(p => ({ page_id: p.page_id, page_index: p.page_index, title: p.title,
      preview: p.preview, notes_hash: digest(Buffer.from(p.notes)) })),
    pdf: content.validation.pdf, technical_ready: true, issues: [], suggestions: content.validation.warnings,
    user_accepted: false };
  publicText(manifest);
  return manifest;
}

export async function stagePackage(root, requestRecord, source, content) {
  const directory = await fs.mkdtemp(path.join(root, '.output-staging-'));
  try {
    for (const [file, bytes] of content.files) {
      assert(safe(file), 'unsafe-delivery-file');
      await fs.mkdir(path.dirname(path.join(directory, file)), { recursive: true });
      await fs.writeFile(path.join(directory, file), bytes, { flag: 'wx', mode: 0o600 });
    }
    const manifest = packageManifest(requestRecord, source, content);
    await writeJson(directory, 'delivery-manifest.json', manifest);
    await validatePackage(directory, manifest);
    return { directory, manifest, package_hash: hash(manifest) };
  } catch (error) { await fs.rm(directory, { recursive: true, force: true }); throw error; }
}

async function exists(file) { try { await fs.lstat(file); return true; } catch (e) { if (e.code === 'ENOENT') return false; throw e; } }

// Journal is kept until both renames and final validation complete. Recovery
// never deletes an unrecognized output and can finish a verified staged commit.
export async function publishPackage(root, staged, previousHash = null) {
  assert(path.dirname(staged.directory) === root && /^\.output-staging-[a-zA-Z0-9_-]+$/.test(path.basename(staged.directory)), 'invalid-delivery-staging');
  assert((await validatePackage(staged.directory)).package_hash === staged.package_hash, 'delivery-staging-changed');
  const outputExists = await exists(path.join(root, 'output'));
  assert(outputExists ? (await validatePackage(path.join(root, 'output'))).package_hash === previousHash : previousHash === null, 'delivery-output-conflict');
  const attempt = crypto.randomUUID();
  const journal = { schema_version: 1, status: 'pending', attempt_id: attempt, package_hash: staged.package_hash,
    staging: path.basename(staged.directory), backup: previousHash ? '.output-rollback-' + attempt : null, previous_hash: previousHash };
  assert(!(await optionalJson(root, 'delivery/publication.json')) || (await readJson(root, 'delivery/publication.json')).status === 'complete', 'delivery-publication-recovery-required');
  await writeJson(root, 'delivery/publication.json', journal);
  return recoverPublication(root);
}

export function validatePublication(journal) {
  assert(journal?.schema_version === 1 && ['pending', 'complete'].includes(journal.status) &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(journal.attempt_id) &&
    /^[a-f0-9]{64}$/.test(journal.package_hash) &&
    /^\.output-staging-[a-zA-Z0-9_-]+$/.test(journal.staging) &&
    (journal.previous_hash === null ? journal.backup === null :
      /^[a-f0-9]{64}$/.test(journal.previous_hash) && journal.previous_hash !== journal.package_hash &&
      journal.backup === '.output-rollback-' + journal.attempt_id), 'invalid-delivery-publication');
}

export async function recoverPublication(root) {
  const journal = await readJson(root, 'delivery/publication.json');
  validatePublication(journal);
  const output = path.join(root, 'output'), stage = path.join(root, journal.staging);
  if (await exists(output)) {
    const current = await validatePackage(output);
    if (current.package_hash === journal.package_hash) return finish();
    assert(journal.status === 'pending' && journal.backup && current.package_hash === journal.previous_hash, 'delivery-output-conflict');
    assert(!(await exists(path.join(root, journal.backup))), 'delivery-rollback-conflict');
    assert((await validatePackage(stage)).package_hash === journal.package_hash, 'delivery-staging-changed');
    await fs.rename(output, path.join(root, journal.backup));
  }
  assert(journal.status === 'pending' && (await validatePackage(stage)).package_hash === journal.package_hash, 'delivery-staging-changed');
  if (journal.backup) assert((await validatePackage(path.join(root, journal.backup))).package_hash === journal.previous_hash, 'delivery-rollback-changed');
  await fs.rename(stage, output);
  return finish();
  async function finish() {
    if (journal.backup) assert((await validatePackage(path.join(root, journal.backup))).package_hash === journal.previous_hash, 'delivery-rollback-changed');
    const valid = await validatePackage(output);
    assert(valid.package_hash === journal.package_hash, 'delivery-published-package-changed');
    const complete = { ...journal, status: 'complete' };
    const old = await optionalJson(root, 'delivery/attempts/' + journal.attempt_id + '.json');
    assert(!old || hash(old) === hash(complete), 'delivery-attempt-history-changed');
    await writeJson(root, 'delivery/attempts/' + journal.attempt_id + '.json', complete);
    await writeJson(root, 'delivery/publication.json', complete);
    return valid;
  }
}
