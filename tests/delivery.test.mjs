import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { hash, writeJson, readJson } from '../skills/_shared/scripts/run-files.mjs';
import { normalizeDeliveryRequest, packageContent, stagePackage, validatePackage, publishPackage, recoverPublication } from '../skills/ppt/scripts/delivery-package.mjs';
import { previewJs } from '../skills/ppt/scripts/delivery-view.mjs';
import { deliveryCommand } from '../skills/_shared/scripts/deliver-deck.mjs';

// Internal byte fixtures exercise packaging only, not upstream approval or PPTX validity.
// A synthetic IHDR envelope is sufficient here: real decoding is covered by
// the Office tests, and the public delivery entry first revalidates Flow 07.
const synthetic4k = Buffer.alloc(32);
Buffer.from([137,80,78,71,13,10,26,10]).copy(synthetic4k);
synthetic4k.write('IHDR',12); synthetic4k.writeUInt32BE(3840,16); synthetic4k.writeUInt32BE(2160,20);
const bytesHash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const source = () => ({ run_id: 'sample', upstream: { editable_lock_hash: 'a'.repeat(64) }, runtime_hash: 'b'.repeat(64),
  pptx: Buffer.from('synthetic-pptx'), pdf: Buffer.from('synthetic-pdf'), pdf_provenance: { converter: 'synthetic' },
  pages: ['p01', 'p02'].map((id,index) => ({ page_id: id, title: '<script>alert("x")</script>',
    speaker: { points: ['A ``` fenced note'], transition: 'Next', seconds: 30, caveats: ['Keep exact'] },
    notes: 'A ``` fenced note\nNext', preview: Buffer.from('editable-' + id), image_4k: synthetic4k,
    image_provenance: { quality: 'PPTX_RENDERED_4K', dimensions: { width: 3840, height: 2160 }, page_index:index+1,
      lineage:'approved-editable-pptx-to-office-pdf-to-poppler-png',
      pptx_sha256:bytesHash(Buffer.from('synthetic-pptx')),pdf_sha256:bytesHash(Buffer.from('synthetic-pdf')),
      output_sha256:bytesHash(synthetic4k),raster_assets:[{id:'photo',source_dimensions:{width:1920,height:1080},sampling:'upscaled'}] } })) });
async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ppt-delivery-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}
async function stage(root, input = {}) {
  const request = normalizeDeliveryRequest({ title: 'Delivery', request_ref: 'synthetic request', ...input });
  const record = { request, request_hash: hash(request) }, src = source();
  return stagePackage(root, record, src, packageContent(request, src));
}

test('delivery copies exact bytes, preserves notes, and excludes unrequested formats', async t => {
  const root = await fixture(t), staged = await stage(root);
  await publishPackage(root, staged);
  const output = path.join(root, 'output'), valid = await validatePackage(output);
  assert.equal(valid.package_hash, staged.package_hash);
  assert.deepEqual(await fs.readFile(path.join(output, 'deck.editable.pptx')), source().pptx);
  assert.deepEqual(await fs.readFile(path.join(output, 'previews/p01.png')), source().pages[0].preview);
  assert(!valid.manifest.files.some(f => /4k|\.pdf$/.test(f.path)));
  const html = await fs.readFile(path.join(output, 'index.html'), 'utf8');
  assert(!html.includes('<script>alert'));
  assert(html.includes('&lt;script&gt;'));
  assert(!/(?:src|href)="(?:https?:|\/)/.test(html));
  assert(html.includes('Content-Security-Policy'));
  const notes = await fs.readFile(path.join(output, 'speaker-notes.md'), 'utf8');
  assert(notes.includes('````text\nA ``` fenced note\nNext\n````'));
  assert(notes.includes('Keep exact'));
  assert.equal(valid.manifest.user_accepted, false);
});

test('optional PDF and 4K are byte-preserving derivatives with honest provenance', async t => {
  const root = await fixture(t), staged = await stage(root, { pdf: true, images_4k: true });
  const manifest = (await validatePackage(staged.directory)).manifest;
  assert(manifest.files.some(f => f.path === 'deck.pdf'));
  assert.deepEqual(await fs.readFile(path.join(staged.directory, 'deck.pdf')), source().pdf);
  const images = await readJson(staged.directory, '4k-images-manifest.json');
  assert.equal(images.images.length, 2);
  assert(images.images.every(i => i.quality === 'PPTX_RENDERED_4K' && i.input_hash === bytesHash(source().pptx) &&
    i.pdf_hash === bytesHash(source().pdf) && i.raster_assets[0].source_dimensions.width === 1920));
  assert.deepEqual(await fs.readFile(path.join(staged.directory, '4k-images/p01.png')), source().pages[0].image_4k);
});

test('4K rejects upstream image substitution, wrong deck lineage, page mapping and pixel dimensions', () => {
  const request = normalizeDeliveryRequest({title:'Test',request_ref:'synthetic',images_4k:true});
  for(const mutate of [
    src=>{src.pages[0].image_provenance.quality='NATIVE_4K';},
    src=>{src.pages[0].image_provenance.pptx_sha256='0'.repeat(64);},
    src=>{src.pages[0].image_provenance.pdf_sha256='0'.repeat(64);},
    src=>{src.pages[0].image_provenance.page_index=2;},
  ]) {const src=source();mutate(src);assert.throws(()=>packageContent(request,src),/editable-4k-lineage-required/);}
  const src=source();src.pages[0].image_4k=Buffer.from(synthetic4k);src.pages[0].image_4k.writeUInt32BE(1920,16);
  src.pages[0].image_provenance.output_sha256=bytesHash(src.pages[0].image_4k);
  assert.throws(()=>packageContent(request,src),/4k-dimensions-mismatch/);
});

test('delivery request rejects private paths, secrets, archive, and unsafe names', () => {
  const base = { title: 'Title', request_ref: 'synthetic' };
  for (const bad of [{ title: '/Users/private/doc' }, { request_ref: 'Bearer abc' }, { source_archive: true },
    { pptx_name: '../escape.pptx' }, { pptx_name: 'CON.pptx' }, { pdf: 'yes' }, { profile: 'legacy' }, { unknown: true }])
    assert.throws(() => normalizeDeliveryRequest({ ...base, ...bad }));
  const request = normalizeDeliveryRequest({ ...base, pptx_name: 'A:B.pptx' });
  assert.equal(request.pptx_name, 'A-B.pptx');
  const src = source(); src.pages[0].speaker.caveats = ['/Volumes/private/file'];
  assert.throws(() => packageContent(request, src), /private-path/);
});

test('tampered bytes, unmanaged files, empty directories, and symlinks block package validation', async t => {
  const root = await fixture(t), staged = await stage(root), dir = staged.directory;
  await fs.writeFile(path.join(dir, 'unmanaged.txt'), 'user file');
  await assert.rejects(validatePackage(dir), /unmanaged/);
  await fs.unlink(path.join(dir, 'unmanaged.txt'));
  await fs.mkdir(path.join(dir, 'empty'));
  await assert.rejects(validatePackage(dir), /empty-directory/);
  await fs.rmdir(path.join(dir, 'empty'));
  await fs.symlink('/tmp', path.join(dir, 'escape'));
  await assert.rejects(validatePackage(dir), /symlink/);
  await fs.unlink(path.join(dir, 'escape'));
  await fs.writeFile(path.join(dir, 'deck.editable.pptx'), 'changed');
  await assert.rejects(validatePackage(dir), /unmanaged/);
});

test('replacement requires exact old hash, retains rollback, and staging failure preserves output', async t => {
  const root = await fixture(t), first = await stage(root);
  await publishPackage(root, first);
  const second = await stage(root, { title: 'Second' });
  await assert.rejects(publishPackage(root, second), /output-conflict/);
  assert.equal((await validatePackage(path.join(root, 'output'))).package_hash, first.package_hash);
  await publishPackage(root, second, first.package_hash);
  const journal = await readJson(root, 'delivery/publication.json');
  assert.equal(journal.status, 'complete');
  assert.equal((await validatePackage(path.join(root, journal.backup))).package_hash, first.package_hash);
  assert.equal((await recoverPublication(root)).package_hash, second.package_hash);
  const third = await stage(root, { title: 'Third' });
  await fs.writeFile(path.join(third.directory, 'extra'), 'unmanaged');
  await assert.rejects(publishPackage(root, third, second.package_hash), /unmanaged/);
  assert.equal((await validatePackage(path.join(root, 'output'))).package_hash, second.package_hash);
});

for (const point of ['before-renames', 'between-renames', 'after-renames']) {
  test('publication resumes ' + point + ' without rebuilding approved bytes', async t => {
    const root = await fixture(t), first = await stage(root);
    await publishPackage(root, first);
    const next = await stage(root, { title: 'Next' }), id = crypto.randomUUID();
    const journal = { schema_version: 1, status: 'pending', attempt_id: id, package_hash: next.package_hash,
      staging: path.basename(next.directory), backup: '.output-rollback-' + id, previous_hash: first.package_hash };
    await writeJson(root, 'delivery/publication.json', journal);
    if (point !== 'before-renames') await fs.rename(path.join(root, 'output'), path.join(root, journal.backup));
    if (point === 'after-renames') await fs.rename(next.directory, path.join(root, 'output'));
    assert.equal((await recoverPublication(root)).package_hash, next.package_hash);
    assert.equal((await validatePackage(path.join(root, journal.backup))).package_hash, first.package_hash);
    assert.equal((await readJson(root, 'delivery/attempts/' + id + '.json')).status, 'complete');
  });
}

test('invalid recovery journal and changed staged bytes never replace the old package', async t => {
  const root = await fixture(t), first = await stage(root);
  await publishPackage(root, first);
  const next = await stage(root, { title: 'Next' }), id = crypto.randomUUID();
  const journal = { schema_version: 1, status: 'pending', attempt_id: id, package_hash: next.package_hash,
    staging: path.basename(next.directory), backup: '.output-rollback-' + id, previous_hash: first.package_hash };
  await writeJson(root, 'delivery/publication.json', { ...journal, attempt_id: '../escape' });
  await assert.rejects(recoverPublication(root), /invalid-delivery-publication/);
  await writeJson(root, 'delivery/publication.json', journal);
  await fs.writeFile(path.join(next.directory, 'preview.js'), 'changed');
  await assert.rejects(recoverPublication(root), /unmanaged/);
  assert.equal((await validatePackage(path.join(root, 'output'))).package_hash, first.package_hash);
});

test('stable CLI rejects SVG bypass, arbitrary directories, duplicates, and missing approval', async () => {
  for (const args of [[], ['--format', 'svg'], ['--run-dir', '/tmp', '--font-file', '/tmp/font', '--request', '/tmp/input'],
    ['--run-dir', '/tmp', '--run-dir', '/other'], ['--run-dir', '/tmp', '--font-file', '/font', '--action', 'approve']])
    await assert.rejects(deliveryCommand(args));
});

test('preview controls cover modes, bounded navigation, notes, keyboard, and fullscreen failure (DOM stub)', async () => {
  const element = (dataset = {}) => ({ dataset, attributes: {}, listeners: {}, hidden: true,
    classList: { toggle(name, value) { this[name] = value; } },
    addEventListener(name, fn) { this.listeners[name] = fn; },
    setAttribute(name, value) { this.attributes[name] = value; }, getAttribute(name) { return this.attributes[name]; },
    click() { return this.listeners.click?.({ currentTarget: this }); } });
  const pages = [element(), element()], modes = ['gallery', 'scroll', 'present'].map(mode => element({ mode }));
  const selects = [element({ select: '0' }), element({ select: '1' })], notes = [element(), element()];
  const ids = Object.fromEntries(['position', 'previous', 'next', 'notes', 'fullscreen'].map(id => [id, element()]));
  const document = { body: { dataset: {} }, documentElement: {}, listeners: {},
    querySelectorAll: selector => ({ 'article[data-page]': pages, 'button[data-mode]': modes, 'button[data-select]': selects, '.notes': notes })[selector],
    getElementById: id => ids[id], addEventListener(name, fn) { this.listeners[name] = fn; } };
  vm.runInNewContext(previewJs, { document });
  assert.equal(document.body.dataset.mode, 'gallery'); assert.equal(ids.previous.disabled, true);
  selects[1].click(); assert.equal(document.body.dataset.mode, 'present'); assert.equal(ids.next.disabled, true);
  ids.next.click(); assert.equal(ids.position.textContent, '2 / 2');
  ids.notes.click(); assert(notes.every(n => n.hidden === false));
  const key = (key, tagName = 'BODY') => document.listeners.keydown({ key, target: { tagName }, preventDefault() {} });
  key('s'); assert.equal(document.body.dataset.mode, 'scroll');
  key('p', 'INPUT'); assert.equal(document.body.dataset.mode, 'scroll');
  key('ArrowLeft'); assert.equal(ids.position.textContent, '1 / 2');
  key('Escape'); assert.equal(document.body.dataset.mode, 'gallery');
  await ids.fullscreen.click(); assert.match(ids.position.textContent, /不支持全屏/);
  document.documentElement.requestFullscreen = async () => { throw new Error('blocked'); };
  await ids.fullscreen.click(); assert.match(ids.position.textContent, /未允许全屏/);
});
