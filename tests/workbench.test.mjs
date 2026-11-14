import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import { validateWorkbench, renderWorkbench, buildWorkbench } from '../skills/_shared/scripts/render-workbench.mjs';

const example = JSON.parse(await fs.readFile(new URL('../skills/_shared/assets/workbench-example.json', import.meta.url), 'utf8'));
const fixture = () => structuredClone(example);
async function root(t) { const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ppt-workbench-')); t.after(() => fs.rm(dir, { recursive: true, force: true })); return dir; }

test('standalone canvas preserves content, six flow areas and read-only boundary', async () => {
  const model = fixture(), before = JSON.stringify(model), html = await renderWorkbench(model);
  assert.equal(JSON.stringify(model), before);
  assert(!html.includes('{{CSS}}')); assert(!html.includes('{{SCRIPT}}'));
  assert(html.includes("connect-src 'none'")); assert(!/\bfetch\s*\(|localStorage|XMLHttpRequest/.test(html));
  const payload = html.match(/<script id="workbench-data" type="application\/json">([\s\S]*?)<\/script>/)[1];
  const embedded = JSON.parse(payload);
  assert.match(embedded.structure_hash, /^[a-f0-9]{64}$/);
  delete embedded.structure_hash;
  assert.deepEqual(embedded, model);
  assert(html.includes('ppt-structure-response.json')); assert(html.includes('画面预留')); assert(html.includes('region_id'));
  for (const id of ['viewport', 'world', 'connections', 'minimap', 'inspector', 'search-dialog']) assert(html.includes('id="' + id + '"'));
  assert(html.includes('不写审批锁')); assert(html.includes('id="mark-dialog"'));
  assert(html.includes('id="intake-dialog"')); assert(html.includes('ppt-brief-response.json'));
  assert.deepEqual(JSON.parse(payload).intake.fields.map(field => field.name), ['purpose', 'audience', 'page_budget', 'duration_minutes', 'language', 'exclusions']);
});

test('static export remains a usable read-only canvas without a live operation service', async t => {
  const model = fixture();
  model.chapters[0].pages[0].visual_plan = {
    schema_version: 1, intent: '结构示意', visual_direction: '左文右图', negative_prompt: ['文字模型'], structured_objects: [],
    copy: { title: model.chapters[0].pages[0].title, conclusion: model.chapters[0].pages[0].title, body: '说明', caption: '概念示意' },
    regions: [
      { region_id: 'title', role: 'title', x: 64, y: 60, width: 420, height: 90, description: '标题区', content_refs: ['title', 'conclusion'] },
      { region_id: 'body', role: 'body', x: 64, y: 180, width: 360, height: 180, description: '正文区', content_refs: ['body'] },
      { region_id: 'visual', role: 'visual', x: 520, y: 60, width: 650, height: 430, description: '视觉区', content_refs: [] },
      { region_id: 'source', role: 'source', x: 64, y: 560, width: 400, height: 24, description: '说明区', content_refs: ['caption'] },
    ],
  };
  model.chapters[0].pages[0].layout_system = { font_family: 'Arial Unicode MS', font_sizes: { title: 44, body: 28, source: 16 }, colors: { paper: '#F4F6FA', ink: '#28354B', accent: '#456ED5' }, margin: 48, gap: 16 };
  const html = await renderWorkbench(model);
  assert(html.includes('canvas-plan-thumbnail') || html.includes('story-slide'), 'static-plan-preview-missing');
  assert(!html.includes('connect-src \'self\''));
  assert(html.includes('只读快照'));
});

test('untrusted text cannot escape script or title context', async () => {
  const model = fixture(); model.title = '</title><script>throw 1</script>'; model.chapters[0].pages[0].notes = '</script><img src=x onerror=alert(1)>';
  const html = await renderWorkbench(model);
  assert(!html.includes('<script>throw 1</script>')); assert(!html.includes('<img src=x'));
  assert(html.includes('&lt;/title&gt;')); assert(html.includes('\\u003c/script>'));
  const payload = html.match(/<script id="workbench-data" type="application\/json">([\s\S]*?)<\/script>/)[1];
  assert.equal(JSON.parse(payload).chapters[0].pages[0].notes, model.chapters[0].pages[0].notes);
});

test('schema rejects fake approval, duplicate identities and invalid references', () => {
  for (const modify of [m => { m.approved = true; }, m => { m.chapters[0].pages[0].approved = true; },
    m => { m.chapters[0].pages[1].id = m.chapters[0].pages[0].id; },
    m => { m.chapters[0].pages[0].evidence_ids = ['missing']; },
    m => { m.sources[0].reference = '/Users/private/file'; },
    m => { m.summary = 'Bearer private-token'; },
    m => { m.previews.layout = [{ page_id: 'unknown', image: 'image.png' }]; },
    m => { m.intake.fields[0].status = 'user_explicit'; },
    m => { m.intake.fields.push({ name: 'approved', label: '批准', kind: 'text', required: true, status: 'missing' }); }]) {
    const model = fixture(); modify(model); assert.throws(() => validateWorkbench(model));
  }
});

test('media are confined raster files and embedded for offline use', async t => {
  const dir = await root(t), model = fixture();
  const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5s0AAAAASUVORK5CYII=', 'base64');
  await fs.writeFile(path.join(dir, 'image.png'), bytes);
  model.previews.layout = [{ page_id: '01', image: 'image.png' }];
  await assert.rejects(renderWorkbench(model), /asset-root-required/);
  const html = await renderWorkbench(model, { assetRoot: dir }); assert(html.includes('data:image/png;base64,' + bytes.toString('base64')));
  for (const bad of ['../image.png', '/tmp/image.png', 'https://example.com/image.png', 'javascript:x.png', 'vector.svg', 'image.png?x=1']) {
    const m = fixture(); m.styles[0].image = bad; assert.throws(() => validateWorkbench(m), /styles/);
  }
  await fs.symlink(path.join(dir, 'image.png'), path.join(dir, 'link.png'));
  model.previews.layout[0].image = 'link.png'; await assert.rejects(renderWorkbench(model, { assetRoot: dir }));
  await fs.writeFile(path.join(dir, 'fake.png'), '<svg onload="alert(1)"/>');
  model.previews.layout[0].image = 'fake.png'; await assert.rejects(renderWorkbench(model, { assetRoot: dir }), /raster-required/);
});

test('builder refuses overwrites and resolves templates independently of cwd', async t => {
  const dir = await root(t), output = path.join(dir, 'out', 'index.html');
  const input = fileURLToPath(new URL('../skills/_shared/assets/workbench-example.json', import.meta.url));
  const result = await buildWorkbench({ input, output }); assert.equal(result.approvals_written, 0);
  const bytes = await fs.readFile(output); await assert.rejects(buildWorkbench({ input, output }), { code: 'EEXIST' });
  assert.deepEqual(await fs.readFile(output), bytes);
});

test('empty project and long text remain explicit rather than fabricated', async () => {
  const model = fixture(); model.chapters = []; model.sources = []; model.styles = []; model.deliverables = [];
  const html = await renderWorkbench(model); assert(html.includes('暂无页面')); assert(html.includes('等待页面内容'));
  model.title = 'x'.repeat(161); assert.throws(() => validateWorkbench(model), /project/);
});

test('persistent material deduplicates large image previews and retains original image hashes',async t=>{
  const dir=await root(t),model=fixture();model.demo=false;delete model.intake;
  model.runtime={run_id:'sample',snapshot_hash:'a'.repeat(64),narrative_locked:false,style_locked:false,reviews:[],feedback:[],stage:'预览'};
  const modules=process.env.PPT_AGENT_NODE_MODULES??path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules');
  const sharp=createRequire(path.join(modules,'.material-image-test.cjs'))('sharp');
  const bytes=await sharp(crypto.randomBytes(2400*1350*3),{raw:{width:2400,height:1350,channels:3}}).png().toBuffer();
  await fs.writeFile(path.join(dir,'large.png'),bytes);await fs.writeFile(path.join(dir,'alias.png'),bytes);
  model.styles[0].image='large.png';model.previews.final=[{page_id:model.chapters[0].pages[0].id,image:'large.png'}];
  const material={id:'b'.repeat(64),reviews:{final:{images:[{file:'large.png'},{file:'alias.png'}]}},receipts:{}};
  const html=await renderWorkbench(model,{assetRoot:dir,material});
  const embedded=JSON.parse(html.match(/<script id="workbench-data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(Object.keys(embedded.material.media),['large.png']);assert.equal(embedded.material.media_aliases['alias.png'],'large.png');
  assert.equal(embedded.styles[0].image,'large.png');assert.equal(embedded.previews.final[0].image,'large.png');
  assert.equal(embedded.previews.final[0].image_hash,crypto.createHash('sha256').update(bytes).digest('hex'));
  const preview=Buffer.from(embedded.material.media['large.png'].split(',')[1],'base64'),meta=await sharp(preview).metadata();
  assert(meta.width<=1600&&meta.height<=1000);assert(preview.length<bytes.length/4);
  assert.deepEqual(await fs.readFile(path.join(dir,'large.png')),bytes);
  assert.equal((html.match(/data:image\/(?:png|jpeg);base64,/g)??[]).length,1);
});
