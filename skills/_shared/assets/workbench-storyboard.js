(() => {
  'use strict';
  const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;};
  const roles={title:'标题',conclusion:'核心结论',body:'正文',visual:'视觉区域',chart:'图表区域',metric:'关键数据',evidence:'证据',source:'来源',action:'行动'};
  const grammars={stack:'纵向层级',split:'左右分区',comparison:'并列比较','evidence-led':'证据主导','visual-led':'视觉主导'};
  const navigationHint='← / → 翻页 · Shift + 鼠标左键上一页 / 右键下一页（在画面上点击）';
  // Bind to the active viewer only. Editing and drawing keep their own keys/pointers.
  function bindNavigation(root,{surface,canNavigate,navigate}){
    const editing=target=>target instanceof Element&&Boolean(target.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="slider"],[role="spinbutton"]'));
    const allowed=event=>!event.defaultPrevented&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&!editing(event.target)&&canNavigate();
    root.addEventListener('keydown',event=>{
      if(gesture||!allowed(event)||event.shiftKey||!['ArrowLeft','ArrowRight'].includes(event.key))return;
      event.preventDefault();event.stopPropagation();navigate(event.key==='ArrowLeft'?-1:1);
    });
    let gesture=null;
    const onSurface=event=>event.target instanceof Element&&event.target.closest(surface)&&!event.target.closest('button,a,summary');
    root.addEventListener('pointerdown',event=>{
      if(!event.shiftKey||![0,2].includes(event.button)||!allowed(event)||!onSurface(event))return;
      event.preventDefault();event.stopPropagation();
      gesture={id:event.pointerId,x:event.clientX,y:event.clientY,button:event.button,moved:false};
      root.setPointerCapture(event.pointerId);
    },true);
    root.addEventListener('pointermove',event=>{if(gesture?.id===event.pointerId&&Math.hypot(event.clientX-gesture.x,event.clientY-gesture.y)>5)gesture.moved=true;},true);
    const finish=(event,cancel=false)=>{
      if(gesture?.id!==event.pointerId)return;
      const previous=gesture;gesture=null;
      if(root.hasPointerCapture(event.pointerId))root.releasePointerCapture(event.pointerId);
      event.preventDefault();event.stopPropagation();
      if(!cancel&&!previous.moved&&Math.hypot(event.clientX-previous.x,event.clientY-previous.y)<=5&&event.shiftKey){
        if(!event.altKey&&!event.ctrlKey&&!event.metaKey&&!editing(event.target)&&canNavigate())navigate(previous.button===0?-1:1);
      }
    };
    root.addEventListener('pointerup',event=>finish(event),true);
    root.addEventListener('pointercancel',event=>finish(event,true),true);
    root.addEventListener('lostpointercapture',()=>{gesture=null;});
    root.addEventListener('contextmenu',event=>{if(event.shiftKey&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&canNavigate()&&(onSurface(event)||gesture?.button===2))event.preventDefault();});
    root.addEventListener('click',event=>{if(event.shiftKey&&onSurface(event)){event.preventDefault();event.stopPropagation();}},true);
    root.addEventListener('close',()=>{gesture=null;});
    window.addEventListener('blur',()=>{gesture=null;});
  }
  function navigationControls(onNavigate){
    const root=el('nav',undefined,'page-navigation');root.setAttribute('aria-label','页面导航');
    const previous=el('button','← 上一页'),position=el('output'),next=el('button','下一页 →');
    previous.type=next.type='button';previous.dataset.pageNav='previous';next.dataset.pageNav='next';
    previous.setAttribute('aria-keyshortcuts','ArrowLeft');next.setAttribute('aria-keyshortcuts','ArrowRight');
    previous.onclick=()=>onNavigate(-1);next.onclick=()=>onNavigate(1);position.setAttribute('aria-live','polite');
    root.append(previous,position,next);
    return {root,update(index,total,locked=false){previous.disabled=locked||index<=0;next.disabled=locked||index<0||index>=total-1;position.textContent=(index<0?'—':index+1)+' / '+total;}};
  }
  window.pptPageNavigation={bind:bindNavigation,controls:navigationControls,hint:navigationHint};
  let sceneSequence=0;
  function objectLayer(scene,system){
    const ns='http://www.w3.org/2000/svg',node=(name,attrs={})=>{const e=document.createElementNS(ns,name);for(const[k,v]of Object.entries(attrs))e.setAttribute(k,String(v));return e;};
    const root=node('svg',{viewBox:'0 0 1280 720','aria-hidden':'true'});root.classList.add('story-object-layer');
    Object.assign(root.style,{position:'absolute',inset:'0',width:'100%',height:'100%',pointerEvents:'none',zIndex:'2'});
    const markerId='story-arrow-'+(++sceneSequence),defs=node('defs'),marker=node('marker',{id:markerId,markerUnits:'userSpaceOnUse',markerWidth:12,markerHeight:12,refX:10,refY:6,orient:'auto'});
    marker.append(node('path',{d:'M0,0 L12,6 L0,12 z',fill:system.colors.accent}));defs.append(marker);root.append(defs);
    for(const item of scene.shapes){let shape;if(item.type==='line'){const[x1,y1,x2,y2]=item.points;shape=node('line',{x1,y1,x2,y2,stroke:item.stroke,'stroke-width':item.stroke_width,'marker-end':'url(#'+markerId+')'});}else shape=node('rect',{x:item.box.x,y:item.box.y,width:item.box.width,height:item.box.height,rx:item.type==='roundRect'?item.radius:0,fill:item.fill,stroke:item.stroke,'stroke-width':item.stroke_width});shape.dataset.objectId=item.id;root.append(shape);}
    for(const item of scene.tables??[]){
      const foreign=node('foreignObject',{x:item.box.x,y:item.box.y,width:item.box.width,height:item.box.height}),table=document.createElementNS('http://www.w3.org/1999/xhtml','table');
      table.dataset.tableId=item.id;Object.assign(table.style,{width:'100%',height:'100%',tableLayout:'fixed',borderCollapse:'collapse',fontSize:item.font_size+'px',fontFamily:system.font_family,color:item.color});
      const cols=document.createElementNS('http://www.w3.org/1999/xhtml','colgroup');
      for(const width of item.column_widths){const col=document.createElementNS('http://www.w3.org/1999/xhtml','col');col.style.width=width+'px';cols.append(col);}table.append(cols);
      item.rows.forEach((row,r)=>{const tr=document.createElementNS('http://www.w3.org/1999/xhtml','tr');tr.style.height=item.row_heights[r]+'px';
        row.forEach(value=>{const cell=document.createElementNS('http://www.w3.org/1999/xhtml',r===0?'th':'td');cell.textContent=value===null?'—':String(value);
          Object.assign(cell.style,{boxSizing:'border-box',padding:item.cell_margin+'px',border:item.stroke_width+'px solid '+item.stroke,background:r===0?item.header_fill:item.fill,fontWeight:'normal',textAlign:'left',lineHeight:'1.2',whiteSpace:'pre-wrap',overflowWrap:'anywhere'});tr.append(cell);});table.append(tr);});
      foreign.append(table);root.append(foreign);
    }
    for(const item of [...scene.texts,...(scene.formulas??[])]){const foreign=node('foreignObject',{x:item.box.x,y:item.box.y,width:item.box.width,height:item.box.height}),label=document.createElementNS('http://www.w3.org/1999/xhtml','div');label.dataset.textObjectId=item.id;label.textContent=item.text;Object.assign(label.style,{fontSize:item.font_size+'px',fontFamily:system.font_family,color:item.color,lineHeight:'1.2',whiteSpace:'pre-wrap',overflowWrap:'anywhere'});foreign.append(label);root.append(foreign);}
    return root;
  }
  function slide(board,page,mini=false){
    const screen=el('div',undefined,'story-slide'+(mini?' story-slide-mini':''));screen.dataset.pageId=page.page_id;
    screen.setAttribute('role','img');screen.setAttribute('aria-label',page.label+'：'+page.title);
    for(const [key,value] of Object.entries(board.system.colors))if(/^#[a-f0-9]{6}$/i.test(value))screen.style.setProperty('--story-'+key,value);
    if(page.pending_design)screen.append(el('p','生成方案尚未准备','story-design-pending'));
    for(const region of page.regions){
      const box=el('div',undefined,'story-region story-region-'+region.role);
      Object.assign(box.style,{left:region.x/board.width*100+'%',top:region.y/board.height*100+'%',width:region.width/board.width*100+'%',height:region.height/board.height*100+'%'});
      if(!mini&&region.role!=='title')box.append(el('small',roles[region.role]??'内容区域','story-region-label'));
      box.append(el(region.role==='title'?'strong':'span',region.text));screen.append(box);
    }
    if(page.structured_scene)screen.append(objectLayer(page.structured_scene,board.system));
    screen.append(el('small',mini?String(page.number).padStart(2,'0'):page.label,'story-slide-stamp'));
    return screen;
  }
  function designEditor(board,page,onSave,revisionRequired){
    const details=el('details',undefined,'story-design-editor');details.append(el('summary','修改本页生成方案'));
    const form=el('form'),draft=structuredClone(page.design),fields=[];
    const field=(caption,value,setter,options={})=>{const label=el('label'),control=el(options.number?'input':'textarea');label.append(el('span',caption),control);control.setAttribute('aria-label',caption);control.value=value;control.required=true;
      if(options.number){control.type='number';control.min='0';control.max='1280';control.step='1';}else{control.rows=options.rows??3;control.maxLength=options.max??4000;}
      if(options.readonly)control.readOnly=true;
      fields.push(()=>setter(options.number?Number(control.value):control.value));return label;};
    form.append(el('p',revisionRequired?'当前叙事已有批准。保存只准备受控修订提案；核对前后差异并明确确认后才重开审批，随后仍需重新评审。':'保存后，结构草图和提示词会一同更新，仍需重新确认方案。模型生成包含文字的整页，结果仍需逐项核对。','story-hint'));
    form.append(field('本页设计目的',draft.intent,v=>draft.intent=v,{max:600}),field('视觉生成描述',draft.visual_direction,v=>draft.visual_direction=v));
    const copy=el('details');copy.append(el('summary','拟用文案'));
    for(const [key,value] of Object.entries(draft.copy))copy.append(field(({title:'标题',conclusion:'核心结论（修改请用编辑本页）',body:'正文',subtitle:'副标题',caption:'图注',action:'行动提示'})[key],value,v=>draft.copy[key]=v,{readonly:key==='conclusion',max:key==='title'?200:1000}));form.append(copy);
    const regions=el('div',undefined,'design-region-fields');
    for(const region of draft.regions){const box=el('fieldset');box.append(el('legend',(roles[region.role]??region.role)+' · '+region.region_id));const row=el('div',undefined,'design-coordinate-row');
      for(const [key,label] of [['x','左侧位置'],['y','顶部位置'],['width','宽度'],['height','高度']])row.append(field(region.region_id+' '+label,region[key],v=>region[key]=v,{number:true}));
      box.append(row,field(region.region_id+' 区域描述',region.description,v=>region.description=v,{max:600,rows:2}));regions.append(box);}
    form.append(el('p','结构画布为 1280 × 720；来源显示按整套设置与明确语义标记处理。区域不能重叠。','story-hint'),regions,field('避免出现的元素（每行一项）',draft.negative_prompt.join('\n'),v=>draft.negative_prompt=v.split('\n').map(s=>s.trim()).filter(Boolean)));
    const message=el('p',undefined,'design-save-status');message.setAttribute('role','status');const submit=el('button',revisionRequired?'准备受控修订提案':'保存生成方案');submit.type='submit';form.append(message,submit);
    form.onsubmit=async event=>{event.preventDefault();fields.forEach(read=>read());submit.disabled=true;message.textContent='正在保存方案…';try{const result=await onSave(page.page_id,draft);if(result?.queued)message.textContent='本页修改已记录，等待助手核验；尚未写入正式页面或审批。';}catch(e){message.textContent=e.message;}finally{submit.disabled=false;}};
    details.append(form);return details;
  }
  function sourceDisplayControl(board,onSave,revisionRequired){
    const section=el('section',undefined,'story-source-display');section.setAttribute('aria-label','整套来源显示');
    const pages=board.pages.filter(p=>p.design),modes=new Set(pages.map(p=>p.source_display??'show'));
    section.append(el('h3','整套来源显示'),el('p','当前：'+(modes.size===1?(modes.has('hide')?'隐藏来源':'显示来源'):'逐页设置不同')+'。来源原文与证据关联会保留。'));
    if(!onSave)return section;
    const material=window.pptWorkbenchMaterial,saved=material?.getDraft('source-display',board.plan_hash),form=el('form'),select=el('select');select.setAttribute('aria-label','整套来源显示方式');
    for(const[value,label]of [['show','全套显示来源'],['hide','全套隐藏来源']]){const option=el('option',label);option.value=value;select.append(option);}select.value=saved?.source_display??(modes.size===1?[...modes][0]:'show');
    form.append(select,el('p','隐藏来源时，请先区分图注和来源区中的必要说明与出处。纯来源会隐藏，混合内容只保留下方填写的文字；未分类时不会猜测删除。研究证据与原文始终保留。','story-hint'));
    const editors=[];
    const fieldNames={title:'标题',conclusion:'核心结论',body:'正文',subtitle:'副标题',caption:'图注',action:'行动提示'};
    const choice=(name,options,value)=>{const field=el('select');field.setAttribute('aria-label',name);for(const[id,label]of options){const option=el('option',label);option.value=id;field.append(option);}field.value=value;return field;};
    for(const page of pages){
      const details=el('details');details.dataset.sourcePage=page.page_id;details.append(el('summary','第 '+page.number+' 页 · '+((page.source_display??'show')==='hide'?'隐藏':'显示')+' · 来源与说明'));
      let initial=saved?.annotations?.[page.page_id]??page.design.source_annotations??{};
      // Preserve already saved browser drafts without exposing their serialization as an editing task.
      if(typeof initial==='string'){try{initial=JSON.parse(initial);}catch{initial=page.design.source_annotations??{};}}
      const required=new Set([...(Object.hasOwn(page.design.copy,'caption')?['caption']:[]),...page.design.regions.filter(r=>r.role==='source').flatMap(r=>r.content_refs)]),readers=[];
      const prefix='第 '+page.number+' 页 ';
      for(const[key,value]of Object.entries(page.design.copy)){
        const name=fieldNames[key]??key,box=el('fieldset'),annotation=initial.copy?.[key],fixed=['title','conclusion'].includes(key);
        box.append(el('legend',name),el('p',value));
        const options=fixed?[['context','保留说明']]:[...(required.has(key)?[['','请选择内容类型']]:[]),['context','保留说明'],['source','纯来源'],['mixed','混合内容']];
        const kind=choice(prefix+name+'内容类型',options,annotation?.kind??(required.has(key)&&!fixed?'':'context'));
        const label=el('label'),visible=el('textarea');label.append(el('span','隐藏来源后保留的文字'),visible);visible.setAttribute('aria-label',prefix+name+'保留文字');visible.rows=3;visible.maxLength=1000;visible.value=annotation?.visible_text??'';
        const update=()=>{label.hidden=kind.value!=='mixed';};kind.addEventListener('change',update);update();box.append(kind,label);details.append(box);
        readers.push((result,validate)=>{if(validate&&select.value==='hide'&&required.has(key)&&!kind.value){details.open=true;kind.focus();throw Error(prefix+name+'尚未分类，请选择保留说明、纯来源或混合内容。');}
          if(kind.value==='mixed'){if(validate&&!visible.value.trim()){details.open=true;visible.focus();throw Error(prefix+name+'为混合内容，请填写隐藏来源后保留的文字。');}result.copy[key]={kind:'mixed',visible_text:visible.value};}
          else if(kind.value&&(annotation||required.has(key)||kind.value!=='context'))result.copy[key]={kind:kind.value};});
      }
      for(const object of page.design.structured_objects){
        const box=el('fieldset'),name=object.label??object.id;box.append(el('legend',name));
        const kind=choice(prefix+name+'对象用途',[['context','保留'],['source','仅来源']],initial.objects?.[object.id]?.kind??'context');box.append(kind);
        readers.push(result=>{if(initial.objects?.[object.id]||kind.value==='source')result.objects[object.id]={kind:kind.value};});
        if(object.type==='table'){
          const columns=el('div'),checks=[];columns.append(el('p','勾选只用于说明出处的列；隐藏来源时这些列不显示。业务数据列请保留。'));
          object.columns.forEach((column,index)=>{const label=el('label'),check=el('input'),name=object.column_labels?.[index]??column;check.type='checkbox';check.checked=initial.table_columns?.[object.id]?.includes(index)??false;check.setAttribute('aria-label',prefix+(object.label??object.id)+' 来源列 '+name);label.append(check,el('span',name));columns.append(label);checks.push(check);});
          const update=()=>{columns.hidden=kind.value==='source';};kind.addEventListener('change',update);update();box.append(columns);
          readers.push((result,validate)=>{const indexes=checks.flatMap((check,index)=>check.checked?[index]:[]);if(validate&&kind.value!=='source'&&indexes.length===checks.length){details.open=true;throw Error(prefix+name+'的所有列均被标为来源；请将整个对象设为“仅来源”，或保留业务数据列。');}if(indexes.length&&kind.value!=='source')result.table_columns[object.id]=indexes;});
        }
        details.append(box);
      }
      const original=el('details');original.append(el('summary','查看原始方案（只读）'),el('pre',JSON.stringify({copy:page.design.copy,structured_objects:page.design.structured_objects,source_annotations:page.design.source_annotations??{}},null,2)));details.append(original);form.append(details);
      editors.push([page.page_id,validate=>{const result={copy:{},objects:{},table_columns:{}};for(const read of readers)read(result,validate);for(const key of Object.keys(result))if(!Object.keys(result[key]).length)delete result[key];return result;}]);
    }
    const collect=validate=>Object.fromEntries(editors.map(([id,read])=>[id,read(validate)]));
    const persist=()=>material?.setDraft('source-display',board.plan_hash,{source_display:select.value,annotations:collect(false)});
    form.addEventListener('input',persist);form.addEventListener('change',persist);
    const status=el('p');status.setAttribute('role','status');const submit=el('button',revisionRequired?'准备来源显示修订提案':'保存整套来源显示');submit.type='submit';
    form.append(el('p',revisionRequired?'叙事已有批准：保存只准备受控修订，需核对差异并明确确认重开审批。':'保存会更新草图和生成提示词，仍需重新评审。','story-hint'),status,submit);
    form.onsubmit=async event=>{event.preventDefault();persist();submit.disabled=true;try{const annotations=collect(true);const result=await onSave({before_hash:board.plan_hash,source_display:select.value,annotations});if(result?.queued)status.textContent='来源显示调整已暂存。请恢复工作台连接后核对原记录；尚未改动批准稿。';}catch(error){status.textContent=error.message;}finally{submit.disabled=false;}};
    section.append(form);return section;
  }
  function sourceProjectionReview(page){
    if(!page.design||!page.displayed_design)return null;
    const original=page.design,visible=page.displayed_design,changes={copy:{},objects:[]};
    for(const[key,value]of Object.entries(original.copy))if(visible.copy[key]!==value)changes.copy[key]={original:value,visible:visible.copy[key]??null};
    for(const object of original.structured_objects){const after=visible.structured_objects.find(item=>item.id===object.id);if(JSON.stringify(object)!==JSON.stringify(after))changes.objects.push({original:object,visible:after??null});}
    const details=el('details',undefined,'story-source-review');details.append(el('summary','核对来源显示结果 · '+((page.source_display??'show')==='hide'?'隐藏':'显示')),
      el('p','上方草图和下方提示词使用实际可见内容。以下记录被隐藏的内容或混合说明的可见替换，原始方案仍完整保留。'),
      el('pre',Object.keys(changes.copy).length||changes.objects.length?JSON.stringify(changes,null,2):'当前没有隐藏或替换内容。'));
    return details;
  }
  function render(board,{focusPage,onSelect,onSave,onSourceDisplay,revisionRequired=false}){
    const root=el('section',undefined,'canvas-storyboard');
    const selected=board.pages.find(p=>p.page_id===focusPage);
    const heading=el('div',undefined,'story-heading');
    heading.append(el('div',selected?'第 '+selected.number+' 页 / 共 '+board.pages.length+' 页':'整套故事板 · '+board.pages.length+' 页','story-eyebrow'),el('span',board.style_name,'story-style'));root.append(heading);if(board.pages.some(p=>p.design))root.append(sourceDisplayControl(board,onSourceDisplay,revisionRequired));
    if(!selected){
      const hasDesign=board.pages.some(p=>p.design);
      root.append(el('h3',hasDesign?'逐页低画质生成方案':board.kind==='layout-sketch'?'逐页布局草图':'先看整套讲述节奏'),el('p',hasDesign?'点击一页，核对区域比例、拟用文案和对应提示词。确认方案后，低画质生成将沿用这些设计。':'每张卡片代表一页；未准备生成方案的页面不会套用固定构图。','story-hint'));
      const grid=el('div',undefined,'story-grid');
      for(const page of board.pages){const card=el('button',undefined,'story-card');card.type='button';card.dataset.storyPage=page.page_id;card.setAttribute('aria-label','查看第 '+page.number+' 页：'+page.title);card.append(slide(board,page,true),el('strong',page.title),el('small',page.section+' · '+page.role+' · '+page.seconds+' 秒'));card.onclick=()=>onSelect(page.page_id);grid.append(card);}root.append(grid);return root;
    }
    const controls=el('div',undefined,'story-controls'),all=el('button','整套故事板'),index=board.pages.indexOf(selected);
    const paging=navigationControls(delta=>{const page=board.pages[index+delta];if(page)onSelect(page.page_id);});paging.update(index,board.pages.length);
    all.type='button';all.onclick=()=>onSelect(null);controls.append(all,paging.root);
    const screen=slide(board,selected);screen.tabIndex=0;
    root.append(controls,el('p',navigationHint+'；编辑方案时先收起编辑区再翻页。','page-navigation-hint'),el('p',selected.label,'story-hint'),screen);
    const info=el('section',undefined,'story-page-info');info.append(el('h3',selected.title),el('small',selected.section+' · '+selected.role+' · '+selected.seconds+' 秒'+(selected.grammar?' · '+grammars[selected.grammar]:'')));
    const add=(label,text)=>{if(!text)return;const item=el('div');item.append(el('h4',label),el('p',text));info.append(item);};
    add('本页核心信息',selected.conclusion);add('设计目的',selected.design?.intent);add('视觉构想',selected.design?.visual_direction||selected.summary||'尚未补充视觉构想。');
    if(selected.copy)for(const [key,value] of Object.entries(selected.copy))if(key!=='title'&&key!=='conclusion')add(({body:'正文',subtitle:'副标题',caption:'图注',action:'行动提示'})[key]??key,value);
    if(selected.points?.length)add('讲述要点',selected.points.join('\n'));
    add('接下来',selected.transition||selected.next_title);root.append(info);const projection=sourceProjectionReview(selected);if(projection)root.append(projection);
    if(selected.prompt){const prompt=el('details',undefined,'story-prompt');prompt.open=true;prompt.append(el('summary','低画质整页生成提示词'),el('p','下列提示词和固定字体参考稿用于告知模型本页内容与布局；模型生成包含文字的整页，结果仍需逐项核对。','story-hint'),el('pre',selected.prompt));root.append(prompt);if(onSave)root.append(designEditor(board,selected,onSave,revisionRequired));}
    const strip=el('div',undefined,'story-page-strip');strip.setAttribute('aria-label','切换故事板页面');
    for(const page of board.pages){const b=el('button',String(page.number).padStart(2,'0'));b.type='button';b.title=page.title;b.setAttribute('aria-label','第 '+page.number+' 页：'+page.title);b.setAttribute('aria-current',page.page_id===selected.page_id?'page':'false');b.onclick=()=>onSelect(page.page_id);strip.append(b);}root.append(strip);
    return root;
  }
  function thumbnail(page){
    const design=page.visual_plan;
    const mini=slide({width:1280,height:720,system:page.layout_system},{page_id:page.pageId??page.id,title:page.title,label:'生成方案结构 · 非生成图片',number:'方案',structured_scene:page.structured_scene,
      regions:design.regions.map(r=>({...r,text:r.role==='visual'?'视觉':r.role==='title'?design.copy.title:r.role==='source'?'说明':'文案'}))},true);
    return mini;
  }
  window.pptCanvasStoryboard={render,thumbnail};
})();
