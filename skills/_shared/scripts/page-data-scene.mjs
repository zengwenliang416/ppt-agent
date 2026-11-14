import crypto from 'node:crypto';
import { assert, hash, readBytes } from './run-files.mjs';
import { structuredScene, sealStructuredScene } from './structured-scene.mjs';

const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const cell=value=>value===null?'—':String(value);

// A page's dataset_ids are evidence links, not chart column/aggregation choices.
// Render only explicit bindings from its approved structured_objects.
export async function pageStructuredScene(ctx,page,system,rt) {
  const resolved={},bindings=[],usedData=new Set(),usedAssets=new Set();
  const datasetFor=(id,objectId)=>{
    assert(page.dataset_ids.includes(id),'structured-dataset-not-assigned-to-page');
    const dataset=ctx.pack.datasets.find(d=>d.dataset_id===id);
    assert(dataset&&Array.isArray(dataset.rows)&&hash(dataset.rows)===dataset.output_hash,'structured-dataset-changed');
    usedData.add(id);
    bindings.push({object_id:objectId,kind:'dataset',dataset_id:id,dataset_hash:hash(dataset),output_hash:dataset.output_hash});
    return dataset;
  };
  const rowsFor=(item,data)=>{
    const indices=item.row_indices??data.rows.map((_,i)=>i);
    assert(indices.every(i=>i<data.rows.length),'structured-data-row-out-of-range');
    return {rows:indices.map(i=>data.rows[i]),indices};
  };
  for(const item of page.visual_plan.structured_objects) {
    if(item.type==='chart'||(item.type==='table'&&item.dataset_id)) {
      const data=datasetFor(item.dataset_id,item.id),{rows,indices}=rowsFor(item,data);
      const source={dataset_id:data.dataset_id,dataset_hash:hash(data),output_hash:data.output_hash,column_units:data.output_units,row_indices:indices,source_ids:data.source_ids,claim_ids:data.claim_ids};
      if(item.type==='chart') {
        assert(data.columns.includes(item.category_column)&&item.series.every(s=>data.columns.includes(s.column)),'chart-column-missing');
        assert(rows.length<=10000,'chart-point-limit');
        assert(rows.every(row=>row[item.category_column]!==null),'chart-category-missing');
        const units=item.series.map(s=>data.output_units[s.column]??data.column_units?.[s.column]);
        assert(units.every(u=>typeof u==='string'&&u.length)&&new Set(units).size===1,'chart-series-unit-mismatch');
        const series=item.series.map(s=>({name:s.label??s.column,values:rows.map(r=>r[s.column])}));
        assert(series.every(s=>s.values.every(v=>(typeof v==='number'&&Number.isFinite(v))||(v===null&&data.missing_policy==='keep-null'))),'chart-numeric-values-required');
        resolved[item.id]={kind:'chart',categories:rows.map(r=>cell(r[item.category_column])),series,unit:units[0],source:{...source,category_column:item.category_column,series_columns:item.series.map(s=>s.column)}};
      } else {
        assert(item.columns.every(c=>data.columns.includes(c)),'table-column-missing');
        assert(rows.length<=20,'table-row-limit-select-explicit-rows');
        const labels=item.column_labels??item.columns;
        const headers=item.columns.map((c,i)=>labels[i]+(data.output_units[c]?' ('+data.output_units[c]+')':''));
        resolved[item.id]={kind:'table',rows:[headers,...rows.map(row=>item.columns.map(c=>cell(row[c])))],source:{...source,columns:item.columns}};
      }
    }
    if(item.type==='metric'&&item.data_ref) {
      const ref=item.data_ref,data=datasetFor(ref.dataset_id,item.id);
      assert(data.columns.includes(ref.column)&&ref.row_index<data.rows.length,'metric-data-reference-missing');
      const value=data.rows[ref.row_index][ref.column],unit=data.output_units[ref.column]??data.column_units?.[ref.column]??'';
      assert(value!==null&&[cell(value),cell(value)+unit,cell(value)+' '+unit].includes(item.value),'metric-value-does-not-match-dataset');
      bindings.at(-1).column=ref.column;bindings.at(-1).row_index=ref.row_index;bindings.at(-1).value=value;bindings.at(-1).unit=unit;
    }
    if(item.type==='picture') {
      assert(page.asset_ids.includes(item.asset_id),'structured-asset-not-assigned-to-page');
      const asset=ctx.pack.inventory.find(a=>a.asset_id===item.asset_id),snapshot=ctx.pack.snapshots.find(a=>a.asset_id===item.asset_id);
      assert(asset&&snapshot&&asset.permissions.final_embed&&asset.permissions.local_analysis&&asset.license!=='unknown'&&asset.sensitivity==='public','picture-asset-not-usable');
      assert(snapshot.file.startsWith('materials/snapshots/')&&snapshot.source_hash===asset.content_hash&&snapshot.snapshot_hash===asset.content_hash,'picture-snapshot-lineage-mismatch');
      const bytes=await readBytes(ctx.root,snapshot.file);
      assert(digest(bytes)===snapshot.snapshot_hash,'picture-source-changed');
      const metadata=await rt.sharp(bytes).metadata();
      assert(['png','jpeg'].includes(metadata.format)&&metadata.width>0&&metadata.height>0&&(!metadata.pages||metadata.pages===1),'picture-format-not-supported');
      assert(!metadata.orientation||metadata.orientation===1,'picture-orientation-normalization-required');
      resolved[item.id]={kind:'picture',asset_id:item.asset_id,source_file:snapshot.file,source_hash:snapshot.source_hash,source_dimensions:{width:metadata.width,height:metadata.height},mime_type:metadata.format==='png'?'image/png':'image/jpeg',credit:asset.credit_line??asset.owner,classification:asset.classification??'user-supplied-image',source:asset.source,caption:asset.caption??item.label};
      usedAssets.add(item.asset_id);bindings.push({object_id:item.id,kind:'asset',asset_id:item.asset_id,source_hash:snapshot.source_hash});
    }
  }
  const built=structuredScene(page.visual_plan.structured_objects,system,resolved),{scene_hash,...basis}=built;
  const scene=sealStructuredScene({...basis,data_bindings:bindings});
  const issues=[...page.dataset_ids.filter(id=>!usedData.has(id)).map(id=>'dataset-binding-required:'+id),...page.asset_ids.filter(id=>!usedAssets.has(id)).map(id=>'asset-binding-required:'+id)];
  if(page.quantitative&&!page.dataset_ids.length)issues.push('quantitative-page-needs-data');
  return {scene,issues};
}

// This guard replaces blanket unsupported gates only when the scene actually
// contains a verified rendering binding for every declared material.
export function assertSceneMaterialCoverage(recipe) {
  const scene=recipe.evidence_scene ?? recipe.structured_scene;
  assert(scene?.schema_version===1,'structured-scene-required');
  const {scene_hash,...basis}=scene;
  assert(scene_hash===hash(basis),'structured-scene-hash-mismatch');
  const bindings=scene.data_bindings??[];
  assert((recipe.dataset_ids??[]).every(id=>bindings.some(b=>b.kind==='dataset'&&b.dataset_id===id)),'dataset-binding-required');
  assert((recipe.asset_ids??[]).every(id=>bindings.some(b=>b.kind==='asset'&&b.asset_id===id)),'asset-binding-required');
  const exists=id=>[...(scene.charts??[]),...(scene.tables??[]),...(scene.pictures??[])].some(o=>o.id===id)||scene.texts.some(o=>o.id===id+'-value');
  assert(bindings.every(b=>exists(b.object_id)),'material-binding-without-scene-object');
  return scene;
}
