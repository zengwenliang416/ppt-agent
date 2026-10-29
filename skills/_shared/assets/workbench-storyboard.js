(() => {
  'use strict';
  const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;};
  const roles={title:'标题',conclusion:'核心结论',body:'正文',visual:'视觉区域',chart:'图表区域',metric:'关键数据',evidence:'证据',source:'来源',action:'行动'};
  const grammars={stack:'纵向层级',split:'左右分区',comparison:'并列比较','evidence-led':'证据主导','visual-led':'视觉主导'};
  let sceneSequence=0;
  function objectLayer(scene,system){
    const ns='http://www.w3.org/2000/svg',node=(name,attrs={})=>{const e=document.createElementNS(ns,name);for(const[k,v]of Object.entries(attrs))e.setAttribute(k,String(v));return e;};
    const root=node('svg',{viewBox:'0 0 1280 720','aria-hidden':'true'});root.classList.add('story-object-layer');
    Object.assign(root.style,{position:'absolute',inset:'0',width:'100%',height:'100%',pointerEvents:'none',zIndex:'2'});
    const markerId='story-arrow-'+(++sceneSequence),defs=node('defs'),marker=node('marker',{id:markerId,markerUnits:'userSpaceOnUse',markerWidth:12,markerHeight:12,refX:10,refY:6,orient:'auto'});
    marker.append(node('path',{d:'M0,0 L12,6 L0,12 z',fill:system.colors.accent}));defs.append(marker);root.append(defs);
    for(const item of scene.shapes){let shape;if(item.type==='line'){const[x1,y1,x2,y2]=item.points;shape=node('line',{x1,y1,x2,y2,stroke:item.stroke,'stroke-width':item.stroke_width,'marker-end':'url(#'+markerId+')'});}else shape=node('rect',{x:item.box.x,y:item.box.y,width:item.box.width,height:item.box.height,rx:item.type==='roundRect'?item.radius:0,fill:item.fill,stroke:item.stroke,'stroke-width':item.stroke_width});shape.dataset.objectId=item.id;root.append(shape);}
    for(const item of scene.texts){const foreign=node('foreignObject',{x:item.box.x,y:item.box.y,width:item.box.width,height:item.box.height}),label=document.createElementNS('http://www.w3.org/1999/xhtml','div');label.textContent=item.text;Object.assign(label.style,{fontSize:item.font_size+'px',fontFamily:system.font_family,color:item.color,lineHeight:'1.2',whiteSpace:'pre-wrap',overflowWrap:'anywhere'});foreign.append(label);root.append(foreign);}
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
  function designEditor(board,page,onSave){
    const details=el('details',undefined,'story-design-editor');details.append(el('summary','修改本页生成方案'));
    const form=el('form'),draft=structuredClone(page.design),fields=[];
    const field=(caption,value,setter,options={})=>{const label=el('label'),control=el(options.number?'input':'textarea');label.append(el('span',caption),control);control.setAttribute('aria-label',caption);control.value=value;control.required=true;
      if(options.number){control.type='number';control.min='0';control.max='1280';control.step='1';}else{control.rows=options.rows??3;control.maxLength=options.max??4000;}
      if(options.readonly)control.readOnly=true;
      fields.push(()=>setter(options.number?Number(control.value):control.value));return label;};
    form.append(el('p','保存后，结构草图和提示词会一同更新，仍需重新确认方案。正文由本地排版，模型负责指定区域内的视觉内容。','story-hint'));
    form.append(field('本页设计目的',draft.intent,v=>draft.intent=v,{max:600}),field('视觉生成描述',draft.visual_direction,v=>draft.visual_direction=v));
    const copy=el('details');copy.append(el('summary','拟用文案'));
    for(const [key,value] of Object.entries(draft.copy))copy.append(field(({title:'标题',conclusion:'核心结论（修改请用编辑本页）',body:'正文',subtitle:'副标题',caption:'图注',action:'行动提示'})[key],value,v=>draft.copy[key]=v,{readonly:key==='conclusion',max:key==='title'?200:1000}));form.append(copy);
    const regions=el('div',undefined,'design-region-fields');
    for(const region of draft.regions){const box=el('fieldset');box.append(el('legend',(roles[region.role]??region.role)+' · '+region.region_id));const row=el('div',undefined,'design-coordinate-row');
      for(const [key,label] of [['x','左侧位置'],['y','顶部位置'],['width','宽度'],['height','高度']])row.append(field(region.region_id+' '+label,region[key],v=>region[key]=v,{number:true}));
      box.append(row,field(region.region_id+' 区域描述',region.description,v=>region.description=v,{max:600,rows:2}));regions.append(box);}
    form.append(el('p','结构画布为 1280 × 720；底部保留来源区。区域不能重叠。','story-hint'),regions,field('避免出现的元素（每行一项）',draft.negative_prompt.join('\n'),v=>draft.negative_prompt=v.split('\n').map(s=>s.trim()).filter(Boolean)));
    const message=el('p',undefined,'design-save-status');message.setAttribute('role','status');const submit=el('button','保存生成方案');submit.type='submit';form.append(message,submit);
    form.onsubmit=async event=>{event.preventDefault();fields.forEach(read=>read());submit.disabled=true;message.textContent='正在保存方案…';try{await onSave(page.page_id,draft);}catch(e){message.textContent=e.message;}finally{submit.disabled=false;}};
    details.append(form);return details;
  }
  function render(board,{focusPage,onSelect,onSave}){
    const root=el('section',undefined,'canvas-storyboard');
    const selected=board.pages.find(p=>p.page_id===focusPage);
    const heading=el('div',undefined,'story-heading');
    heading.append(el('div',selected?'第 '+selected.number+' 页 / 共 '+board.pages.length+' 页':'整套故事板 · '+board.pages.length+' 页','story-eyebrow'),el('span',board.style_name,'story-style'));root.append(heading);
    if(!selected){
      const hasDesign=board.pages.some(p=>p.design);
      root.append(el('h3',hasDesign?'逐页低画质生成方案':board.kind==='layout-sketch'?'逐页布局草图':'先看整套讲述节奏'),el('p',hasDesign?'点击一页，核对区域比例、拟用文案和对应提示词。确认方案后，低画质生成将沿用这些设计。':'每张卡片代表一页；未准备生成方案的页面不会套用固定构图。','story-hint'));
      const grid=el('div',undefined,'story-grid');
      for(const page of board.pages){const card=el('button',undefined,'story-card');card.type='button';card.dataset.storyPage=page.page_id;card.setAttribute('aria-label','查看第 '+page.number+' 页：'+page.title);card.append(slide(board,page,true),el('strong',page.title),el('small',page.section+' · '+page.role+' · '+page.seconds+' 秒'));card.onclick=()=>onSelect(page.page_id);grid.append(card);}root.append(grid);return root;
    }
    const controls=el('div',undefined,'story-controls'),all=el('button','整套故事板'),prev=el('button','上一页'),next=el('button','下一页');
    all.type=prev.type=next.type='button';all.onclick=()=>onSelect(null);prev.disabled=selected.number===1;next.disabled=selected.number===board.pages.length;
    prev.onclick=()=>onSelect(board.pages[selected.number-2].page_id);next.onclick=()=>onSelect(board.pages[selected.number].page_id);
    controls.append(all,prev,next);root.append(controls,el('p',selected.label,'story-hint'),slide(board,selected));
    const info=el('section',undefined,'story-page-info');info.append(el('h3',selected.title),el('small',selected.section+' · '+selected.role+' · '+selected.seconds+' 秒'+(selected.grammar?' · '+grammars[selected.grammar]:'')));
    const add=(label,text)=>{if(!text)return;const item=el('div');item.append(el('h4',label),el('p',text));info.append(item);};
    add('本页核心信息',selected.conclusion);add('设计目的',selected.design?.intent);add('视觉构想',selected.design?.visual_direction||selected.summary||'尚未补充视觉构想。');
    if(selected.copy)for(const [key,value] of Object.entries(selected.copy))if(key!=='title'&&key!=='conclusion')add(({body:'正文',subtitle:'副标题',caption:'图注',action:'行动提示'})[key]??key,value);
    if(selected.points?.length)add('讲述要点',selected.points.join('\n'));
    add('接下来',selected.transition||selected.next_title);root.append(info);
    if(selected.prompt){const prompt=el('details',undefined,'story-prompt');prompt.open=true;prompt.append(el('summary','低画质视觉层提示词'),el('p','下列提示词将用于生成视觉层；拟用文案按草图中的文字区域单独排版。生成结果仍需你审阅。','story-hint'),el('pre',selected.prompt));root.append(prompt);if(onSave)root.append(designEditor(board,selected,onSave));}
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
