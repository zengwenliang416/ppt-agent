import { assert, hash, record, rejectCredentials } from './run-files.mjs';

const text = (v, max = 4000) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
export function validateVisualPlan(design, conclusion) {
  rejectCredentials(design);
  assert(record(design) && design.schema_version === 1 && text(design.intent, 600) && text(design.visual_direction), 'invalid-page-visual-plan');
  assert(Object.keys(design).every(k => ['schema_version','intent','visual_direction','negative_prompt','copy','regions','structured_objects'].includes(k)), 'unknown-page-visual-plan-field');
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
  for(let i=0;i<design.regions.length;i++)for(const b of design.regions.slice(i+1)){const a=design.regions[i];if(a.role==='source'||b.role==='source')continue;assert(a.x+a.width<=b.x||b.x+b.width<=a.x||a.y+a.height<=b.y||b.y+b.height<=a.y,'visual-regions-overlap');}
  return design;
}

export function validateStructuredObjects(objects) {
  assert(Array.isArray(objects) && objects.length <= 80, 'invalid-structured-object-list');
  const ids=new Set();
  for(const item of objects){
    assert(record(item)&&['flow-node','connector','architecture-node','metric','table'].includes(item.type)&&typeof item.id==='string'&&/^[a-z0-9][a-z0-9-]{0,79}$/.test(item.id)&&!ids.has(item.id),'invalid-structured-object');ids.add(item.id);
    const fields=item.type==='connector'?['type','id','from','to']:['type','id','label','x','y','width','height',...(item.type==='metric'?['value']:[]),...(item.type==='table'?['columns','rows']:[])];
    assert(Object.keys(item).every(k=>fields.includes(k)),'unknown-structured-object-field');
    if(item.type==='connector'){assert(typeof item.from==='string'&&typeof item.to==='string'&&item.from!==item.to,'connector-endpoints-required');continue;}
    assert(text(item.label,300)&&['x','y','width','height'].every(k=>Number.isFinite(item[k])&&item[k]>=0),'structured-object-geometry-required');
    assert(item.x+item.width<=1280&&item.y+item.height<=608&&item.width>=48&&item.height>=40,'structured-object-outside-safe-area');
    if(item.type==='metric')assert(text(item.value,120),'metric-value-required');
    if(item.type==='table')assert(Array.isArray(item.columns)&&item.columns.length>=2&&item.columns.length<=6&&item.columns.every(c=>text(c,120))&&Array.isArray(item.rows)&&item.rows.length>=1&&item.rows.length<=10&&item.rows.every(row=>Array.isArray(row)&&row.length===item.columns.length&&row.every(c=>typeof c==='string'&&c.length<=300)),'invalid-structured-table');
  }
  const nodes=new Map(objects.filter(x=>x.type!=='connector').map(x=>[x.id,x]));
  for(const item of objects.filter(x=>x.type==='connector')){assert(nodes.has(item.from)&&nodes.has(item.to),'connector-target-missing');}
  return objects;
}

export function visualPlanPrompt(design, system, direction) {
  validateVisualPlan(design,design.copy.conclusion);
  return 'Create only a 16:9 slide background / visual layer, not a finished slide.\n'+
    'Do not generate any text, letters, numbers, data values, chart labels, citations, logos or watermarks. Exact copy is composited locally.\n'+
    'Coordinates use a 1280x720 planning canvas; keep y=620..720 quiet for citations and review markers.\n'+
    'Keep these text regions free of subjects: '+JSON.stringify(design.regions.filter(r=>r.role!=='visual').map(({x,y,width,height})=>({x,y,width,height})))+'\n'+
    'Page intent: '+design.intent+'\nVisual direction: '+design.visual_direction+'\n'+
    'Place visual subjects ONLY in these regions: '+JSON.stringify(design.regions.filter(r=>r.role==='visual').map(({content_refs,...r})=>r))+'\n'+
    'Palette: '+JSON.stringify(system.colors)+'\n'+
    'Approved style rules: '+JSON.stringify(direction?{name:direction.name,composition:direction.composition,density:direction.density,imagery:direction.imagery,allowed:direction.allowed,forbidden:direction.forbidden}:{})+'\n'+
    'Use the page-specific region geometry above. The style reference is a visual language, not a repeated page template.\n'+
    'Structured objects are composited locally; never draw their labels or connectors in the image layer.\n'+
    'Avoid: '+design.negative_prompt.join('; ');
}

export const visualPlanHash = design => hash(design);
