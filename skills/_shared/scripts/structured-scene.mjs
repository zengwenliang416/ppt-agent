import { assert, hash } from './run-files.mjs';
import { validateStructuredObjects } from './page-visual-plan.mjs';

const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const box = (x,y,width,height) => ({x,y,width,height});
const number = n => Math.round(n * 1000) / 1000;

// All geometry and font sizes use the same 1280 x 720 design canvas. Consumers
// scale once at their output boundary; no renderer invents its own layout.
export function structuredScene(objects, system) {
  validateStructuredObjects(objects);
  const {paper,ink,accent}=system.colors;
  const shapes=[],texts=[];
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
    if(item.type==='table') {
      const labelHeight=44,rows=[item.columns,...item.rows],cellHeight=(height-labelHeight)/rows.length,cellWidth=width/item.columns.length;
      assert(cellHeight>=32&&cellWidth>=64,'structured-table-capacity-exceeded');
      rectangle(id,box(x,y,width,height),paper,'rect');
      text(id+'-title',item.label,box(x+8,y+8,width-16,labelHeight-16),20);
      rows.forEach((row,r)=>row.forEach((value,c)=>{
        const cell=box(number(x+c*cellWidth),number(y+labelHeight+r*cellHeight),number(cellWidth),number(cellHeight));
        rectangle(`${id}-cell-${r}-${c}`,cell,paper,'rect');
        text(`${id}-cell-${r}-${c}-text`,value,box(cell.x+8,cell.y+6,cell.width-16,cell.height-12),16);
      }));
      continue;
    }
    rectangle(id,box(x,y,width,height));
    if(item.type==='metric') {
      assert(height>=96,'structured-metric-capacity-exceeded');
      text(id+'-value',item.value,box(x+12,y+10,width-24,Math.floor(height*.53)),Math.min(40,system.font_sizes.title),accent);
      text(id+'-label',item.label,box(x+12,y+Math.floor(height*.62),width-24,Math.floor(height*.38)-10),18);
    } else text(id+'-label',item.label,box(x+12,y+12,width-24,height-24));
  }
  const scene={schema_version:1,canvas:{width:1280,height:720},objects_hash:hash(objects),shapes,texts};
  return {...scene,scene_hash:hash(scene)};
}

export async function renderStructuredScene(scene, sharp, system, fontFile, scale=1) {
  assert(scene.schema_version===1&&[1,3].includes(scale),'invalid-structured-scene');
  const {scene_hash,...basis}=scene;
  assert(scene_hash===hash(basis),'structured-scene-hash-mismatch');
  const parts=['<defs><marker id="scene-arrow" markerUnits="userSpaceOnUse" markerWidth="12" markerHeight="12" refX="10" refY="6" orient="auto"><path d="M0,0 L12,6 L0,12 z" fill="'+system.colors.accent+'"/></marker></defs>'];
  for(const shape of scene.shapes) {
    if(shape.type==='line') {const [x1,y1,x2,y2]=shape.points;parts.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${shape.stroke}" stroke-width="${shape.stroke_width}" marker-end="url(#scene-arrow)"/>`);}
    else {const b=shape.box;parts.push(`<rect x="${b.x}" y="${b.y}" width="${b.width}" height="${b.height}" rx="${shape.type==='roundRect'?shape.radius:0}" fill="${shape.fill}" fill-opacity="${shape.fill_opacity}" stroke="${shape.stroke}" stroke-width="${shape.stroke_width}"/>`);}
  }
  const measured=[];
  for(const layer of scene.texts) {
    if(!layer.text)continue;
    const result=await sharp({text:{text:'<span foreground="'+layer.color+'">'+esc(layer.text)+'</span>',font:system.font_family+' '+layer.font_size,fontfile:fontFile,width:Math.floor(layer.box.width*scale),dpi:72*scale,rgba:true,wrap:'word-char'}}).png().toBuffer({resolveWithObject:true});
    const overflow=result.info.width>layer.box.width*scale||result.info.height>layer.box.height*scale;
    measured.push({id:layer.id,width:result.info.width,height:result.info.height,overflow});
    assert(!overflow,'structured-text-overflow:'+layer.id);
    parts.push(`<image x="${layer.box.x}" y="${layer.box.y}" width="${result.info.width/scale}" height="${result.info.height/scale}" href="data:image/png;base64,${result.data.toString('base64')}"/>`);
  }
  return {svg:`<svg xmlns="http://www.w3.org/2000/svg" width="${1280*scale}" height="${720*scale}" viewBox="0 0 1280 720">${parts.join('')}</svg>`,measured};
}
