(() => {
  'use strict';
  if (!JSON.parse(document.getElementById('workbench-data').textContent).live) return;
  const runtime = JSON.parse(document.getElementById('workbench-data').textContent).runtime;
  const token = window.__pptWorkbenchToken || location.hash.slice(1);
  const banner = document.createElement('div');
  banner.id = 'live-status'; banner.setAttribute('role', 'status');
  Object.assign(banner.style, { position: 'fixed', top: '58px', left: '16px', zIndex: '100', background: '#fff', padding: '10px', border: '1px solid #ccd1d7', borderRadius: '8px', maxWidth: 'min(560px,90vw)' });
  const statusText = document.createElement('span');
  statusText.textContent = '已连接任务 · ' + runtime.run_id + ' · ' + runtime.stage;
  banner.append(statusText);
  document.body.append(banner);
  const dialog = document.createElement('dialog'); dialog.id = 'live-confirm';
  dialog.innerHTML = '<h2>确认修改影响</h2><p id="live-impact"></p><pre id="live-impact-detail"></pre><button id="live-confirm-apply">确认重开并保存修改</button><button id="live-confirm-cancel">取消</button>';
  document.body.append(dialog);
  const friendly = code => ({
    'stale-workbench-response': '任务已有新版本，请刷新后重新修改。当前调整尚未提交。',
    'downstream-revision-not-supported': '这套页面已有后续阶段批准，需要先由助手规划受控重开。当前修改没有写入。',
    'current-workbench-image-required': '请选择已生成的当前图片；占位图和旧图不能提交修改。',
    'feedback-resolution-requires-new-image': '请先完成图片修改，再查看新图并确认问题已解决。',
    'selected-style-not-approved': '风格尚未完成正式观察和批准。',
    'style-change-requires-downstream-revision': '风格已经锁定，请先通过助手安排受控修订。',
    'generated-style-candidate-required': '这个方向还没有生成候选图。',
  }[code] || '未保存：' + code);
  let busy = false;
  async function call(action) {
    if (window.pptWorkbenchMaterial) {
      const result = await window.pptWorkbenchMaterial.submit(action);
      return result.result ?? result;
    }
    const response = await fetch('/operation', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(action) });
    const result = await response.json();
    if (!response.ok) throw Error(friendly(result.error));
    return result;
  }
  async function send(action, reload = true) {
    if(window.pptWorkbenchMaterial?.disconnected)return window.pptWorkbenchMaterial.send(action);
    if (busy) return false;
    busy = true;
    try {
      let result = await call(action);
      if (result.status === 'revision-confirmation-required') {
        document.getElementById('live-impact').textContent = result.message;
        document.getElementById('live-impact-detail').textContent = JSON.stringify(result.impact, null, 2);
        const confirmed = await new Promise(resolve => {
          document.getElementById('live-confirm-apply').onclick = () => { dialog.close(); resolve(true); };
          document.getElementById('live-confirm-cancel').onclick = () => { dialog.close(); resolve(false); };
          dialog.oncancel = () => resolve(false); dialog.showModal();
        });
        if (!confirmed) return false;
        result = await call({ ...action, confirmation: { decision: 'apply-revision', review_hash: result.review_hash } });
      }
      statusText.textContent = '已保存到当前任务；阶段批准仍按评审流程执行。';
      if (reload) location.reload();
      return result;
    } catch (e) { statusText.textContent = e.message; return false; }
    finally { busy = false; }
  }
  window.pptWorkbenchLive = { send, message: text => { statusText.textContent = text; },
    async marks(marks) {
      if(window.pptWorkbenchMaterial?.disconnected)return window.pptWorkbenchMaterial.marks(marks);
      if (window.pptWorkbenchMaterial) {
        const result = await send({ type: 'feedback-marks', input: { review_hash: runtime.snapshot_hash, marks: [...marks] } });
        if (result) marks.splice(0);
        return result;
      }
      let current = runtime.snapshot_hash;
      try { for (const mark of [...marks]) {
        if (!await send({ type: 'feedback', input: { kind: 'mark', review_hash: current, ...mark } }, false)) return false;
        marks.splice(marks.indexOf(mark), 1);
        const result = await fetch('/snapshot', { headers: { Authorization: 'Bearer ' + token } });
        if (!result.ok) throw Error('任务状态变化，请刷新后查看已保存标记。');
        current = (await result.json()).snapshot_hash;
      } } catch (e) { statusText.textContent = e.message; return false; }
      location.reload(); return true;
    } };
  const controls = document.createElement('span'); controls.style.marginLeft = '12px';
  const refresh = document.createElement('button'); refresh.textContent = '刷新任务'; refresh.onclick = () => location.reload(); controls.append(refresh);
  const stageNames={research:'研究与需求',materials:'资料与素材',style:'风格选择',narrative:'叙事结构',pages:'逐页内容',requests:'生成请求',layout:'低画质布局',final:'最终画面',editable:'可编辑 PPT',delivery:'最终交付'};
  const feedback=document.createElement('button');feedback.id='live-feedback';
  const panel=document.createElement('dialog');panel.id='live-feedback-panel';panel.className='feedback-inbox';panel.setAttribute('aria-labelledby','feedback-title');
  const inboxHeader=document.createElement('header'),heading=document.createElement('div'),title=document.createElement('h2'),subtitle=document.createElement('p');title.id='feedback-title';title.textContent='待处理意见';subtitle.textContent='打开对应内容，修改后再核对处理结果。';heading.append(title,subtitle);
  const close=document.createElement('button');close.textContent='×';close.setAttribute('aria-label','关闭待处理意见');close.onclick=()=>panel.close();inboxHeader.append(heading,close);
  const list=document.createElement('div');list.className='feedback-inbox-list';panel.append(inboxHeader,list);document.body.append(panel);
  let feedbackHash=runtime.snapshot_hash;
  function renderFeedback(items){
    const open=items.filter(i=>i.status==='open');feedback.textContent='待处理 '+open.length;list.replaceChildren();
    if(!open.length){const empty=document.createElement('p');empty.className='feedback-empty';empty.textContent='当前没有待处理意见';list.append(empty);}
    for(const item of open){
      const row=document.createElement('article');row.className='feedback-inbox-item';const meta=document.createElement('div');meta.className='feedback-inbox-meta';
      const stage=document.createElement('span');stage.textContent=stageNames[item.stage]??(item.kind==='style'?'风格选择':'页面意见');const tag=document.createElement('small');tag.textContent='待处理';meta.append(stage,tag);
      const note=document.createElement('p');note.textContent=item.note;row.append(meta,note);
      if(item.kind==='review'){const inspect=document.createElement('button');inspect.className='feedback-open';inspect.textContent=item.stage==='research'?'修改制作需求':'处理这条意见';inspect.onclick=()=>{panel.close();window.pptWorkbenchReview.handleFeedback(item);};row.append(inspect);}
      else {
        const evidence=document.createElement('input');evidence.placeholder='查看新版本后的核对依据（必填）';evidence.setAttribute('aria-label','核对依据');evidence.required=true;evidence.maxLength=1000;
        evidence.oninput=()=>evidence.setCustomValidity('');
        const resolve=document.createElement('button');resolve.textContent='确认已解决';
        resolve.onclick=()=>{
          if(!evidence.value.trim()){
            const message='请填写查看新版本后的核对依据，再确认已解决。此次操作尚未提交。';
            evidence.setCustomValidity(message);evidence.reportValidity();evidence.focus();statusText.textContent=message;return;
          }
          evidence.setCustomValidity('');
          void send({type:'resolve',input:{id:item.id,review_hash:feedbackHash,decision:'resolve',evidence:evidence.value}});
        };
        row.append(evidence,resolve);
      }
      list.append(row);
    }
  }
  async function refreshFeedback(){const response=await fetch('/snapshot',{headers:{Authorization:'Bearer '+token}});if(!response.ok)throw Error('意见列表更新失败，请刷新任务。');const data=await response.json();feedbackHash=data.snapshot_hash;renderFeedback(data.feedback);}
  window.pptWorkbenchLive.refreshFeedback=refreshFeedback;
  renderFeedback(runtime.feedback);
  feedback.onclick=async()=>{panel.showModal();try{await refreshFeedback();}catch(e){statusText.textContent=e.message;}};controls.append(feedback);banner.append(controls);
  setInterval(async () => {
    if (busy || document.hidden || window.pptWorkbenchMaterial?.disconnected) return;
    try {
      const result = await fetch('/snapshot', { headers: { Authorization: 'Bearer ' + token } });
      if (!result.ok) { statusText.textContent = '任务已变化或连接已过期，请重新打开。'; return; }
      if ((await result.json()).snapshot_hash !== runtime.snapshot_hash) statusText.textContent = '任务有新结果，请刷新查看；未提交的修改不会自动覆盖。';
    } catch { statusText.textContent = '连接已断开，请由助手重新打开任务画布。'; }
  }, 15000);
})();
