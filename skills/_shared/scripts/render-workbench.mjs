import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { assert, record, rejectCredentials, readBytes, failureCode, hash } from './run-files.mjs';
import { validateVisualPlan } from './page-visual-plan.mjs';
import { displayedDesign } from './source-display.mjs';
import { storyboardScene } from './storyboard-scene.mjs';
import { validateLayoutSystem } from '../../ppt-imagegen/scripts/layout-tokens.mjs';
import { runtimeNodeModules } from './runtime-context.mjs';

const assets = fileURLToPath(new URL('../assets/', import.meta.url));
const text = (v, limit = 2000) => typeof v === 'string' && v.length <= limit && !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v);
const required = (v, limit) => text(v, limit) && v.trim().length > 0;
const id = v => typeof v === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(v);
const keys = (value, allowed) => record(value) && Object.keys(value).every(k => allowed.includes(k));
const list = (value, limit) => Array.isArray(value) && value.length <= limit;
const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeImage = v => typeof v === 'string' && v.length < 500 && !path.isAbsolute(v) &&
  v.split('/').every(p => p && p !== '.' && p !== '..' && !/[\\:#?\x00-\x1f]/.test(p)) && /\.(png|jpg|jpeg|webp)$/i.test(v);
const INTAKE_FIELDS = {
  purpose: ['text', true], audience: ['text', true], page_budget: ['number', true], duration_minutes: ['number', true],
  language: ['text', true], exclusions: ['text', false], use_context: ['text', true], time_range: ['text', true],
  source_policy: ['text', true], confidentiality: ['select', true],
};

export function validateWorkbench(input) {
  rejectCredentials(input);
  assert(keys(input, ['schema_version', 'title', 'summary', 'demo', 'brief', 'sources', 'styles', 'chapters', 'previews', 'deliverables', 'intake', 'runtime']) && input.schema_version === 1, 'invalid-workbench-schema');
  assert(required(input.title, 160) && text(input.summary ?? '') && typeof input.demo === 'boolean', 'invalid-workbench-project');
  assert(list(input.brief, 20) && input.brief.every(p => keys(p, ['label', 'value']) && required(p.label, 60) && text(p.value, 500)), 'invalid-workbench-brief');
  assert(list(input.sources, 100) && input.sources.every(s => keys(s, ['id', 'title', 'note', 'reference']) && id(s.id) && required(s.title, 160) && text(s.note ?? '') && text(s.reference ?? '', 500)), 'invalid-workbench-sources');
  assert(list(input.styles, 6) && input.styles.every(s => keys(s, ['id', 'title', 'note', 'image']) && id(s.id) && required(s.title, 100) && text(s.note ?? '') && (s.image === undefined || safeImage(s.image))), 'invalid-workbench-styles');
  assert(list(input.chapters, 12), 'invalid-workbench-chapters');
  const pages = [], chapterIds = new Set();
  for (const c of input.chapters) {
    assert(keys(c, ['id', 'title', 'summary', 'pages']) && id(c.id) && !chapterIds.has(c.id) && required(c.title, 100) && text(c.summary ?? '') && list(c.pages, 50), 'invalid-workbench-chapter');
    chapterIds.add(c.id);
    for (const p of c.pages) {
      assert(keys(p, ['id', 'title', 'summary', 'notes', 'layout', 'evidence_ids', 'image', 'visual_plan', 'layout_system']) && id(p.id) && required(p.title, 160) &&
        ['summary', 'notes', 'layout'].every(k => text(p[k] ?? '')) && (p.image === undefined || safeImage(p.image)) &&
        (p.evidence_ids === undefined || list(p.evidence_ids, 30) && p.evidence_ids.every(id)), 'invalid-workbench-page');
      if(p.visual_plan){validateVisualPlan(p.visual_plan,p.visual_plan.copy?.conclusion);validateLayoutSystem(p.layout_system);}
      pages.push(p);
    }
  }
  assert(pages.length <= 150 && new Set(pages.map(p => p.id)).size === pages.length, 'duplicate-or-too-many-workbench-pages');
  for (const records of [input.sources, input.styles]) assert(new Set(records.map(r => r.id)).size === records.length, 'duplicate-workbench-id');
  const sourceIds = new Set(input.sources.map(s => s.id));
  assert(pages.every(p => (p.evidence_ids ?? []).every(e => sourceIds.has(e))), 'unknown-workbench-evidence');
  assert(keys(input.previews, ['layout', 'final', 'editable']), 'invalid-workbench-previews');
  const pageIds = new Set(pages.map(p => p.id));
  for (const stage of ['layout', 'final', 'editable']) {
    const previews = input.previews[stage];
    assert(list(previews, 150) && new Set(previews.map(p => p.page_id)).size === previews.length && previews.every(p =>
      keys(p, ['page_id', 'image', 'note', 'placeholder', 'issues']) && pageIds.has(p.page_id) && safeImage(p.image) && text(p.note ?? '') &&
      (p.placeholder === undefined || stage === 'layout' && p.placeholder === true) &&
      (p.issues === undefined || list(p.issues, 100) && p.issues.every(i => text(i)))), 'invalid-workbench-preview');
  }
  assert(list(input.deliverables, 8) && input.deliverables.every(f => keys(f, ['title', 'kind', 'reference']) && required(f.title, 160) && required(f.kind, 30) && text(f.reference ?? '', 500)), 'invalid-workbench-deliverables');
  if (input.intake !== undefined) {
    const intake = input.intake;
    assert(keys(intake, ['stage', 'review_hash', 'fields']) && intake.stage === 'brief' && /^[a-f0-9]{64}$/.test(intake.review_hash) && list(intake.fields, 10), 'invalid-workbench-intake');
    const names = new Set();
    for (const field of intake.fields) {
      const spec = INTAKE_FIELDS[field.name];
      const valueKey = field.value === undefined ? [] : ['value'];
      const optionKey = spec?.[0] === 'select' ? ['options'] : [];
      assert(spec && keys(field, ['name', 'label', 'kind', 'required', 'status', ...valueKey, ...optionKey]) && field.kind === spec[0] && field.required === spec[1] &&
        ['missing', 'model_suggestion'].includes(field.status) && required(field.label, 40) && !names.has(field.name), 'invalid-workbench-intake');
      names.add(field.name);
      if (field.kind === 'select') assert(Array.isArray(field.options) && field.options.join() === 'public,private,sensitive', 'invalid-workbench-intake');
      if (field.value !== undefined) assert(field.kind === 'number' ? Number.isInteger(field.value) && field.value > 0 : text(field.value, 500), 'invalid-workbench-intake');
    }
  }
  assert(!/(?:\/(?:Users|Volumes|private|home)\/|[A-Za-z]:\\)/.test(JSON.stringify(input)), 'workbench-private-path-forbidden');
  if (input.runtime) assert(keys(input.runtime, ['brief_status', 'run_id', 'snapshot_hash', 'narrative_locked', 'style_locked', 'reviews', 'feedback', 'stage', 'layout_calibration_page_ids']) &&
    (input.runtime.brief_status===undefined||['待填写','待确认','已确认'].includes(input.runtime.brief_status)) && id(input.runtime.run_id) && /^[a-f0-9]{64}$/.test(input.runtime.snapshot_hash) && !input.demo &&
    typeof input.runtime.narrative_locked === 'boolean' && typeof input.runtime.style_locked === 'boolean' &&
    (input.runtime.layout_calibration_page_ids === undefined || list(input.runtime.layout_calibration_page_ids, 3) &&
      input.runtime.layout_calibration_page_ids.length === 3 && new Set(input.runtime.layout_calibration_page_ids).size === 3 &&
      input.runtime.layout_calibration_page_ids.every(value => pageIds.has(value))) &&
    list(input.runtime.reviews, 10) && list(input.runtime.feedback, 1000) && text(input.runtime.stage), 'invalid-workbench-runtime');
  return structuredClone(input);
}

export async function renderWorkbench(input, { assetRoot, live = false, material = null } = {}) {
  const model = validateWorkbench(input);
  for(const page of model.chapters.flatMap(c=>c.pages))if(page.visual_plan){
    // validateWorkbench cloned and validated the canonical design above. Project
    // only this render copy, before thumbnails and their structured scenes consume it.
    page.visual_plan=displayedDesign(page.visual_plan);
    page.structured_scene=storyboardScene(page.visual_plan.structured_objects,page.layout_system);
  }
  model.structure_hash = hash(model.chapters.map(chapter => ({ id: chapter.id, title: chapter.title, summary: chapter.summary ?? '', pages: chapter.pages.map(page => ({ id: page.id, title: page.title, summary: page.summary ?? '' })) })));
  if (model.runtime) model.structure_hash = model.runtime.snapshot_hash;
  if (live) { assert(model.runtime, 'live-workbench-requires-run'); model.live = true; }
  if (material) {
    assert(model.runtime && /^[a-f0-9]{64}$/.test(material.id), 'material-workbench-requires-run');
    rejectCredentials(material);
    model.material = { id: material.id, reviews: material.reviews, request_scopes: material.request_scopes ?? {}, receipts: material.receipts, state_hash: material.state_hash ?? hash(material.state ?? null), ...(material.font_report ? { font_report: material.font_report } : {}), ...(material.canonical_path ? { canonical_path: material.canonical_path } : {}) };
  }
  const media = [...model.styles, ...model.chapters.flatMap(c => c.pages), ...Object.values(model.previews).flat()];
  const reviewMedia = new Map();
  if(material) for(const view of Object.values(material.reviews)) for(const img of view.images) {
    assert(safeImage(img.file), 'invalid-material-image');
    if(!reviewMedia.has(img.file)) reviewMedia.set(img.file, { image: img.file });
  }
  media.push(...reviewMedia.values());
  let total = 0;
  const loaded = new Map(), hashes = new Map(), contentFiles = new Map(), aliases = {};
  for (const item of media) {
    if (!item.image) continue;
    assert(assetRoot, 'workbench-asset-root-required');
    if (!loaded.has(item.image)) {
      const root = await fs.realpath(assetRoot), bytes = await readBytes(root, item.image, (live || material ? 64 : 8) * 1024 * 1024);
      const png = bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
      const jpg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
      const webp = bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
      assert(png || jpg || webp, 'workbench-raster-required');
      const contentHash = crypto.createHash('sha256').update(bytes).digest('hex');
      hashes.set(item.image, contentHash);
      if (material && contentFiles.has(contentHash)) {
        aliases[item.image] = contentFiles.get(contentHash);
        loaded.set(item.image, loaded.get(aliases[item.image]));
        if (item.page_id) item.image_hash = contentHash;
        continue;
      }
      contentFiles.set(contentHash, item.image);
      let preview=bytes,mime=png?'png':jpg?'jpeg':'webp';
      if(material && bytes.length>256*1024){
        const modules=runtimeNodeModules();assert(modules,'material-image-runtime-required');
        const sharp=createRequire(path.join(modules,'.material-preview.cjs'))('sharp');
        // Palette quantization is disproportionately expensive for model images.
        // Try a fast lossless preview, then the existing bounded JPEG fallback.
        preview=await sharp(bytes,{limitInputPixels:80_000_000}).resize({width:1600,height:1000,fit:'inside',withoutEnlargement:true}).png({compressionLevel:1}).toBuffer();
        if(preview.length>512*1024){preview=await sharp(bytes,{limitInputPixels:80_000_000}).resize({width:1600,height:1000,fit:'inside',withoutEnlargement:true}).flatten({background:'#ffffff'}).jpeg({quality:85}).toBuffer();mime='jpeg';}
        else mime='png';
      }
      loaded.set(item.image, live && !material ? '/artifact/' + item.image.split('/').map(encodeURIComponent).join('/') : 'data:image/' + mime + ';base64,' + preview.toString('base64'));
      if(material){total+=loaded.get(item.image).length;assert(total<=48*1024*1024,'workbench-media-too-large');}
    }
    // Repeated images are repeated in the inline JSON too; cap the actual payload.
    if(!material)total += loaded.get(item.image).length;
    assert(total <= 48 * 1024 * 1024, 'workbench-media-too-large');
    if (item.page_id) item.image_hash = hashes.get(item.image);
    if(!material)item.image = loaded.get(item.image);
  }
  if(material) { model.material.media = Object.fromEntries([...loaded].filter(([file]) => !Object.hasOwn(aliases, file))); model.material.media_aliases = aliases; }
  const session = material ? material.state ?? { schema_version: 1, run_id: model.runtime.run_id, material_id: material.id, updated_at: '1970-01-01T00:00:00.000Z', drafts: {}, submission: null } : null;
  const json = value => JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  const replacements = {
    TITLE: escape(model.title), DATA: json(model), STATE: json(session),
    CSS: await fs.readFile(path.join(assets, 'workbench.css'), 'utf8'), SCRIPT: (material ? await fs.readFile(path.join(assets, 'workbench-material.js'), 'utf8')+'\n' : '') + await fs.readFile(path.join(assets,'workbench-storyboard.js'),'utf8')+'\n'+(live ? await fs.readFile(path.join(assets, 'workbench-live.js'), 'utf8') + '\n' : '') + (material || live ? await fs.readFile(path.join(assets,'workbench-review.js'),'utf8') + '\n' : '') + await fs.readFile(path.join(assets, 'workbench.js'), 'utf8'),
  };
  const html = (await fs.readFile(path.join(assets, 'workbench-template.html'), 'utf8')).replace(/\{\{(TITLE|DATA|STATE|CSS|SCRIPT)\}\}/g, (_, key) => replacements[key]);
  return live ? html.replace("connect-src 'none'", "connect-src 'self'").replace('img-src data:', "img-src 'self' data:") : html;
}

export async function buildWorkbench({ input, output, assetRoot }) {
  const file = path.resolve(input), target = path.resolve(output);
  assert(/\.html$/i.test(target) && target !== file, 'workbench-html-output-required');
  const raw = await readBytes(path.dirname(file), path.basename(file), 1024 * 1024);
  const html = await renderWorkbench(JSON.parse(raw.toString('utf8')), { assetRoot });
  await fs.mkdir(path.dirname(target), { recursive: true });
  // Never replace an existing workbench or any live Run artifact implicitly.
  await fs.writeFile(target, html, { flag: 'wx', mode: 0o600 });
  return { output: target, standalone: true, read_only: true, provider_requests: 0, approvals_written: 0 };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  Promise.resolve().then(async () => {
    const args = process.argv.slice(2), options = {};
    for (let i = 0; i < args.length; i += 2) {
      assert(['--input', '--output', '--asset-root'].includes(args[i]) && args[i + 1] && !Object.hasOwn(options, args[i]), 'invalid-workbench-command');
      options[args[i]] = args[i + 1];
    }
    assert(options['--input'] && options['--output'], 'workbench-input-output-required');
    return buildWorkbench({ input: options['--input'], output: options['--output'], assetRoot: options['--asset-root'] });
  }).then(result => process.stdout.write(JSON.stringify(result) + '\n')).catch(e => { process.stderr.write(JSON.stringify({ error: failureCode(e) }) + '\n'); process.exitCode = 1; });
}
