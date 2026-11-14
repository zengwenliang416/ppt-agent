import { sourceDisplay } from './source-display.mjs';
import { assert, hash, readBytes, readJson, writeBytes } from './run-files.mjs';
import { bytesHash } from '../../ppt-imagegen/scripts/images-provider.mjs';
import { visualPlanPrompt } from './page-visual-plan.mjs';
import { scopedReferencePermission } from './material-reference-grants.mjs';

export const FULL_PAGE_CONTRACT = 'full-page-text-v1';
export const FULL_PAGE_DATA_SCOPE = 'full-page-content-layout-and-reference-image';
export function assertFullPage(value) {
  assert(value?.pipeline_contract === FULL_PAGE_CONTRACT, 'full-page-contract-mismatch-replan-required');
}

// Authoritative semantics remain separate from model pixels. No OCR result may
// replace these values; reviewers compare the model page against this manifest.
export function fullPageContent(recipe) {
  const display = sourceDisplay(recipe);
  const scene = structuredClone(recipe.structured_scene ?? {});
  if (display === 'hide') {
    delete scene.data_bindings;
    for (const item of [...(scene.tables ?? []), ...(scene.charts ?? []), ...(scene.pictures ?? [])]) {
      delete item.source;
      if (scene.pictures?.includes(item)) { delete item.credit; delete item.source_file; delete item.asset_id; delete item.caption; }
    }
  }
  for (const picture of scene.pictures ?? []) { delete picture.source_file; delete picture.source; }
  const sourceSceneHash = scene.scene_hash; delete scene.scene_hash;
  const sources = (display === 'hide' ? [] : recipe.source_evidence ?? []).map(source => ({
    source_id: source.source_id, label: source.label, title: source.title, publisher: source.publisher,
    ...(typeof source.location === 'string' && /^https?:\/\//i.test(source.location)
      ? { location: source.location } : { location_scope: 'local-not-transmitted' }),
    claim_ids: source.claim_ids ?? [], dataset_ids: source.dataset_ids ?? [], asset_ids: source.asset_ids ?? []
  }));
  return { source_display: display, ...(recipe.typography ? { typography: recipe.typography } : {}), copy: recipe.copy, citations: recipe.text_layers.filter(x => x.id === 'citations').map(x => x.text),
    source_evidence: sources, structured_scene: scene, source_scene_hash: sourceSceneHash ?? null,
    content_authority: 'approved-page-spec', local_text_role: 'reference-only', reference_geometry_role: 'content-placement-guide', reference_fonts_role: 'not-final-font-requirement' };
}
export function fullPagePrompt(recipe, system, style) {
  return visualPlanPrompt(recipe.visual_plan, system, style) + '\n' +
    'Authoritative full page content (resolved table/chart data and units; source references only when source_display is show):\n' +
    JSON.stringify(fullPageContent(recipe)) + '\n' +
    (sourceDisplay(recipe) === 'hide' ? 'Do not add citation numbers, source footers, source URLs, attribution or credit lines. Preserve the supplied context, units, sample sizes, cutoff dates, conceptual labels and limitations. Internal evidence is not visible page content.\n' : 'Render the supplied source citations and attribution as visible content.\n') +
    'Render every required text and numeric item accurately in the image itself. The pipeline will not overlay local glyphs afterwards.\n' +
    'Use the attached content-layout-reference for content and placement; scene font sizes and fixed font are reference measurements. Follow the separately stated Chinese/Latin typography requirement while preserving every authoritative text and numeric value.';
}

export async function assertProviderAssetPermissions(root, recipe, scope) {
  const visibleAssets = recipe.structured_scene?.pictures ? recipe.structured_scene.pictures.map(p => p.asset_id) : recipe.asset_ids ?? [];
  if (!visibleAssets.length) return [];
  const policies = await readJson(root, 'materials/asset-usage-policy.json');
  const grants = [];
  for (const id of visibleAssets) {
    const policy = policies.find(x => x.asset_id === id);
    const eligible = policy?.sensitivity === 'public' && ['authorized', 'open'].includes(policy?.license);
    const grant = eligible && policy.permissions.provider_reference !== true ?
      await scopedReferencePermission(root, recipe, id, scope) : null;
    assert(eligible && (policy.permissions.provider_reference === true || grant),
      'provider-reference-asset-permission-required:' + id);
    if (grant) grants.push(grant);
  }
  return [...new Set(grants)];
}

// Reuse the exact measured reference glyphs, excluding UI diagnostics, and the
// shared structured scene raster. This is an upload input, never the final page.
export async function contentLayoutReference(root, page, recipe, system, sharp, scope) {
  const grants = await assertProviderAssetPermissions(root, recipe, scope);
  const source = await readBytes(root, page.files.content);
  const structured = await readBytes(root, page.files.structured);
  assert(bytesHash(source) === recipe.content_layer_hash && bytesHash(structured) === recipe.structured_layer_hash,
    'reference-source-changed');
  const parts = [...source.toString().matchAll(/<image x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)" href="data:image\/png;base64,([A-Za-z0-9+/=]+)"\/>/g)];
  assert(parts.length === recipe.text_layers.length && recipe.text_layers.every(x => !x.overflow), 'reference-content-overflow');
  const glyphs = parts.filter((part, index) => {
    const layer = recipe.text_layers[index];
    assert(bytesHash(Buffer.from(part[5], 'base64')) === layer.png_hash, 'reference-glyph-changed');
    return !['placeholder', 'issues'].includes(layer.id);
  }).map(x => x[0]).join('');
  const content = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720">' + glyphs + '</svg>');
  const png = await sharp({create:{width:1280,height:720,channels:4,background:system.colors.paper}})
    .composite([{input:structured},{input:content}]).png().toBuffer();
  return referenceImage(png, 'content-layout-reference', { source_recipe_hash: hash(recipe), asset_ids: recipe.structured_scene?.pictures?.map(p => p.asset_id) ?? recipe.asset_ids ?? [],
    ...(grants.length ? { permission_grant_hashes: grants } : {}) });
}
export function referenceImage(bytes, role, provenance = {}) {
  const sha256 = bytesHash(bytes);
  return { descriptor: { path: 'imagegen/references/' + sha256 + '.png', sha256,
    mime_type: 'image/png', role, ...provenance }, bytes };
}
export async function saveReferenceImages(root, images) {
  for (const image of images) {
    assert(bytesHash(image.bytes) === image.descriptor.sha256, 'reference-image-changed');
    let existing;
    try { existing = await readBytes(root, image.descriptor.path); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (existing) assert(existing.equals(image.bytes) && bytesHash(existing) === image.descriptor.sha256, 'reference-image-changed');
    else await writeBytes(root, image.descriptor.path, image.bytes);
  }
}
export function transportReferences(images) {
  return images.map(({descriptor,bytes}) => ({...descriptor,bytes}));
}

export async function verifyReferenceImages(root, descriptors) {
  for (const descriptor of descriptors) {
    const bytes = await readBytes(root, descriptor.path);
    assert(bytesHash(bytes) === descriptor.sha256, 'reference-image-changed');
  }
}

// HTML multipart form encoding canonicalizes field newlines to CRLF. Bind
// exactly those bytes in the reviewed payload and prompt hash.
export const multipartText = value => value.replace(/\r?\n/g, '\r\n');
