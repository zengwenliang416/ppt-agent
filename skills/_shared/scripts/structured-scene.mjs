import crypto from 'node:crypto';
import { assert, hash, readBytes } from './run-files.mjs';
import { validateStructuredObjects } from './page-visual-plan.mjs';
import { configureFontconfig } from './fontconfig-runtime.mjs';
import { inspectReferenceFont } from './presentation-typography.mjs';

const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const box = (x,y,width,height) => ({x,y,width,height});
const number = n => Math.round(n * 1000) / 1000;
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const colors = ['#2676B8','#CC6736','#398361','#8956AD'];
const scalar = value => value===null?'—':String(value);
export const sealStructuredScene = scene => ({...scene,scene_hash:hash(scene)});

// Geometry, data, units and font sizes are resolved once on this design canvas.
// Both the local compositor and the editable Office writer consume this scene.
export function structuredScene(objects, system, resolved = {}) {
  validateStructuredObjects(objects);
  const {paper,ink,accent}=system.colors;
  const shapes=[],texts=[],tables=[],charts=[],pictures=[],formulas=[];
  const fontSize=Math.max(16,Math.min(26,system.font_sizes.body));
  const text=(id,value,bounds,size=fontSize,color=ink)=>texts.push({id,text:value,box:bounds,font_size:size,color});
  const rectangle=(id,bounds,fill=paper,type='roundRect')=>shapes.push({id,type,box:bounds,fill,fill_opacity:1,stroke:accent,stroke_width:2,radius:12});
  const nodes=new Map(objects.filter(o=>o.type!=='connector').map(o=>[o.id,o]));
  for(const item of objects.filter(o=>o.type==='connector')) {
    const a=nodes.get(item.from),b=nodes.get(item.to),dx=b.x+b.width/2-a.x-a.width/2,dy=b.y+b.height/2-a.y-a.height/2;
    let points,from_site,to_site;
    if(Math.abs(dx)/(a.width+b.width)>=Math.abs(dy)/(a.height+b.height)){
      points=dx>=0?[a.x+a.width,a.y+a.height/2,b.x,b.y+b.height/2]:[a.x,a.y+a.height/2,b.x+b.width,b.y+b.height/2];
      [from_site,to_site]=dx>=0?[3,1]:[1,3];
    } else {
      points=dy>=0?[a.x+a.width/2,a.y+a.height,b.x+b.width/2,b.y]:[a.x+a.width/2,a.y,b.x+b.width/2,b.y+b.height];
      [from_site,to_site]=dy>=0?[2,0]:[0,2];
    }
    assert(Math.hypot(points[2]-points[0],points[3]-points[1])>=12,'structured-connector-too-short');
    shapes.push({id:item.id,type:'line',points:points.map(number),from:item.from,to:item.to,from_site,to_site,stroke:accent,stroke_width:2,end_arrow:'triangle'});
  }
  for(const item of nodes.values()) {
    const {id,x,y,width,height}=item;
    const material=resolved[id];
    if(item.type==='table') {
      assert(!item.dataset_id||material?.kind==='table','dataset-table-binding-required');
      const rows=material?.rows??[item.columns,...item.rows],labelHeight=36,cellHeight=(height-labelHeight)/rows.length,cellWidth=width/rows[0].length;
      assert(cellHeight>=32&&cellWidth>=64,'structured-table-capacity-exceeded');
      text(id+'-title',item.label,box(x+8,y+4,width-16,28),20);
      tables.push({id,box:box(x,y+labelHeight,width,height-labelHeight),column_widths:rows[0].map(()=>cellWidth),row_heights:rows.map(()=>cellHeight),rows,font_size:16,fill:paper,header_fill:paper,color:ink,stroke:accent,stroke_width:1,cell_margin:8,...(material?.source?{source:material.source}:{})});
      continue;
    }
    if(item.type==='chart') {
      assert(material?.kind==='chart','chart-data-binding-required');
      assert(width>=360&&height>=260,'structured-chart-capacity-exceeded');
      const plot=box(x+72,y+74,width-96,height-170),values=material.series.flatMap(s=>s.values).filter(v=>v!==null);
      assert(values.length,'chart-no-numeric-values');
      const rawMin=Math.min(0,...values),rawMax=Math.max(0,...values),span=rawMax-rawMin||1;
      const magnitude=10**Math.floor(Math.log10(span/5)),fraction=span/5/magnitude;
      const step=[1,2,5,10].find(n=>n>=fraction)*magnitude;
      const min=Math.floor(rawMin/step)*step,max=Math.ceil((rawMax||step)/step)*step,ticks=[];
      for(let i=0;i<=Math.round((max-min)/step);i++)ticks.push(Number((min+i*step).toPrecision(12)));
      const stride=Math.max(1,Math.ceil(material.categories.length/Math.max(2,Math.floor(plot.width/80))));
      const tickIndices=material.categories.map((_,i)=>i).filter(i=>i%stride===0);
      const labelWidth=Math.max(48,Math.min(320,plot.width/tickIndices.length)-8);
      const labelBoxes=tickIndices.map(i=>{const center=plot.x+(item.chart_type==='bar'?(i+.5)/material.categories.length:material.categories.length===1?.5:i/(material.categories.length-1))*plot.width;return box(Math.min(plot.x+plot.width-labelWidth,Math.max(plot.x,center-labelWidth/2)),plot.y+plot.height+6,labelWidth,42);});
      const titleBox=box(x+8,y+4,width-16,28),categoryBox=box(x+72,y+height-24,width-96,22),valueBox=box(x+8,y+40,width-16,24);
      text(id+'-title',item.label,titleBox,20);
      text(id+'-category-title',item.category_label??item.category_column,categoryBox,16);
      const unit=material.unit,valueTitle=(item.value_label??'数值')+' ('+unit+')';
      text(id+'-value-title',valueTitle,valueBox,16);
      const series=material.series.map((s,i)=>({...s,color:i===0?accent:colors[i]}));
      series.forEach((s,i)=>text(id+'-legend-'+i,s.name,box(x+72+i*plot.width/series.length,y+height-48,plot.width/series.length-8,20),16,s.color));
      charts.push({id,type:item.chart_type,box:box(x,y,width,height),title:item.label,title_box:titleBox,plot_box:plot,font_size:16,color:ink,fill:paper,grid_color:'#A8A8A8',category_axis:{title:item.category_label??item.category_column,title_box:categoryBox,labels:material.categories,tick_indices:tickIndices,tick_label_skip:stride,label_boxes:labelBoxes},value_axis:{title:valueTitle,title_box:valueBox,min,max,major_unit:step,tick_values:ticks},series,source:material.source});
      continue;
    }
    if(item.type==='picture') {
      assert(material?.kind==='picture','picture-asset-binding-required');
      assert(height>=120,'structured-picture-capacity-exceeded');
      const frame=box(x,y+36,width,height-68),ratio=Math.min(frame.width/material.source_dimensions.width,frame.height/material.source_dimensions.height);
      const w=material.source_dimensions.width*ratio,h=material.source_dimensions.height*ratio;
      text(id+'-title',item.label,box(x,y,width,28),20);
      text(id+'-credit',material.credit,box(x,y+height-24,width,24),16);
      const {kind,...source}=material;
      pictures.push({id,...source,box:box(number(frame.x+(frame.width-w)/2),number(frame.y+(frame.height-h)/2),number(w),number(h)),frame_box:frame,fit:'contain',upscaled_at_4k:ratio*3>1});
      continue;
    }
    if(item.type==='formula') {
      text(id+'-title',item.label,box(x+8,y+4,width-16,28),20);
      formulas.push({id,text:item.expression,box:box(x+12,y+36,width-24,height-40),font_size:fontSize,color:ink});
      continue;
    }
    rectangle(id,box(x,y,width,height));
    if(item.type==='metric') {
      assert(height>=96,'structured-metric-capacity-exceeded');
      text(id+'-value',item.value,box(x+12,y+10,width-24,Math.floor(height*.53)),Math.min(40,system.font_sizes.title),accent);
      text(id+'-label',item.label,box(x+12,y+Math.floor(height*.62),width-24,Math.floor(height*.38)-10),18);
    } else text(id+'-label',item.label,box(x+12,y+12,width-24,height-24));
  }
  return sealStructuredScene({schema_version:1,canvas:{width:1280,height:720},objects_hash:hash(objects),shapes,texts,tables,charts,pictures,formulas});
}

export async function renderStructuredScene(scene, sharp, system, fontFile, scale=1, options={}) {
  assert(scene.schema_version===1&&[1,3].includes(scale),'invalid-structured-scene');
  const {scene_hash,...basis}=scene;
  assert(scene_hash===hash(basis),'structured-scene-hash-mismatch');
  await inspectReferenceFont(fontFile,system.font_family,system);
  configureFontconfig();
  const parts=['<defs><marker id="scene-arrow" markerUnits="userSpaceOnUse" markerWidth="12" markerHeight="12" refX="10" refY="6" orient="auto"><path d="M0,0 L12,6 L0,12 z" fill="'+system.colors.accent+'"/></marker></defs>'];
  const measured=[];
  const drawText=async layer=>{
    if(!layer.text)return;
    const result=await sharp({text:{text:'<span foreground="'+layer.color+'">'+esc(layer.text)+'</span>',font:system.font_family+' '+layer.font_size,fontfile:fontFile,width:Math.floor(layer.box.width*scale),dpi:72*scale,rgba:true,wrap:'word-char'}}).png().toBuffer({resolveWithObject:true});
    const overflow=result.info.width>layer.box.width*scale||result.info.height>layer.box.height*scale;
    measured.push({id:layer.id,width:result.info.width,height:result.info.height,overflow});
    assert(!overflow,'structured-text-overflow:'+layer.id);
    parts.push(`<image x="${layer.box.x}" y="${layer.box.y}" width="${result.info.width/scale}" height="${result.info.height/scale}" href="data:image/png;base64,${result.data.toString('base64')}"/>`);
  };
  for(const shape of scene.shapes) {
    if(shape.type==='line') {const [x1,y1,x2,y2]=shape.points;parts.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${shape.stroke}" stroke-width="${shape.stroke_width}" marker-end="url(#scene-arrow)"/>`);}
    else {const b=shape.box;parts.push(`<rect x="${b.x}" y="${b.y}" width="${b.width}" height="${b.height}" rx="${shape.type==='roundRect'?shape.radius:0}" fill="${shape.fill}" fill-opacity="${shape.fill_opacity}" stroke="${shape.stroke}" stroke-width="${shape.stroke_width}"/>`);}
  }
  for(const picture of scene.pictures??[]) {
    assert(options.root,'picture-run-root-required');
    const bytes=await readBytes(options.root,picture.source_file);
    assert(digest(bytes)===picture.source_hash,'picture-source-changed');
    const metadata=await sharp(bytes).metadata();
    assert(metadata.width===picture.source_dimensions.width&&metadata.height===picture.source_dimensions.height,'picture-source-dimensions-changed');
    const b=picture.box;
    parts.push(`<image x="${b.x}" y="${b.y}" width="${b.width}" height="${b.height}" preserveAspectRatio="xMidYMid meet" href="data:${picture.mime_type};base64,${bytes.toString('base64')}"/>`);
  }
  for(const table of scene.tables??[]) {
    let y=table.box.y;
    for(let r=0;r<table.rows.length;r++) {
      let x=table.box.x;
      for(let c=0;c<table.rows[r].length;c++) {
        const w=table.column_widths[c],h=table.row_heights[r],m=table.cell_margin;
        parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${r===0?table.header_fill:table.fill}" stroke="${table.stroke}" stroke-width="${table.stroke_width}"/>`);
        await drawText({id:`${table.id}-cell-${r}-${c}`,text:scalar(table.rows[r][c]),box:box(x+m,y+m,w-2*m,h-2*m),font_size:table.font_size,color:table.color});x+=w;
      }
      y+=table.row_heights[r];
    }
  }
  for(const chart of scene.charts??[]) {
    const p=chart.plot_box,a=chart.value_axis,n=chart.category_axis.labels.length;
    const px=i=>p.x+(chart.type==='bar'?(i+.5)/n:n===1?.5:i/(n-1))*p.width,py=v=>p.y+p.height-(v-a.min)/(a.max-a.min)*p.height;
    parts.push(`<rect x="${p.x}" y="${p.y}" width="${p.width}" height="${p.height}" fill="${chart.fill}"/>`);
    for(const tick of a.tick_values){const y=py(tick);parts.push(`<line x1="${p.x}" y1="${y}" x2="${p.x+p.width}" y2="${y}" stroke="${chart.grid_color}" stroke-width="0.6"/>`);await drawText({id:chart.id+'-tick-'+tick,text:String(tick),box:box(chart.box.x+4,y-10,60,24),font_size:chart.font_size,color:chart.color});}
    for(const [j,i] of chart.category_axis.tick_indices.entries())await drawText({id:chart.id+'-category-'+i,text:chart.category_axis.labels[i],box:chart.category_axis.label_boxes[j],font_size:chart.font_size,color:chart.color});
    chart.series.forEach((series,s)=>{
      if(chart.type==='bar'){
        const group=p.width/n,bar=group*.72/chart.series.length;
        series.values.forEach((v,i)=>{if(v===null)return;const zero=py(0),y=py(v);parts.push(`<rect x="${px(i)-group*.36+s*bar}" y="${Math.min(y,zero)}" width="${bar}" height="${Math.abs(zero-y)}" fill="${series.color}"/>`);});
      }else{
        let chain=[];const flush=()=>{if(chain.length)parts.push(`<polyline points="${chain.join(' ')}" fill="none" stroke="${series.color}" stroke-width="2"/>`);chain=[];};
        series.values.forEach((v,i)=>{if(v===null){flush();return;}chain.push(px(i)+','+py(v));parts.push(`<circle cx="${px(i)}" cy="${py(v)}" r="2.5" fill="${series.color}"/>`);});flush();
      }
    });
  }
  for(const layer of [...scene.texts,...(scene.formulas??[])])await drawText(layer);
  return {svg:`<svg xmlns="http://www.w3.org/2000/svg" width="${1280*scale}" height="${720*scale}" viewBox="0 0 1280 720">${parts.join('')}</svg>`,measured};
}
