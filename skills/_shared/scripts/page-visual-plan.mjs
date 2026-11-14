import { displayedDesign, validateSourceDisplay } from './source-display.mjs';
import { assert, hash, record, rejectCredentials } from './run-files.mjs';
import { typographyPrompt } from './presentation-typography.mjs';

const text = (v, max = 4000) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
export function validateVisualPlan(design, conclusion) {
  rejectCredentials(design);
  assert(record(design) && design.schema_version === 1 && text(design.intent, 600) && text(design.visual_direction), 'invalid-page-visual-plan');
  assert(Object.keys(design).every(k => ['schema_version','intent','visual_direction','negative_prompt','copy','regions','structured_objects','source_display','source_annotations'].includes(k)), 'unknown-page-visual-plan-field');
  assert(Array.isArray(design.negative_prompt) && design.negative_prompt.length <= 12 && design.negative_prompt.every(v => text(v,300)), 'invalid-visual-exclusions');
  assert(record(design.copy) && text(design.copy.title,200) && design.copy.conclusion === conclusion &&
    Object.keys(design.copy).every(k => ['title','conclusion','body','subtitle','caption','action'].includes(k)) && Object.values(design.copy).every(v => text(v,1000)), 'visual-plan-copy-mismatch');
  assert(Array.isArray(design.regions) && design.regions.length >= 2 && design.regions.length <= 12, 'invalid-visual-regions');
  const ids=new Set(),refs=new Set();
  for(const r of design.regions){
    assert(record(r)&&/^[a-z0-9][a-z0-9-]{0,79}$/.test(r.region_id)&&!ids.has(r.region_id),'invalid-visual-region-id');ids.add(r.region_id);
    assert(Object.keys(r).every(k=>['region_id','role','x','y','width','height','description','content_refs'].includes(k)),'unknown-visual-region-field');
    assert(['title','body','conclusion','source','action','visual'].includes(r.role)&&text(r.description,600),'invalid-visual-region-role');
    const bottom=r.role==='source'?640:608;
    assert(['x','y','width','height'].every(k=>Number.isFinite(r[k]))&&r.x>=0&&r.y>=0&&r.width>=24&&r.height>=18&&r.x+r.width<=1280&&r.y+r.height<=bottom,'visual-region-outside-safe-area');
    assert(Array.isArray(r.content_refs),'visual-content-refs-required');
    if(r.role==='visual')assert(r.content_refs.length===0,'visual-region-cannot-contain-copy');
    else {assert(r.content_refs.length>0&&r.content_refs.every(ref=>Object.hasOwn(design.copy,ref)),'invalid-visual-content-ref');r.content_refs.forEach(ref=>{assert(!refs.has(ref),'duplicate-visual-content-ref');refs.add(ref);});}
  }
  assert(design.regions.some(r=>r.role==='visual')&&Object.keys(design.copy).every(k=>refs.has(k)),'visual-plan-incomplete');
  validateStructuredObjects(design.structured_objects);
  validateSourceDisplay(design);
  for(let i=0;i<design.regions.length;i++)for(const b of design.regions.slice(i+1)){const a=design.regions[i];if(a.role==='source'||b.role==='source')continue;assert(a.x+a.width<=b.x||b.x+b.width<=a.x||a.y+a.height<=b.y||b.y+b.height<=a.y,'visual-regions-overlap');}
  return design;
}

export function validateStructuredObjects(objects) {
  assert(Array.isArray(objects) && objects.length <= 80, 'invalid-structured-object-list');
  const ids=new Set();
  for(const item of objects){
    assert(record(item)&&['flow-node','connector','architecture-node','metric','table','chart','picture','formula'].includes(item.type)&&typeof item.id==='string'&&/^[a-z0-9][a-z0-9-]{0,79}$/.test(item.id)&&!ids.has(item.id),'invalid-structured-object');ids.add(item.id);
    const additions={metric:['value','data_ref'],table:['columns','rows','dataset_id','column_labels','row_indices'],chart:['chart_type','dataset_id','category_column','category_label','value_label','series','row_indices'],picture:['asset_id','fit'],formula:['expression']};
    const fields=item.type==='connector'?['type','id','from','to']:['type','id','label','x','y','width','height',...(additions[item.type]??[])];
    assert(Object.keys(item).every(k=>fields.includes(k)),'unknown-structured-object-field');
    if(item.type==='connector'){assert(typeof item.from==='string'&&typeof item.to==='string'&&item.from!==item.to,'connector-endpoints-required');continue;}
    assert(text(item.label,300)&&['x','y','width','height'].every(k=>Number.isFinite(item[k])&&item[k]>=0),'structured-object-geometry-required');
    assert(item.x+item.width<=1280&&item.y+item.height<=608&&item.width>=48&&item.height>=40,'structured-object-outside-safe-area');
    if(item.type==='metric')assert(text(item.value,120),'metric-value-required');
    if(item.type==='metric'&&item.data_ref)assert(record(item.data_ref)&&Object.keys(item.data_ref).every(k=>['dataset_id','row_index','column'].includes(k))&&text(item.data_ref.dataset_id,80)&&Number.isInteger(item.data_ref.row_index)&&item.data_ref.row_index>=0&&text(item.data_ref.column,120),'invalid-metric-data-reference');
    if(item.type==='table'){
      assert(Array.isArray(item.columns)&&item.columns.length>=1&&item.columns.length<=10&&item.columns.every(c=>text(c,120)),'invalid-structured-table');
      if(item.dataset_id)assert(text(item.dataset_id,80)&&!Object.hasOwn(item,'rows')&&(!item.column_labels||(Array.isArray(item.column_labels)&&item.column_labels.length===item.columns.length&&item.column_labels.every(c=>text(c,120)))),'invalid-dataset-table');
      else assert(!item.column_labels&&!item.row_indices&&Array.isArray(item.rows)&&item.rows.length>=1&&item.rows.length<=20&&item.rows.every(row=>Array.isArray(row)&&row.length===item.columns.length&&row.every(c=>typeof c==='string'&&c.length<=300)),'invalid-structured-table');
    }
    if(item.type==='chart')assert(['line','bar'].includes(item.chart_type)&&text(item.dataset_id,80)&&text(item.category_column,120)&&(!item.category_label||text(item.category_label,120))&&(!item.value_label||text(item.value_label,120))&&Array.isArray(item.series)&&item.series.length>=1&&item.series.length<=4&&item.series.every(s=>record(s)&&Object.keys(s).every(k=>['column','label'].includes(k))&&text(s.column,120)&&(!s.label||text(s.label,120)))&&new Set(item.series.map(s=>s.column)).size===item.series.length,'invalid-structured-chart');
    if(item.row_indices)assert(Array.isArray(item.row_indices)&&item.row_indices.length>0&&item.row_indices.every(i=>Number.isInteger(i)&&i>=0)&&new Set(item.row_indices).size===item.row_indices.length,'invalid-data-row-selection');
    if(item.type==='picture')assert(text(item.asset_id,80)&&(!item.fit||item.fit==='contain'),'invalid-structured-picture');
    if(item.type==='formula')assert(text(item.expression,400),'invalid-structured-formula');
  }
  const nodes=new Map(objects.filter(x=>x.type!=='connector').map(x=>[x.id,x]));
  for(const item of objects.filter(x=>x.type==='connector')){assert(nodes.has(item.from)&&nodes.has(item.to),'connector-target-missing');}
  return objects;
}

export function visualPlanPrompt(design, system, direction) {
  validateVisualPlan(design,design.copy.conclusion);
  design = displayedDesign(design);
  return 'Create a finished 16:9 presentation page, including all supplied visible text, numbers and structured objects.\n'+
    'The fixed-font reference is only a content and layout guide. Follow the presentation typography requirement below.\n'+
    typographyPrompt(system)+'\n'+
    'Preserve exact wording, punctuation, numeric values, units, table cells and relationships; do not invent or omit content.\n'+
    'Coordinates use a 1280x720 planning canvas. Render the page content in its assigned regions.\n'+
    'Approved copy: '+JSON.stringify(design.copy)+'\n'+
    'Approved content regions: '+JSON.stringify(design.regions)+'\n'+
    'Structured objects: '+JSON.stringify(design.structured_objects)+'\n'+
    'Page intent: '+design.intent+'\nVisual direction: '+design.visual_direction+'\n'+
    'Palette: '+JSON.stringify(system.colors)+'\n'+
    'Approved visual style rules (reference measurements do not override the typography requirement): '+JSON.stringify(direction?{name:direction.name,composition:direction.composition,density:direction.density,imagery:direction.imagery,allowed:direction.allowed,forbidden:direction.forbidden}:{})+'\n'+
    'Do not reproduce reference/debug labels or add watermarks.\n'+
    'Page-specific exclusions (never override required approved content): '+design.negative_prompt.filter(value => !/(?:^(?:text|numbers?|letters?|words?|labels?|citations?|文字|文本|数字|字母|标签|引用)$)|(?:\b(?:no|without|avoid|exclude|do not(?: generate| render| draw)?)\b.*\b(?:text|numbers?|letters?|words?|labels?|citations?)\b)|(?:(?:禁止|不要|不生成|避免|无)(?:任何)?(?:文字|文本|数字|字母|标签|引用))/i.test(value.trim())).join('; ');
}

export const visualPlanHash = design => hash(design);
