(() => {
  'use strict';
  const live=window.pptWorkbenchLive, material=window.pptWorkbenchMaterial, data=JSON.parse(document.getElementById('workbench-data').textContent), token=window.__pptWorkbenchToken||location.hash.slice(1);
  const stages={research:'研究与需求',materials:'资料与素材',style:'风格选择',narrative:'叙事结构',pages:'逐页内容',requests:'正式页面生成请求',layout:'低画质布局',final:'最终画面',editable:'可编辑 PPT',delivery:'最终交付'};
  const substages={'style-requests':'风格候选生成请求'};
  const labels={topic:'主题',purpose:'用途',audience:'受众',use_context:'使用场合',time_range:'时间范围',source_policy:'来源要求',confidentiality:'保密等级',page_budget:'页数',duration_minutes:'演讲时长',language:'语言',exclusions:'排除内容',key_messages:'关键信息',scope:'范围',tone:'语气',wording:'表达方式',value:'内容',origin:'来源类型',evidence_ref:'核对依据',statement:'结论',claim_id:'事实编号',supporting:'支持来源',contradicting:'反证',limitations:'限制',publisher:'发布者',location:'来源地址',retrieved_at:'获取时间',published_at:'发表时间',status:'状态',page_id:'页码',copy:'正文',speaker:'讲稿',layout:'布局',title:'标题',body:'内容',conclusion:'结论',points:'讲述要点',transition:'衔接',seconds:'秒数',description:'说明',safer_wording:'建议表述',exact_content:'文字与数据准确',glyph_coverage:'文字无缺字',readability:'清晰可读',layout_preservation:'布局一致',visual_artifacts:'图像无异常',visual_safe_regions:'图像未侵入文字区','4k_provenance':'清楚原生或放大画质来源',style_match:'风格符合要求',visual_no_text_or_logos:'视觉层没有错误文字或标志',copy_and_citations:'文案与引用准确',readability_contrast:'文字对比与阅读清晰',geometry_and_hierarchy:'几何位置与层级合理',meaningful_difference:'候选方向有明确差异',audience_fit:'适合目标受众',palette_and_typography:'配色与字体适合',composition_and_imagery:'构图与图像风格适合',page_order:'页序正确',exact_content_and_notes:'正文与讲稿准确',visual_continuity:'跨页风格一致',typography_wrapping:'字体和换行正确',visual_assets:'素材无缺失',object_editability:'关键内容可编辑',zero_issues:'没有未解决的问题',style_continuity:'整体风格连贯',density_balance:'内容密度合理',narrative_rhythm:'讲述节奏合理',material_repetition:'素材重复合理',dimensions:'页面尺寸正确',color_contrast:'颜色与对比符合要求',geometry_alignment:'几何与对齐正确',visual_crop:'图片裁切正确',citations:'引用完整',no_missing_or_flattened_content:'无缺失或整页压平'};
  const label=k=>labels[k]||k;
  const values={user_explicit:'用户已确认',model_suggestion:'建议，待确认',workspace_fact:'来自任务资料',external_evidence:'来自核验资料',verified:'已核验',insufficient:'证据不足',public:'可公开',primary:'一手来源',quality:'媒体来源',user:'用户材料',critical:'关键',important:'重要',context:'背景', 'non-critical':'非关键限制'};
  Object.assign(labels,{questions:'研究问题',question:'问题',critical:'是否关键',tracks:'研究分工',question_ids:'关联问题',fact_cutoff:'资料截止时间',budgets:'预算',queries:'查询次数',sources:'来源数量',retries:'重试次数',concurrency:'并行数',allowed_tiers:'允许的来源',max_age_days:'时效范围（天）',risks:'需要注意的条件',criticality:'重要程度',allowed_usage:'可用范围',source_id:'来源编号',tier:'来源等级',access:'公开性',gap_id:'限制编号',question_id:'关联问题',severity:'影响程度',outcomes:'核验结果',claim_ids:'关联结论',issues:'待处理问题',ready_for_review:'是否可评审',usage:'实际用量',accepted_gaps_required:'需确认的限制'});
  Object.assign(labels,{claims:'结论核验',kind:'核验类型',risk:'风险',rationale:'判断依据',attribution:'来源归因',source_ids:'引用来源',method:'计算方法',artifacts:'复算工件',role:'证据用途',file:'文件',verification:'关键结论核验',result:'核验结果',state:'当前阶段',missing_tracks:'待完成研究线'});
  Object.assign(labels,{time:'研究用时',warnings:'进度提醒',time_limit:'用户明确时限',estimated_seconds:'预计用时（秒）',used_seconds:'已记录用时（秒）',hard_limit_seconds:'用户明确时限（秒）',estimate_exceeded:'超过预计用时',limit_exceeded:'超过用户明确时限',user_message_ref:'用户要求依据'});
  Object.assign(labels,{model:'模型',quality:'画质',size:'尺寸',prompt:'完整提示词',max_requests:'最多请求次数',max_cost:'费用上限',pricing_status:'价格信息',data_scope:'发送的数据范围',candidate_id:'候选方向',authorization:'执行授权',receipt:'执行回执',result_state:'结果状态',request_count:'请求数量',execution_status:'执行状态',authorization_source:'授权来源',request_type:'请求用途'});
  Object.assign(values,{primary_record:'一手原始记录',derived_calculation:'可复算派生结果',attributed_report:'明确归因的报告',independent:'独立交叉佐证',standard:'一般风险',high:'高风险',corroborated:'已交叉佐证','requires-limitation-acceptance':'待明确接受使用限制',blocked:'证据校验阻塞',collecting:'研究尚在收集','aggregate-required':'需要重新汇总','awaiting-review':'等待研究结果评审',conflicted:'存在资料差异',partially_verified:'部分核实',stale:'已过时'});
  Object.assign(values,{'research-time-estimate-exceeded':'研究耗时超过估算（进度提醒）','research-time-limit-exceeded':'研究超过用户明确时限'});
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
  const panel=el('dialog',undefined,'canvas-review');panel.id='canvas-review';panel.setAttribute('aria-labelledby','canvas-review-title');
  const header=el('header'), title=el('h2','查看与评审');title.id='canvas-review-title';
  const back=el('button','返回画布');back.id='canvas-review-close';back.onclick=()=>panel.close();
  const edit=el('button','编辑当前节点');edit.id='canvas-node-edit';edit.hidden=true;edit.onclick=()=>window.pptWorkbenchNodeEdit?.(focusPage);const heading=el('div',undefined,'canvas-review-heading');heading.append(el('small','PPT 工作台 / 环节详情'),title);header.append(heading,edit,back);
  const mark=el('button','框选并提出意见');mark.id='canvas-image-mark';mark.hidden=true;mark.onclick=()=>window.pptWorkbenchImageMark?.(focusPage);header.insertBefore(mark,back);
  const briefEdit=el('button','修改制作需求');briefEdit.id='canvas-brief-edit';briefEdit.hidden=true;briefEdit.onclick=()=>renderEditor(current);header.insertBefore(briefEdit,back);
  const nav=el('nav',undefined,'canvas-review-nav');nav.setAttribute('aria-label','制作环节');
  const status=el('p',undefined,'canvas-review-status'), body=el('div',undefined,'canvas-review-body'), footer=el('footer',undefined,'canvas-review-footer');
  status.setAttribute('role','status');panel.append(header,nav,status,body,footer);document.body.append(panel);
  let current=null,requestNumber=0,focusPage=null,sending=false,activeFeedback=null,interactionContext={editable:false,markable:false};
  const previousViews=new Map();
  nav.append(el('small','制作流程','review-nav-label'));
  for(const [index,[id,name]] of Object.entries(stages).entries()){const b=el('button');b.append(el('span',String(index+1).padStart(2,'0'),'review-stage-number'),el('span',name));b.dataset.stage=id;b.onclick=()=>open(id);nav.append(b);}
  function renderValue(value,depth=0){
    if(value===null||value===undefined)return el('span','—');
    if(typeof value!=='object'){
      if(typeof value==='string'&&/^https?:\/\//.test(value)){const a=el('a',value);a.href=value;a.target='_blank';a.rel='noopener noreferrer';return a;}
      return el('span',typeof value==='boolean'?(value?'是':'否'):(values[value]??String(value)));
    }
    if(Array.isArray(value)){const list=el('div',undefined,'review-items');for(const item of value){const row=el('div',undefined,'review-item');row.append(renderValue(item,depth+1));list.append(row);}return list;}
    if(Object.hasOwn(value,'value')&&Object.hasOwn(value,'origin')){const item=el('div');item.append(renderValue(value.value,depth+1),el('small',values[value.origin]??value.origin,'review-origin'));if(value.evidence_ref)item.title=value.evidence_ref;return item;}
    const dl=el('dl');
    for(const [key,v] of Object.entries(value)){
      if(/(?:_hash|sha256|^hashes$|^upstream$|^runtime$|^renderer$|^review$|^output$|^schema_version$|^independence_key$)/.test(key))continue;
      const row=el('div',undefined,'review-property'),dt=el('dt',label(key)),dd=el('dd');dd.append(renderValue(v,depth+1));row.append(dt,dd);dl.append(row);
    }
    return dl;
  }
  function statusMessage(code){const [kind,id]=String(code).split(':');const research={
    'invalid-style-execution-authorization':'风格生成授权与当前请求不一致，请助手核对原始记录；不得重复授权或重发。',
    'duplicate-style-execution-authorization':'当前风格请求存在重复授权记录，请助手核对原始记录；不得重复授权或重发。',
    'critical-claim-unverified':'关键结论 '+id+' 尚未满足证据要求：补充独立佐证，或为适用的一手记录、可复算结果、归因报告登记核验方式与使用限制。',
    'critical-question-incomplete':'关键问题 '+id+' 的核心结论仍不完整；请核对核心证据，并明确非关键差异的影响范围。',
    'critical-gap':'关键资料缺口 '+id+' 尚未解决。',
    'stale-source':'来源 '+id+' 超出约定时效范围，需要重新核验。',
    'calculation-evidence-changed':'结论 '+id+' 的计算依据已变化，请重新计算和核验。',
    'research-aggregation-required':'核验方式已更新，请重新汇总现有研究结果；无需重复检索。',
    'stale-evidence-assessment':'研究证据已变化，需更新绑定当前证据的核验记录。',
    'research-budget-exceeded':'研究的查询、来源或重试次数已超出批准上限，请核对对应限制。',
    'research-time-limit-exceeded':'研究用时已超过用户明确指定的时限；已有成果已保留，需要调整明确时限后再继续。',
    'research-summary-evidence-required':'研究后的关键信息需关联本次已核实的结论，并标明为待确认的研究归纳。',
    'final-brief-incomplete':'最终制作需求仍有缺项，请先由助手根据本次研究补齐待审内容。',
    'coverage-mismatch':'保存的覆盖结果与实时证据不一致，请重新汇总。',
    'corpus-track-mismatch':'事实或来源台账与研究记录不一致，请核对后重新汇总。'
  };if(research[kind])return research[kind];return ({'sharp-runtime-required':'图像校验运行环境未加载，请重新启动更新后的画布服务；已有任务数据仍保留。','canvas-changes-requested':'还有退回修改意见，请先核对修改结果或撤回意见。','stale-canvas-review':'内容已有更新，请重新查看后确认。','canvas-observations-required':'请逐项核对并勾选。','canvas-limitations-not-accepted':'请明确接受列出的资料限制。','canvas-selection-required':'请先选定一个候选方向。','explicit-canvas-approval-required':'请核对当前内容，并通过确认区提交决定。','review-resolution-requires-new-version':'目前还是退回时的版本，请等待修改；误提的意见可以撤回。','canvas-review-not-ready':'当前内容尚未满足该环节的批准条件。','ENOENT':'该环节尚未准备好。','brief-edit-requires-research-revision':'研究已开始或需求已批准，请先评估修改对研究及后续页面的影响。','no-brief-changes':'内容没有变化，请返回查看区确认需求。','invalid-brief-edit-value':'必填项不能为空；选填项可留空。','invalid-presentation-budget':'页数和时长须填写 1–1000 的整数。','invalid-opinion-resolution':'处理结果未保存，请重新打开这条意见后再确认。','opinion-withdrawal-reason-required':'撤回意见前，请填写撤回原因。'})[code]||code;}
  async function post(type,input){
    if(!data.live||material?.disconnected)return material.queue({type,input});
    const response=await fetch('/operation',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({type,input})});
    const result=await response.json();if(!response.ok){const error=Error(statusMessage(result.error));error.code=result.error;throw error;}return result;
  }
  function busyControls(){for(const root of [body,footer])for(const button of root.querySelectorAll('button'))if(!button.disabled){button.dataset.reviewBusy='';button.disabled=true;}}
  function releaseControls(){panel.querySelectorAll('[data-review-busy]').forEach(b=>{delete b.dataset.reviewBusy;b.disabled=false;});}
  let renderSubmissionState=null;
  async function perform(type,input){
    if(sending)return;
    sending=true;busyControls();footer.setAttribute('aria-busy','true');
    try{
      const result=await post(type,input);
      if(result.queued){renderSubmissionState?.();footer.querySelector('.review-decision-receipt')?.focus({preventScroll:true});return;}
      const oldDraft=material?.getDraft(current.stage,current.content_hash);
      if(oldDraft)material.setDraft(current.stage,current.content_hash,{...oldDraft,intent:null});
      await open(current.stage,focusPage,interactionContext.editable,interactionContext.markable,activeFeedback);
      await live.refreshFeedback?.();live.message('本次操作已记录到任务。');
    }catch(e){
      if(e.code==='stale-canvas-review')await open(input.stage,focusPage,interactionContext.editable,interactionContext.markable,activeFeedback);
      status.textContent=e.message;
      const feedback=footer.querySelector('.review-submit-feedback');if(feedback){feedback.textContent=e.message;feedback.classList.remove('pending');}
    }finally{
      sending=false;releaseControls();footer.removeAttribute('aria-busy');
      const approve=footer.querySelector('[data-approve]');if(current&&approve)approve.disabled=!current.can_approve||Boolean(material?.pendingSubmission(current.stage));
    }
  }

  function limitationChanges(previous,view){
    if(!previous||previous.content_hash===view.content_hash||previous.locked||view.locked||previous.phase!==view.phase)return null;
    const old=new Map(previous.accept.map(g=>[g.id,JSON.stringify(g)])),now=new Map(view.accept.map(g=>[g.id,JSON.stringify(g)]));
    const added=[...now.keys()].filter(id=>!old.has(id)),changed=[...now.keys()].filter(id=>old.has(id)&&old.get(id)!==now.get(id)),removed=[...old.keys()].filter(id=>!now.has(id));
    return {added,changed,removed};
  }
  function renderLimitations(view,changes){
    const data=view.limitations;if(!data)return null;
    const section=el('section',undefined,'review-limitations');section.id='canvas-limitations';section.tabIndex=-1;
    section.setAttribute('aria-labelledby','canvas-limitations-title');
    const heading=el('h3','本次有 '+data.groups.length+' 类使用限制，涉及 '+data.record_count+' 条记录');heading.id='canvas-limitations-title';section.append(heading);
    section.append(el('p','请先查看分类摘要；需要核查时可展开明细。全部限制只需一次整体确认。','review-limitations-hint'));
    const summaries=el('ul',undefined,'review-limitation-summaries');
    for(const group of data.groups){const row=el('li');row.append(el('strong',group.title+' · '+group.record_count+' 条'),el('p',group.summary));summaries.append(row);}
    section.append(summaries);
    const details=el('details',undefined,'review-limitation-details');details.id='canvas-limitations-details';
    details.append(el('summary','查看全部 '+data.record_count+' 条明细'));
    if(data.detail_count<data.record_count)details.append(el('p','相同表述已合并展示，所有原始记录仍包含在本次确认中。','review-limitations-hint'));
    for(const group of data.groups){const part=el('section');part.append(el('h4',group.title));
      for(const item of group.entries){const row=el('article',undefined,'review-limitation-entry');
        row.dataset.limitationIds=item.ids.join(' ');
        const added=item.ids.some(id=>changes?.added.includes(id)),changed=item.ids.some(id=>changes?.changed.includes(id));
        if(added||changed){row.classList.add('is-changed');row.append(el('small',added?'新增':'已调整','review-limitation-change-tag'));}
        row.append(el('p',item.description));if(item.safer_wording)row.append(el('p','建议表述：'+item.safer_wording));
        row.append(el('small','记录：'+item.ids.join('、'),'review-limitations-hint'));part.append(row);
      }details.append(part);
    }
    section.append(details);return section;
  }
  function appendFeedbackContext(view){
    const item=view.feedback.find(i=>i.id===activeFeedback);if(!item)return;
    const context=el('aside',undefined,'review-feedback-context');context.append(el('small',item.status==='open'?'正在处理这条意见':'这条意见已处理'),el('p',item.note));body.append(context);
  }
  function renderEditor(view){
    if(!view?.editor?.enabled)return;
    body.replaceChildren();footer.hidden=true;briefEdit.hidden=true;appendFeedbackContext(view);
    const form=el('form',undefined,'canvas-brief-editor');form.id='canvas-brief-editor';
    form.append(el('h3','修改制作需求'),el('p','直接修改已有内容。保存不会批准需求，也不会自动关闭意见。','brief-editor-hint'));
    const fields=el('div',undefined,'brief-editor-fields'),original=new Map();
    for(const field of view.editor.fields){
      const row=el('label',undefined,'brief-edit-field'),caption=el('span',field.label+(field.required?'':'（选填）')),control=el(field.kind==='select'?'select':field.kind==='number'?'input':'textarea');control.id='brief-edit-'+field.name;control.name=field.name;caption.htmlFor=control.id;
      if(field.kind==='select'){control.append(new Option('请选择',''));for(const value of field.options)control.append(new Option(values[value]??({private:'仅限内部',sensitive:'敏感资料'}[value])??value,value));}
      else if(field.kind==='number'){control.type='number';control.min='1';control.max='1000';control.step='1';}
      else {control.rows=['audience','use_context','source_policy'].includes(field.name)?3:2;control.maxLength=2000;}
      control.required=field.required;control.value=Array.isArray(field.value)?field.value.join('；'):String(field.value);original.set(field.name,control.value);row.append(caption,control);fields.append(row);
    }
    const editDraft=material?.getDraft('edit:'+view.stage,view.content_hash);
    if(editDraft)for(const control of fields.querySelectorAll('[name]'))if(Object.hasOwn(editDraft,control.name))control.value=editDraft[control.name];
    fields.addEventListener('input',()=>material?.setDraft('edit:'+view.stage,view.content_hash,Object.fromEntries([...fields.querySelectorAll('[name]')].map(n=>[n.name,n.value]))));
    form.append(fields);
    const error=el('p',undefined,'brief-edit-error');error.setAttribute('role','alert');const actions=el('div',undefined,'brief-edit-actions'),cancel=el('button','取消编辑'),save=el('button','保存需求修改');cancel.type='button';save.type='submit';save.className='primary';cancel.onclick=()=>render(view);actions.append(cancel,save);form.append(error,actions);body.append(form);body.scrollTop=0;
    form.onsubmit=async event=>{event.preventDefault();if(sending)return;const changes={};for(const field of view.editor.fields){const control=form.elements.namedItem(field.name);if(control.value!==original.get(field.name))changes[field.name]=field.kind==='number'?Number(control.value):control.value;}
      if(!Object.keys(changes).length){error.textContent='内容没有变化，请修改后再保存。';return;}
      sending=true;save.disabled=true;cancel.disabled=true;
      try{const result=await post('edit-review',{stage:view.stage,content_hash:view.content_hash,fields:changes});if(result.queued){error.textContent='需求修改已记录，等待助手核验应用。';return;}await open(view.stage,null,false,false,activeFeedback);status.textContent='需求修改已保存。请核对新内容，再确认这条意见是否已处理。';live.message('制作需求已保存，意见仍待核对。');await live.refreshFeedback?.();}
      catch(e){error.textContent=e.message;}finally{sending=false;save.disabled=false;cancel.disabled=false;releaseControls();}
    };
  }
  function render(view){
    const decision=view.decision_context;
    window.pptWorkbenchUpdateBrief?.(view);
    current=view;title.textContent=view.title;body.replaceChildren();footer.replaceChildren();footer.hidden=false;briefEdit.hidden=!view.editor;briefEdit.disabled=!view.editor?.enabled;briefEdit.title=view.editor?.reason??'';
    appendFeedbackContext(view);
    if(view.next_actions?.length){
      const next=el('section',undefined,'review-next-actions');next.setAttribute('aria-label','本环节下一步');
      for(const action of view.next_actions){const item=el('div');if(action.reason)item.append(el('p',action.reason));const button=el('button',action.label);button.dataset.nextStage=action.stage;button.onclick=()=>open(action.stage);item.append(button);next.append(item);}body.append(next);
    }
    if(view.editor?.reason)body.append(el('p',view.editor.reason,'review-edit-limit'));
    if(view.research_time){
      const time=view.research_time,minutes=s=>Number((s/60).toFixed(1))+' 分钟',notice=el('aside',undefined,'review-time-notice');
      notice.dataset.state=time.limit_exceeded?'blocked':time.estimate_exceeded?'warning':'info';
      notice.append(el('strong',time.limit_exceeded?'已达到用户明确时限':time.estimate_exceeded?'研究耗时超过估算，可继续评审':'研究用时'));
      notice.append(el('p','预计 '+minutes(time.estimated_seconds)+(time.used_seconds===null?'':' · 已记录 '+minutes(time.used_seconds))+(time.hard_limit_seconds===null?' · 未设置用户明确时限':' · 用户明确时限 '+minutes(time.hard_limit_seconds))));
      notice.append(el('small',time.limit_exceeded?'保留真实耗时与已有成果，请先处理时限要求。':time.estimate_exceeded?'估时仅用于进度提醒，不影响成果评审；费用与请求次数限制仍分别校验。':'助手估时仅用于进度提醒；只有用户明确指定的时限才会阻断。'));
      body.append(notice);
    }
    const changes=view.localLimitationChanges;
    if(changes){
      const counts=[changes.added.length?'新增 '+changes.added.length+' 条':null,changes.changed.length?'调整 '+changes.changed.length+' 条':null,changes.removed.length?'移除 '+changes.removed.length+' 条':null].filter(Boolean);
      const notice=el('p',counts.length?'限制已更新（'+counts.join('，')+'），请核对变化并重新确认。':'内容已更新，请重新核对本次研究、需求及使用限制。','review-limitations-changed');notice.setAttribute('role','status');body.append(notice);
    }
    const limitationSummary=renderLimitations(view,changes);if(limitationSummary)body.append(limitationSummary);
    nav.querySelectorAll('button').forEach(b=>{const active=b.dataset.stage===(view.stage==='style-requests'?'style':view.stage.split(':')[0]);b.classList.toggle('active',active);if(active)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current');});
    status.dataset.state=view.locked?'approved':(view.blockers.length||view.approval_blocked)?'blocked':view.can_approve?'ready':'pending';
    status.textContent=view.locked?(view.phase==='brief'?'制作需求已确认，等待助手开展研究；研究结果完成后再单独审批。':decision.label+'已确认。仍可提出意见，历史记录会保留。'):view.approval_blocked?'还有退回修改意见待处理，完成后可继续审批。':view.blockers.length?'当前仍有待处理项：'+view.blockers.map(statusMessage).join('；'):view.can_approve?(view.phase==='brief'?'核对制作需求后可确认；这一步不批准尚未开展的研究。':'请核对'+decision.label+'，再确认或提出修改意见。'):'该环节的内容尚在准备中。';
    if(view.stage==='style-requests'&&view.generation_summary){status.dataset.state=view.blockers.length?'blocked':view.generation_summary.status;status.textContent=view.generation_summary.label+(view.blockers.length?'。'+view.blockers.map(statusMessage).join('；'):'。生成授权不等于风格方向确认。');}
    if(view.images.length){
      const gallery=el('section',undefined,'canvas-page-view'),screen=el('figure'),img=el('img'),caption=el('figcaption'),strip=el('div',undefined,'canvas-filmstrip');img.alt='当前页面';screen.append(img,caption);gallery.append(screen,strip);body.append(gallery);
      const show=p=>{focusPage=p.page_id;img.src=material?.image(p.file)??('/artifact/'+p.file.split('/').map(encodeURIComponent).join('/'));img.alt=p.title;caption.textContent=p.title;strip.querySelectorAll('button').forEach(b=>b.classList.toggle('active',b.dataset.pageId===p.page_id));};
      for(const p of view.images){const b=el('button',p.title);b.dataset.pageId=p.page_id;b.onclick=()=>show(p);strip.append(b);}show(view.images.find(p=>p.page_id===focusPage)||view.images[0]);
    }
    if(view.storyboard&&window.pptCanvasStoryboard){
      if(focusPage&&!view.storyboard.pages.some(p=>p.page_id===focusPage))focusPage=null;
      body.append(window.pptCanvasStoryboard.render(view.storyboard,{focusPage,onSelect:id=>{focusPage=id;render(view);body.scrollTop=0;},
        onSave:view.stage==='narrative'&&!view.locked?async(page_id,design)=>{const result=await post('edit-page-design',{before_hash:view.storyboard.plan_hash,page_id,design});if(result.queued){live.message('本页修改已记录，等待助手核验应用。');return;}await open(view.stage,page_id,true);live.message('本页生成方案已保存，草图与提示词已同步；请重新核对。');}:null}));
      edit.hidden=!focusPage;edit.textContent='编辑本页';
    }
    const pageData=view.blocks.flatMap(b=>Array.isArray(b.data)?b.data.filter(p=>p?.page_id):[]);
    const ids=[...new Set(pageData.map(p=>p.page_id))];
    if(ids.length){const select=el('select');select.setAttribute('aria-label','查看页面');select.append(new Option('整套页面',''));for(const id of ids)select.append(new Option(id,id));select.value=focusPage??'';select.onchange=()=>{focusPage=select.value||null;render(view);};body.append(select);}
    let detailsRoot=body;
    if(view.storyboard){detailsRoot=el('details',undefined,'story-source-details');detailsRoot.append(el('summary','结构、证据与字段详情'));body.append(detailsRoot);}
    for(const [index,block] of view.blocks.entries()){const section=el('details',undefined,'canvas-review-section');section.open=!view.storyboard&&(index===0||Boolean(focusPage));const summary=el('summary');summary.append(el('span',block.title));if(Array.isArray(block.data))summary.append(el('small',block.data.length+' 项','review-count'));section.append(summary);const data=focusPage&&Array.isArray(block.data)&&block.data.some(p=>p?.page_id===focusPage)?block.data.filter(p=>p.page_id===focusPage):block.data;section.append(renderValue(data));detailsRoot.append(section);}
    if(!view.blocks.length)body.append(el('p',view.blockers.length?'当前内容因加载错误未能展示。请先处理上方错误，无需重新制作或重复审批。':'内容准备好后会出现在这里，不需要另开页面。'));
    if(view.feedback.length){const history=el('section',undefined,'canvas-review-section');history.append(el('h3','意见与处理记录'));
      for(const item of view.feedback){const row=el('article');row.append(el('p',(item.decision==='request-changes'?'退回修改':'意见')+' · '+(item.status==='open'?'待处理':'已处理')),el('p',item.note));
        if(item.status==='open'){const reason=el('input');reason.placeholder='处理说明（选填）；撤回时需填写原因';reason.setAttribute('aria-label','处理说明或撤回原因');reason.maxLength=1000;reason.oninput=()=>reason.setCustomValidity('');
          for(const [decision,caption] of [['resolve','确认已处理'],['withdraw','撤回这条意见']]){const b=el('button',caption);b.onclick=()=>{if(decision==='withdraw'&&!reason.value.trim()){reason.setCustomValidity('请填写撤回原因');reason.reportValidity();reason.focus();return;}reason.setCustomValidity('');perform('resolve-opinion',{id:item.id,stage:view.stage,content_hash:view.content_hash,decision,note:reason.value});};row.append(b);}row.prepend(reason);}
        history.append(row);}body.append(history);}
    const observation=el('div',undefined,'canvas-observations');
    if(view.choices.length){const select=el('select');select.id='canvas-choice';select.append(new Option(view.stage.endsWith('requests')?'选择一个请求':'选择一个方向',''));for(const c of view.choices)select.append(new Option(c.label,c.id));observation.append(select);}
    for(const c of view.checks){const l=el('label'),box=el('input');box.type='checkbox';box.dataset.check=c.id;const parts=c.label.split(' · ');l.append(box,el('span',parts.map(label).join(' · ')));observation.append(l);}
    if(view.accept.length){const l=el('label'),box=el('input');box.type='checkbox';box.dataset.acceptLimitations='';box.checked=false;
      box.setAttribute('aria-describedby','canvas-limitations-title');l.append(box,el('span',view.limitations.confirmation_label));observation.append(l);
      const show=el('button','查看限制摘要');show.type='button';show.className='review-limitations-link';show.onclick=()=>{limitationSummary.scrollIntoView({block:'start'});limitationSummary.focus({preventScroll:true});};observation.append(show);
    }
    const checklist=el('details',undefined,'canvas-review-section review-checklist');checklist.open=false;checklist.append(el('summary','核对与确认'),observation);
    if(view.checks.length||view.accept.length||view.choices.length)body.append(checklist);
    const composer=el('section',undefined,'review-composer');composer.id='canvas-confirmation';composer.hidden=true;composer.setAttribute('aria-labelledby','canvas-confirmation-title');
    const intro=el('div',undefined,'review-decision-intro'),kicker=el('small','本次确认'),decisionTitle=el('h3',decision.label),effect=el('p',decision.effect);
    decisionTitle.id='canvas-confirmation-title';effect.id='canvas-confirmation-effect';intro.append(kicker,decisionTitle,effect);
    const fields=el('div',undefined,'review-confirm-fields');
    const composerTitle=el('label','补充说明（选填）');composerTitle.htmlFor='canvas-review-note';const note=el('textarea');note.id='canvas-review-note';note.maxLength=2000;note.rows=2;note.setAttribute('aria-label','补充说明或修改意见');
    fields.append(composerTitle,note);composer.append(intro,fields);footer.append(composer);
    const submitFeedback=el('p',undefined,'review-submit-feedback');submitFeedback.id='canvas-submit-feedback';submitFeedback.setAttribute('role','alert');
    let intent=null;
    const draft=material?.getDraft(view.stage,view.content_hash);
    if(draft){for(const box of observation.querySelectorAll('[data-check]'))box.checked=draft.checks?.[box.dataset.check]===true;const accept=observation.querySelector('[data-accept-limitations]');if(accept)accept.checked=draft.accepted===true;const choice=observation.querySelector('select');if(choice)choice.value=draft.choice??'';note.value=draft.note??'';}
    const saveDraft=()=>material?.setDraft(view.stage,view.content_hash,{checks:Object.fromEntries([...observation.querySelectorAll('[data-check]')].map(n=>[n.dataset.check,n.checked])),accepted:observation.querySelector('[data-accept-limitations]')?.checked??false,choice:observation.querySelector('select')?.value??null,note:note.value,intent,view:{content_hash:view.content_hash,phase:view.phase,locked:view.locked,accept:view.accept}});
    observation.addEventListener('change',saveDraft);note.addEventListener('input',saveDraft);
    const restoreChecklist=()=>{if(checklist.parentElement===fields){body.append(checklist);checklist.open=false;}};
    const actions=el('div',undefined,'canvas-review-actions');
    const approve=el('button',view.locked?decision.label+'已确认':decision.entry_label);approve.dataset.approve='';approve.disabled=!view.can_approve;approve.setAttribute('aria-expanded','false');approve.setAttribute('aria-controls',composer.id);
    if(view.stage==='style-requests'&&view.locked)approve.textContent=view.generation_summary?.status==='outcome-unknown'?'需核对原请求结果':view.generation_summary?.status==='generated'?'候选已生成':'当前请求已授权';
    const submitApproval=()=>perform('approve-review',{stage:view.stage,content_hash:view.content_hash,decision:'approve',checks:Object.fromEntries([...observation.querySelectorAll('[data-check]')].map(n=>[n.dataset.check,n.checked])),accepted:observation.querySelector('[data-accept-limitations]')?.checked?view.accept.map(g=>g.id):[],choice:observation.querySelector('select')?.value??null,note:note.value});
    const comment=el('button','提意见'),reject=el('button','退回修改');
    const submit=el('button','提交确认'),cancel=el('button','返回查看');submit.id='canvas-decision-submit';submit.setAttribute('aria-describedby','canvas-confirmation-effect canvas-submit-feedback');
    const begin=(mode,restoring=false)=>{
      if(sending||material?.pendingSubmission(view.stage)||(mode==='approve'&&!view.can_approve))return;
      intent=mode;composer.hidden=false;actions.hidden=true;receipt.hidden=true;approve.setAttribute('aria-expanded','true');
      submitFeedback.textContent='';submitFeedback.classList.remove('pending');
      kicker.textContent=mode==='approve'?'本次确认':mode==='comment'?'提出意见':'请求修改';
      decisionTitle.textContent=mode==='approve'?decision.label:mode==='comment'?'对'+decision.label+'提意见':'退回'+decision.label;
      effect.textContent=mode==='approve'?decision.effect:mode==='comment'?'助手会读取并处理这条意见。': '说明需要调整的内容，处理完成并重新核对后再确认。';
      composerTitle.textContent=mode==='approve'?'补充说明（选填）':mode==='comment'?'你的意见（必填）':'修改原因（必填）';
      note.placeholder=mode==='approve'?'有补充再填写，无需输入“同意”。':mode==='comment'?'请写下你的具体意见。':'请说明哪里需要修改、期望如何调整。';note.required=mode!=='approve';
      submit.textContent=mode==='approve'?decision.submit_label:mode==='comment'?'提交意见':'提交修改要求';
      submit.className=mode==='reject'?'danger':'primary';
      if(mode==='approve'&&(view.checks.length||view.accept.length||view.choices.length)){
        fields.prepend(checklist);checklist.open=true;
        const missing=observation.querySelector('input:not(:checked),select');(missing??submit).focus({preventScroll:true});
      }else{restoreChecklist();note.focus();}
      if(!restoring)saveDraft();
    };
    observation.addEventListener('change',()=>{submitFeedback.textContent='';observation.querySelectorAll('.review-check-missing').forEach(n=>n.classList.remove('review-check-missing'));});
    submit.onclick=()=>{
      if(sending||!intent||material?.pendingSubmission(view.stage))return;
      submitFeedback.classList.remove('pending');
      if(intent==='approve'){
        const missing=[...observation.querySelectorAll('input[type="checkbox"]')].filter(n=>!n.checked),choice=observation.querySelector('select');
        if(missing.length||(choice&&!choice.value)){
          submitFeedback.textContent=missing.length?'还有 '+missing.length+' 项未勾选，请先核对上方确认项。':'请先选择本次确认的方向或请求。';
          checklist.open=true;missing.forEach(n=>n.closest('label').classList.add('review-check-missing'));
          const target=missing[0]??choice;target.focus({preventScroll:true});target.scrollIntoView({block:'nearest'});return;
        }
      }else if(!note.value.trim()){
        submitFeedback.textContent=intent==='comment'?'请填写具体意见。':'请填写修改原因。';note.focus();return;
      }
      saveDraft();submitFeedback.textContent='正在提交，请稍候…';submitFeedback.classList.add('pending');
      return intent==='approve'?submitApproval():perform('review-opinion',{stage:view.stage,content_hash:view.content_hash,decision:intent==='comment'?'comment':'request-changes',note:note.value});
    };
    note.oninput=()=>{note.setCustomValidity('');submitFeedback.textContent='';};
    cancel.onclick=()=>{restoreChecklist();composer.hidden=true;actions.hidden=false;approve.setAttribute('aria-expanded','false');const opener=intent==='approve'?approve:intent==='comment'?comment:reject;intent=null;saveDraft();opener.focus();};
    const composeActions=el('div',undefined,'review-compose-actions');composeActions.append(cancel,submit);composer.append(submitFeedback,composeActions);
    approve.onclick=()=>begin('approve');comment.onclick=()=>begin('comment');reject.onclick=()=>begin('reject');
    const hintText=view.stage==='style-requests'?(view.generation_summary?.status==='outcome-unknown'?'执行结果待核对':view.locked?'当前生成请求已授权':'查看请求后再授权'):view.locked?'当前版本已确认':'查看后再确认';
    const hint=el('small',hintText,'review-action-hint');actions.append(hint,comment,reject,approve);footer.append(actions);
    const receipt=el('section',undefined,'review-decision-receipt');receipt.hidden=true;receipt.setAttribute('role','status');receipt.tabIndex=-1;
    const receiptTitle=el('strong'),receiptText=el('p'),recordButton=el('button','查看提交记录'),saveButton=el('button','保存材料并交给助手');recordButton.onclick=()=>material?.openRecords();saveButton.onclick=()=>material?.save();receipt.append(receiptTitle,receiptText,saveButton,recordButton);footer.append(receipt);
    renderSubmissionState=()=>{
      const pending=material?.pendingSubmission(view.stage),others=material?.pendingSubmissions?.()??[];
      if(!pending){
        if(others.length){receipt.hidden=false;receiptTitle.textContent='其它环节有 '+others.length+' 项待核验提交';receiptText.textContent=others.map(s=>s.stage_label+' · '+s.action_label+' · '+s.status_text).join('；')+'。本环节可独立提交，应用时仍核对各自依赖与内容版本。';}
        return false;
      }
      restoreChecklist();composer.hidden=true;actions.hidden=true;receipt.hidden=false;
      receiptTitle.textContent=pending.status==='pending'?(pending.operation.type==='approve-review'?'确认已记录':pending.operation.input.decision==='request-changes'?'修改要求已记录':'操作已记录'):pending.status_text;
      receiptText.textContent=pending.stage_label+' · '+pending.action_label+' · '+pending.operation.submitted_at+'。'+pending.status_text+'。等待助手核验应用，当前环节尚未因此确认。';
      status.dataset.state=pending.status==='pending'?'submitted':pending.status;
      status.textContent=receiptTitle.textContent+'，等待助手核验。';return true;
    };
    if(!renderSubmissionState()&&draft?.intent&&(!view.locked||draft.intent!=='approve'))begin(draft.intent,true);

    if(sending)busyControls();

  }
  async function open(stage,pageId=null,editable=false,markable=false,feedbackId=null,startEditing=false){
    if(!Object.hasOwn(stages,stage)&&!Object.hasOwn(substages,stage)&&!stage.startsWith('editable:'))return;
    renderSubmissionState=null;activeFeedback=feedbackId;interactionContext={editable,markable};current=null;briefEdit.hidden=true;edit.hidden=true;mark.hidden=true;focusPage=pageId;const request=++requestNumber;title.textContent=stages[stage]??substages[stage]??'可编辑页面';status.textContent='正在读取当前内容…';body.replaceChildren();footer.replaceChildren();if(!panel.open)panel.showModal();
    try{let view;if(data.live&&!material?.disconnected){try{const response=await fetch('/review/'+stage,{headers:{Authorization:'Bearer '+token}});view=await response.json();if(!response.ok)throw Error(statusMessage(view.error));await material?.rememberReview(view);}catch(e){if(!material)throw e;view=material.readReview(stage);material.disconnected=true;material.message('连接已结束，完整材料与标记仍可查看；新提交由助手核验应用。');}}else view=material.readReview(stage);if(request!==requestNumber)return;view.localLimitationChanges=limitationChanges(previousViews.get(stage)??material?.previousDraft(stage,view.content_hash)?.view,view);previousViews.set(stage,{content_hash:view.content_hash,accept:view.accept,locked:view.locked,phase:view.phase});edit.hidden=!editable;mark.hidden=!markable;render(view);if(startEditing&&view.editor?.enabled)renderEditor(view);}catch(e){status.textContent=e.message;}
  }
  window.addEventListener('ppt-material-submission-change',()=>{if(current&&panel.open&&!sending)render(current);});
  window.pptWorkbenchReview={open,close:()=>panel.close(),handleFeedback:item=>open(item.stage,null,false,false,item.id,true)};
  const entry=el('button','查看与评审');entry.id='canvas-review-open';entry.onclick=()=>open('research');document.querySelector('.header-actions').prepend(entry);
})();
