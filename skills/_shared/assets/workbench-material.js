(() => {
  'use strict';
  const data = JSON.parse(document.getElementById('workbench-data').textContent);
  if (!data.material) return;
  const source = '<!doctype html>\n' + document.documentElement.outerHTML;
  const embedded = document.getElementById('workbench-session-state');
  const key = 'ppt-material:' + data.material.id;
  const validSubmission = s => s && /^[a-f0-9-]{36}$/.test(s.id) && s.operation?.run_id === data.runtime.run_id && s.operation.actor === 'user' && s.operation.schema_version === 1 && typeof s.operation.type === 'string' && s.operation.input && typeof s.operation.input === 'object' && Number.isFinite(Date.parse(s.operation.submitted_at));
  const valid = s => s?.schema_version === 1 && s.material_id === data.material.id && s.run_id === data.runtime.run_id && s.drafts && typeof s.drafts === 'object' && !Array.isArray(s.drafts) && Number.isFinite(Date.parse(s.updated_at)) &&
    (s.submission === null || validSubmission(s.submission)) && (s.submissions === undefined || Array.isArray(s.submissions) && s.submissions.every(validSubmission)) &&
    (s.submission_history === undefined || Array.isArray(s.submission_history) && s.submission_history.every(h => validSubmission(h) && typeof h.status === 'string' && Number.isFinite(Date.parse(h.recorded_at))));
  const copy = v => JSON.parse(JSON.stringify(v));
  const stable = v => Array.isArray(v) ? v.map(stable) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, stable(v[k])])) : v;
  const same = (a, b) => JSON.stringify(stable(a)) === JSON.stringify(stable(b));
  const entries = s => [s.submission, ...(s.submissions ?? [])].filter(Boolean);
  const unique = items => items.filter((item, i) => !items.slice(0, i).some(other => item.id === other.id && same(item.operation, other.operation)));
  const setEntries = (s, items) => { s.submission = items[0] ?? null; s.submissions = items.slice(1); };
  function merge(a, b) {
    const latest = Date.parse(a.updated_at) >= Date.parse(b.updated_at) ? a : b;
    const other = latest === a ? b : a;
    const merged = { ...copy(latest), drafts: { ...copy(other.drafts), ...copy(latest.drafts) },
      submission_history: [...(a.submission_history ?? []), ...(b.submission_history ?? [])].filter((item, i, all) => !all.slice(0, i).some(o => o.id === item.id && o.status === item.status && same(o.operation, item.operation))) };
    setEntries(merged, unique([...entries(a), ...entries(b)])); return merged;
  }
  let state = JSON.parse(embedded.textContent), storageOK = true;
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null');
    if (valid(saved)) state = merge(state, saved);
  } catch { storageOK = false; }
  const safeJSON = v => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  const stages = { research: '研究与需求', materials: '资料与素材', style: '风格选择', 'style-requests': '风格候选生成请求', narrative: '叙事结构', pages: '逐页内容', requests: '正式页面生成请求', layout: '低画质布局', final: '最终画面', editable: '可编辑 PPT', delivery: '最终交付', 'image-feedback': '页面图像标记', feedback: '反馈处理' };
  const markStages = operation => operation.type === 'feedback-marks' && Array.isArray(operation.input?.marks) ? [...new Set(operation.input.marks.map(m => m.stage).filter(s => ['layout', 'final'].includes(s)))] : [];
  const stageOf = operation => {
    const input = operation.input ?? {};
    if (input.stage === 'requests' && data.material.reviews['style-requests']?.request_hashes?.includes(input.choice)) return 'style-requests';
    if (operation.type === 'feedback-marks') { const scopes = markStages(operation); return scopes.length === 1 ? scopes[0] : 'image-feedback'; }
    if (operation.type === 'resolve') { const feedback = data.runtime.feedback?.find(item => item.id === input.id); return feedback?.stage ?? (feedback?.kind === 'style' ? 'style' : 'feedback'); }
    return input.stage ?? ({ brief: 'research', 'edit-review': 'research', structure: 'narrative', 'edit-page-design': 'narrative' }[operation.type]) ?? (input.kind === 'style' ? 'style' : 'unassigned');
  };
  const scopesOf = operation => [stageOf(operation), ...markStages(operation)];
  const stageLabel = stage => stages[stage] ?? (stage.startsWith('editable:') ? '可编辑页面 · ' + stage.slice(9) : '待核对所属环节');
  const actionLabel = operation => operation.type === 'approve-review' ? (stageOf(operation).endsWith('requests') ? '授权生成请求' : '确认评审') : operation.input?.decision === 'request-changes' ? '退回修改' : operation.input?.decision === 'comment' ? '提出意见' : ({ brief: '更新制作需求', feedback: '提交选择或图像意见', resolve: '确认反馈处理', 'edit-review': '修改需求', structure: '修改叙事', 'edit-page-design': '修改页面方案', 'feedback-marks': '图片标记', 'resolve-opinion': '处理意见' }[operation.type] ?? '提交操作');
  const appliedReceipts = [];
  function reconcile() {
    state.submission_history ??= [];
    let pending = entries(state);
    // Unknown dispatches remain visible even if a stale browser copy attempted a withdrawal.
    for (const [id, receipt] of Object.entries(data.material.receipts ?? {})) if (receipt.operation && ['applying', 'outcome-unknown'].includes(receipt.status)) pending.push({ id, operation: copy(receipt.operation) });
    pending = unique(pending).filter(item => {
      const receipt = data.material.receipts?.[item.id];
      if (receipt?.operation && same(receipt.operation, item.operation) && ['applied', 'already-satisfied'].includes(receipt.status)) {
        if (!state.submission_history.some(h => h.id === item.id && same(h.operation, item.operation) && h.status === receipt.status)) state.submission_history.push({ ...copy(item), status: receipt.status, recorded_at: receipt.applied_at ?? state.updated_at });
        if (receipt.confirmation && !appliedReceipts.includes(receipt)) appliedReceipts.push(receipt);
        return false;
      }
      if (receipt && (!receipt.operation || !same(receipt.operation, item.operation) || ['applying', 'outcome-unknown'].includes(receipt.status))) return true;
      return !state.submission_history.some(h => h.status === 'withdrawn' && h.id === item.id && same(h.operation, item.operation));
    });
    setEntries(state, pending);
  }
  reconcile();
  function submissionInfo(item) {
    const stage = stageOf(item.operation), receipt = data.material.receipts?.[item.id];
    const conflict = [...entries(state), ...(state.submission_history ?? [])].some(other => other.id === item.id && !same(item.operation, other.operation)) || receipt?.conflicts?.some(other => !same(item.operation, other.operation));
    let status = 'pending';
    if (conflict || (receipt && (!receipt.operation || !same(receipt.operation, item.operation)))) status = 'conflict';
    else if (receipt) status = receipt.status === 'applying' ? 'outcome-unknown' : receipt.status;
    else if (item.operation.input?.content_hash && data.material.reviews[stage] && item.operation.input.content_hash !== data.material.reviews[stage].content_hash) status = 'stale';
    const statusText = { pending: '仅保存在浏览器 / 材料中，尚未送达助手', applied: '已应用', 'already-satisfied': '已核验由此前授权完成', stale: '内容已更新，旧提交待核对', conflict: '提交内容或回执冲突，待核对', 'outcome-unknown': '执行结果未知，禁止重试或撤回', withdrawn: '已撤回这份材料中的提交' }[status] ?? '待助手核验';
    return { ...copy(item), stage, status, stage_label: stageLabel(stage), action_label: actionLabel(item.operation), status_text: statusText };
  }
  function pendingSubmission(stage) { const item = entries(state).find(s => stage === undefined || scopesOf(s.operation).includes(stage) || stageOf(s.operation) === 'unassigned'); return item ? submissionInfo(item) : null; }
  const status = document.createElement('p'); status.id = 'material-status'; status.setAttribute('role', 'status');
  status.className = 'material-status'; document.body.append(status);
  const panel = document.createElement('dialog'); panel.id = 'material-records'; panel.className = 'material-records';
  const title = document.createElement('h2'); title.textContent = '标记与提交记录';
  const description = document.createElement('p'); description.textContent = '勾选是草稿；点击提交只记录本次明确决定。离线材料不会自动送达助手，也不会更新原 HTML。请保存材料，将保存的 HTML 交给助手读取；无需复制 JSON 或重复批准。';
  const output = document.createElement('textarea'); output.id = 'material-state'; output.readOnly = true; output.setAttribute('aria-label', '供助手读取的标记与提交记录');
  const close = document.createElement('button'); close.textContent = '关闭'; close.onclick = () => panel.close();
  const records = document.createElement('div'); records.id = 'material-submissions';
  const pathHint = document.createElement('p'); pathHint.textContent = '请固定使用同一个材料入口。不同文件路径或浏览器的草稿可能各自保存；交回保存的 HTML 后，助手按提交身份合并并核验回执。';
  if (data.material.canonical_path) pathHint.textContent += ' 主材料：' + data.material.canonical_path;
  const detail=document.createElement('details'),summary=document.createElement('summary');summary.textContent='查看完整记录';detail.append(summary,output);
  const saveRecords = document.createElement('button'); saveRecords.textContent = '保存材料并交给助手'; saveRecords.onclick = () => save.click();
  panel.append(title, description, records, pathHint, detail, saveRecords, close); document.body.append(panel);
  const recordButton = document.createElement('button'); recordButton.id = 'material-records-open'; recordButton.textContent = '标记记录'; recordButton.onclick = () => { publish(); panel.showModal(); };
  const save = document.createElement('button'); save.id = 'material-save'; save.textContent = '保存材料';
  document.querySelector('.header-actions').prepend(recordButton, save);
  function message(text) { status.textContent = text; }
  function publish() {
    embedded.textContent = safeJSON(state); output.value = JSON.stringify(state, null, 2);
    records.replaceChildren();
    for (const item of entries(state).map(submissionInfo)) {
      const row = document.createElement('article'); row.dataset.submissionId = item.id; row.dataset.status = item.status;
      const heading = document.createElement('strong'); heading.textContent = item.stage_label + ' · ' + item.action_label;
      const info = document.createElement('p'); info.textContent = item.status_text + '。提交时间：' + item.operation.submitted_at + '；编号：' + item.id;
      const withdraw = document.createElement('button'); withdraw.textContent = '撤回待处理提交';
      withdraw.disabled = ['outcome-unknown', 'conflict'].includes(item.status) || ['applying', 'outcome-unknown'].includes(data.material.receipts?.[item.id]?.status);
      if (withdraw.disabled) withdraw.title = '请先由助手核对原操作与回执，不能通过撤回清除未确定的结果。';
      withdraw.onclick = () => {
        state.submission_history.push({ id: item.id, operation: copy(item.operation), status: 'withdrawn', recorded_at: new Date().toISOString() });
        setEntries(state, entries(state).filter(s => s.id !== item.id || !same(s.operation, item.operation)));
        persist(); window.dispatchEvent(new Event('ppt-material-submission-change'));
        message('已记录撤回。已写入任务的决定不会撤销；执行结果未知的记录仍须先由助手核验。');
      };
      row.append(heading, info, withdraw); records.append(row);
    }
    if (!entries(state).length) { const empty = document.createElement('p'); empty.textContent = '没有待处理提交。'; records.append(empty); }
    for (const item of state.submission_history ?? []) {
      const row = document.createElement('p'); row.dataset.status = item.status;
      row.textContent = stageLabel(stageOf(item.operation)) + ' · ' + actionLabel(item.operation) + ' · ' + ({ applied: '已应用', 'already-satisfied': '此前授权已核验', withdrawn: '已撤回' }[item.status] ?? item.status) + ' · ' + item.id; records.append(row);
    }
  }
  function persist() {
    state.updated_at = new Date(Math.max(Date.now(), Date.parse(state.updated_at) + 1)).toISOString();
    try {
      const saved = JSON.parse(localStorage.getItem(key) || 'null');
      if (valid(saved)) { state.updated_at = new Date(Math.max(Date.parse(state.updated_at), Date.parse(saved.updated_at) + 1)).toISOString(); state = merge(saved, state); reconcile(); }
      localStorage.setItem(key, JSON.stringify(state)); storageOK = true;
    } catch { storageOK = false; }
    publish();
    message(storageOK ? state.submission ? '提交仅暂存于此浏览器，尚未送达助手。请“保存材料”并交回 HTML，等待助手核验应用。' : '标记已保存在此浏览器；保存材料可将标记一并带走。' : '浏览器未能保存标记。请点击“保存材料”保留当前内容和标记，关闭前勿丢弃。');
  }
  save.onclick = async () => {
    publish();
    let model = copy(data), base = source;
    if(data.live && !window.pptWorkbenchMaterial.disconnected){
      save.disabled=true;
      try{
        const response=await fetch('/view',{headers:{Authorization:'Bearer '+(window.__pptWorkbenchToken||location.hash.slice(1))}});
        if(!response.ok)throw Error('material-refresh-failed');
        const fresh=await response.text(),doc=new DOMParser().parseFromString(fresh,'text/html');
        const candidate=JSON.parse(doc.getElementById('workbench-data').textContent);
        if(candidate.material.id!==data.material.id)throw Error('material-identity-changed');
        model=candidate;base=fresh;
      }catch{message('暂时无法取得最新材料。请先打开需要保留的环节核对内容，再保存；现有标记仍保留。');save.disabled=false;return;}
      save.disabled=false;
    }
    delete model.live;
    let html = base.replace(/<script id="workbench-data" type="application\/json">[\s\S]*?<\/script>/, () => '<script id="workbench-data" type="application/json">' + safeJSON(model) + '<' + '/script>');
    html = html.replace(/<script id="workbench-session-state" type="application\/json">[\s\S]*?<\/script>/, () => '<script id="workbench-session-state" type="application/json">' + safeJSON(state) + '<' + '/script>');
    html = html.replace("connect-src 'self'", "connect-src 'none'");
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' })), link = document.createElement('a');
    link.href = url; link.download = data.runtime.run_id + '-材料.html'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    message('已生成包含标记与提交的 HTML。请将保存的材料交给助手读取；原文件未更新，也不代表助手已收到或批准已应用。');
  };
  function getDraft(scope, contentHash) { return copy(state.drafts[scope + '/' + contentHash] ?? null); }
  function setDraft(scope, contentHash, draft) { state.drafts[scope + '/' + contentHash] = copy(draft); persist(); }
  function previousDraft(scope, contentHash) {
    return Object.entries(state.drafts).filter(([k]) => k.startsWith(scope + '/') && k !== scope + '/' + contentHash).map(([, v]) => v).at(-1) ?? null;
  }
  function queue(action) {
    if (scopesOf(action).some(scope => pendingSubmission(scope))) throw Error('本环节已有待处理提交，请查看提交记录并核对状态。其它环节仍可查看和提交。');
    const operation = { schema_version: 1, run_id: data.runtime.run_id, base_snapshot_hash: data.runtime.snapshot_hash,
      ...copy(action), submitted_at: new Date().toISOString(), actor: 'user' };
    setEntries(state, [...entries(state), { id: crypto.randomUUID(), operation }]); persist();
    return { status: 'awaiting-assistant', queued: true };
  }
  window.pptWorkbenchMaterial = { getDraft, setDraft, previousDraft, message, queue,
    pendingSubmission,
    pendingSubmissions: () => entries(state).map(submissionInfo),
    save: () => save.click(),
    openRecords: () => { publish(); if(!panel.open)panel.showModal(); },
    model() {
      const model=copy(data);
      for(const item of [...model.styles,...model.chapters.flatMap(c=>c.pages),...Object.values(model.previews).flat()])if(item.image)item.image=model.material.media[item.image];
      return model;
    },
    async rememberReview(view) {
      const media={};
      for(const image of view.images)if(!data.material.media[image.file]){
        const response=await fetch('/artifact/'+image.file.split('/').map(encodeURIComponent).join('/'),{headers:{Authorization:'Bearer '+(window.__pptWorkbenchToken||location.hash.slice(1))}});
        if(!response.ok)throw Error('material-image-unavailable');
        const blob=await response.blob();
        if(blob.size>256*1024){const bitmap=await createImageBitmap(blob),scale=Math.min(1,1600/bitmap.width,1000/bitmap.height),canvas=document.createElement('canvas');canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);const ctx=canvas.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();media[image.file]=canvas.toDataURL('image/jpeg',.85);}
        else media[image.file]=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob);});
      }
      Object.assign(data.material.media,media);data.material.reviews[view.stage]=copy(view);
    },
    readReview: stage => { const view = data.material.reviews[stage]; if (!view) throw Error('这份材料尚未包含该环节，请由助手更新材料。'); return copy(view); },
    image: file => data.material.media[file],
    async send(action) { try { return queue(action); } catch (e) { message(e.message); return false; } },
    async marks(marks) { const result = await this.send({ type: 'feedback-marks', input: { review_hash: data.runtime.snapshot_hash, marks: copy(marks) } }); if (result) document.getElementById('mark-dialog').close(); return result; },
    refreshFeedback: async () => {},
  };
  for(const applied of appliedReceipts){
    const impact=document.createElement('section'),heading=document.createElement('h3'),explain=document.createElement('p'),details=document.createElement('pre'),confirm=document.createElement('button');
    heading.textContent='这次修改需要重新核对后续内容';explain.textContent=applied.confirmation.message;details.textContent=JSON.stringify(applied.confirmation.impact,null,2);confirm.textContent='确认重开并保存修改';
    confirm.onclick=()=>{try{queue({type:applied.operation.type,input:applied.operation.input,confirmation:{decision:'apply-revision',review_hash:applied.confirmation.review_hash}});confirm.disabled=true;}catch(e){message(e.message);}};
    impact.append(heading,explain,details,confirm);panel.prepend(impact);panel.showModal();
  }
  if (!data.live) window.pptWorkbenchLive = window.pptWorkbenchMaterial;
  window.addEventListener('storage', event => {
    if (event.key !== key) return;
    // Different saved HTML versions can have different trustworthy Run receipts.
    // Merge locally, but never echo a derived receipt view back into storage:
    // old unknown / fresh applied views otherwise resurrect and clear forever.
    // Explicit user edits persist the union after reading the latest storage.
    try { const other = JSON.parse(event.newValue); if (valid(other)) { state = merge(state, other); reconcile(); publish(); window.dispatchEvent(new Event('ppt-material-submission-change')); message('另一窗口的标记与提交已合并。回执以当前材料为准；已处理但仍显示待核对时，请刷新主材料。'); } } catch { /* A malformed browser cache must not replace this material. */ }
  });
  publish();
  message(storageOK ? state.submission ? '已恢复待处理提交，尚需交回助手核验。请查看所属环节，并保存材料 HTML。' : '材料已就绪，勾选和批注会保存在此浏览器。' : '浏览器存储不可用，请用“保存材料”保留标记。');
})();
