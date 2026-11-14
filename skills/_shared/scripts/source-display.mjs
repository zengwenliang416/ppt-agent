import { assert, record, hash } from './run-files.mjs';

// Presentation is a projection. The approved design and research ledger remain
// intact; source-like regions are never classified by their geometry or name.
export const sourceDisplay = design => design?.source_display ?? 'show';
const kinds = ['source', 'context', 'mixed'];
export function validateSourceDisplay(design) {
  assert(['show', 'hide'].includes(sourceDisplay(design)), 'invalid-source-display');
  const annotations = design.source_annotations ?? {};
  assert(record(annotations) && Object.keys(annotations).every(k => ['copy','objects','table_columns'].includes(k)), 'invalid-source-annotations');
  for (const key of ['copy','objects','table_columns']) assert(!annotations[key] || record(annotations[key]), 'invalid-source-annotations');
  for (const [key, value] of Object.entries(annotations.copy ?? {})) {
    assert(Object.hasOwn(design.copy, key) && record(value) && kinds.includes(value.kind) &&
      Object.keys(value).every(k => ['kind','visible_text'].includes(k)), 'invalid-copy-source-annotation');
    if (value.kind === 'mixed') assert(typeof value.visible_text === 'string' && value.visible_text.trim() && value.visible_text.length <= 1000,
      'mixed-source-visible-text-required');
    else assert(!Object.hasOwn(value,'visible_text'), 'unexpected-source-visible-text');
    assert(!['title','conclusion'].includes(key) || value.kind === 'context', 'source-display-cannot-rewrite-page-thesis');
  }
  const objects = new Map(design.structured_objects.map(o => [o.id,o]));
  for (const [id, value] of Object.entries(annotations.objects ?? {})) assert(objects.has(id) && record(value) &&
    Object.keys(value).length === 1 && ['source','context'].includes(value.kind), 'invalid-object-source-annotation');
  for (const [id, columns] of Object.entries(annotations.table_columns ?? {})) {
    const object = objects.get(id);
    assert(object?.type === 'table' && Array.isArray(columns) && columns.length && new Set(columns).size === columns.length &&
      columns.every(i => Number.isInteger(i) && i >= 0 && i < object.columns.length) && columns.length < object.columns.length,
      'invalid-source-table-columns');
  }
  if (sourceDisplay(design) === 'hide') {
    const ambiguous = new Set([...(Object.hasOwn(design.copy,'caption') ? ['caption'] : []),
      ...design.regions.filter(r => r.role === 'source').flatMap(r => r.content_refs)]);
    for (const ref of ambiguous) assert(annotations.copy?.[ref], 'source-semantics-required:' + ref);
  }
}

export function displayedDesign(design) {
  validateSourceDisplay(design);
  const visible = structuredClone(design), annotations = design.source_annotations ?? {};
  delete visible.source_annotations;
  if (sourceDisplay(design) !== 'hide') return visible;
  for (const [key, value] of Object.entries(annotations.copy ?? {})) {
    if (value.kind === 'source') delete visible.copy[key];
    if (value.kind === 'mixed') visible.copy[key] = value.visible_text;
  }
  visible.regions = visible.regions.map(r => ({...r,content_refs:r.content_refs.filter(ref => Object.hasOwn(visible.copy,ref))}))
    .filter(r => r.role === 'visual' || r.content_refs.length);
  const hidden = new Set(Object.entries(annotations.objects ?? {}).filter(([,v]) => v.kind === 'source').map(([id]) => id));
  visible.structured_objects = visible.structured_objects.filter(o => !hidden.has(o.id) &&
    !(o.type === 'connector' && (hidden.has(o.from) || hidden.has(o.to))));
  for (const object of visible.structured_objects) {
    const columns = annotations.table_columns?.[object.id];
    if (!columns) continue;
    object.columns = object.columns.filter((_,i) => !columns.includes(i));
    if (object.column_labels) object.column_labels = object.column_labels.filter((_,i) => !columns.includes(i));
    if (object.rows) object.rows = object.rows.map(row => row.filter((_,i) => !columns.includes(i)));
  }
  return visible;
}

// Resolve original material first, then remove only explicitly classified
// presentation objects. Hidden data bindings remain in evidence_scene.
export function displayedScene(scene, design) {
  validateSourceDisplay(design);
  if (sourceDisplay(design) !== 'hide') return scene;
  const visible = structuredClone(scene), annotations = design.source_annotations ?? {};
  const ids = new Set(displayedDesign(design).structured_objects.map(o => o.id));
  const hidden = design.structured_objects.filter(o => !ids.has(o.id)).map(o => o.id);
  // Generated text IDs inherit an object prefix. Prefer the longest matching
  // owner so hiding `node` cannot erase an independent `node-detail` object.
  const owners = design.structured_objects.map(o => o.id).sort((a,b) => b.length-a.length);
  const belongs = id => hidden.includes(owners.find(key => id === key || id.startsWith(key + '-')));
  for (const kind of ['shapes','texts','tables','charts','pictures','formulas']) visible[kind] = (visible[kind] ?? []).filter(o => !belongs(o.id));
  const credits = new Set((visible.pictures ?? []).map(p => p.id + '-credit'));
  visible.texts = visible.texts.filter(t => !credits.has(t.id));
  for (const table of visible.tables) {
    const columns = annotations.table_columns?.[table.id];
    if (!columns) continue;
    table.rows = table.rows.map(row => row.filter((_,i) => !columns.includes(i)));
    table.column_widths = table.rows[0].map(() => table.box.width / table.rows[0].length);
  }
  visible.data_bindings = (visible.data_bindings ?? []).filter(b => ids.has(b.object_id));
  delete visible.scene_hash;
  visible.source_display = 'hide';
  return {...visible, scene_hash:hash(visible)};
}

export function contentLayerIds(recipe, diagnostics = false) {
  const ids = recipe.regions.map(r => r.region_id);
  if (sourceDisplay(recipe) === 'show') ids.push('citations');
  return diagnostics ? ['placeholder', ...ids, 'issues'] : ids;
}
