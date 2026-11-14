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
    (s.submission_history === undefined || Array.isArray(s.submission_history) && s.submission_history.every(h => validSubmission(h) && typeof h.status === 'string' && Number.isFinite(Date.parse(h.recorded_at)))) &&
    (s.draft_conflicts === undefined || Array.isArray(s.draft_conflicts) && s.draft_conflicts.every(c => typeof c.key === 'string' && c.local && c.remote && Number.isFinite(Date.parse(c.recorded_at))));
  const copy = v => JSON.parse(JSON.stringify(v));
  const mediaImage = file => data.material.media[data.material.media_aliases?.[file] ?? file];
  const stable = v => Array.isArray(v) ? v.map(stable) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, stable(v[k])])) : v;
  const same = (a, b) => JSON.stringify(stable(a)) === JSON.stringify(stable(b));
  const baselineKey = key + ':synced-drafts';
  let baselineDrafts = {};
  try { baselineDrafts = JSON.parse(sessionStorage.getItem(baselineKey) || localStorage.getItem(baselineKey) || '{}'); } catch { /* Conservative conflict handling without a baseline. */ }
  function rememberBaseline(drafts) {
    baselineDrafts = copy(drafts ?? {});
    try { const serialized = JSON.stringify(baselineDrafts); sessionStorage.setItem(baselineKey, serialized); localStorage.setItem(baselineKey, serialized); } catch { /* Baseline remains in this tab. */ }
  }
  const entries = s => [s.submission, ...(s.submissions ?? [])].filter(Boolean);
  const unique = items => items.filter((item, i) => !items.slice(0, i).some(other => item.id === other.id && same(item.operation, other.operation)));
  const setEntries = (s, items) => { s.submission = items[0] ?? null; s.submissions = items.slice(1); };
  function merge(a, b, guardDrafts = false) {
    const latest = Date.parse(a.updated_at) >= Date.parse(b.updated_at) ? a : b;
    const other = latest === a ? b : a;
    const merged = { ...copy(latest), drafts: { ...copy(other.drafts), ...copy(latest.drafts) },
      submission_history: [...(a.submission_history ?? []), ...(b.submission_history ?? [])].filter((item, i, all) => !all.slice(0, i).some(o => o.id === item.id && o.status === item.status && same(o.operation, item.operation))) };
    if (guardDrafts) {
      // a is the authoritative task snapshot. A newer whole-state timestamp
      // cannot prove that every draft in b is newer. Keep both differing values.
      merged.drafts = { ...copy(b.drafts), ...copy(a.drafts) };
      const conflicts = [...(a.draft_conflicts ?? []), ...(b.draft_conflicts ?? [])];
      for (const [key, local] of Object.entries(b.drafts)) if (Object.hasOwn(a.drafts, key) && !same(a.drafts[key], local)) {
        if (Object.hasOwn(baselineDrafts, key) && same(local, baselineDrafts[key])) continue;
        if (Object.hasOwn(baselineDrafts, key) && same(a.drafts[key], baselineDrafts[key])) { merged.drafts[key] = copy(local); continue; }
        conflicts.push({ key, local: copy(local), remote: copy(a.drafts[key]), recorded_at: new Date().toISOString() });
      }
      merged.draft_conflicts = conflicts.filter((c, i) => !conflicts.slice(0, i).some(o => o.key === c.key && same(o.local,c.local) && same(o.remote,c.remote)));
    }
    setEntries(merged, unique([...entries(a), ...entries(b)])); return merged;
  }
  let state = JSON.parse(embedded.textContent), storageOK = true;
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null');
    if (valid(saved)) state = merge(state, saved, !!data.live);
  } catch { storageOK = false; }
  const safeJSON = v => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  const stages = { research: '研究与需求', materials: '资料与素材', style: '风格选择', 'style-requests': '风格候选生成请求', narrative: '叙事结构', 'narrative-revision': '页面设计受控修订', pages: '逐页内容', requests: '正式页面生成请求', layout: '低画质布局', final: '最终画面', editable: '可编辑 PPT', delivery: '最终交付', 'image-feedback': '页面图像标记', feedback: '反馈处理' };
  const markStages = operation => operation.type === 'feedback-marks' && Array.isArray(operation.input?.marks) ? [...new Set(operation.input.marks.map(m => m.stage).filter(s => ['layout', 'final'].includes(s)))] : [];
  const stageOf = operation => {
    const input = operation.input ?? {};
    if (input.stage === 'requests' && (data.material.request_scopes?.[input.choice] === 'style-requests' || data.material.reviews['style-requests']?.request_hashes?.includes(input.choice))) return 'style-requests';
    if (operation.type === 'feedback-marks') { const scopes = markStages(operation); return scopes.length === 1 ? scopes[0] : 'image-feedback'; }
    if (operation.type === 'resolve') { const feedback = data.runtime.feedback?.find(item => item.id === input.id); return feedback?.stage ?? (feedback?.kind === 'style' ? 'style' : 'feedback'); }
    return input.stage ?? ({ brief: 'research', 'edit-review': 'research', structure: 'narrative', 'edit-page-design': 'narrative', 'edit-source-display': 'narrative' }[operation.type]) ?? (input.kind === 'style' ? 'style' : 'unassigned');
  };
  const scopesOf = operation => [stageOf(operation), ...markStages(operation)];
  const stageLabel = stage => stages[stage] ?? (stage.startsWith('editable:') ? '可编辑页面 · ' + stage.slice(9) : '待核对所属环节');
  const actionLabel = operation => operation.type === 'approve-review' ? (stageOf(operation).endsWith('requests') ? '授权生成请求' : stageOf(operation)==='narrative-revision' ? '确认所示修订并重开审批' : '确认评审') : operation.input?.decision === 'request-changes' ? '退回修改' : operation.input?.decision === 'comment' ? '提出意见' : ({ brief: '更新制作需求', feedback: '提交选择或图像意见', resolve: '确认反馈处理', 'edit-review': '修改需求', structure: '修改叙事', 'edit-page-design': '修改页面方案', 'edit-source-display': '修改整套来源显示', 'feedback-marks': '图片标记', 'resolve-opinion': '处理意见' }[operation.type] ?? '提交操作');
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
      if (state.submission_history.some(h => h.status === 'outcome-unknown' && h.id === item.id && same(h.operation, item.operation))) return true;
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
    else if ((state.submission_history??[]).some(h=>h.id===item.id&&h.status==='outcome-unknown'&&same(h.operation,item.operation))) status='outcome-unknown';
    else if (item.operation.input?.content_hash && data.material.reviews[stage] && item.operation.input.content_hash !== data.material.reviews[stage].content_hash) status = 'stale';
    const statusText = { pending: data.live && !window.pptWorkbenchMaterial?.disconnected ? '明确提交已记录，等待任务回执；尚未确认应用' : '仅保存在浏览器 / 材料中，尚未送达助手', applied: '已应用', 'already-satisfied': '已核验由此前授权完成', stale: '内容已更新，旧提交待核对', conflict: '提交内容或回执冲突，待核对', 'outcome-unknown': '执行结果未知，禁止重试或撤回', withdrawn: '已撤回这份材料中的提交' }[status] ?? '待助手核验';
    const rejectedBeforeDispatch = !conflict && receipt?.dispatched === false && same(receipt.operation, item.operation) && ['stale','conflict'].includes(receipt.status);
    return { ...copy(item), stage, status, rejected_before_dispatch: rejectedBeforeDispatch, stage_label: stageLabel(stage), action_label: actionLabel(item.operation), status_text: rejectedBeforeDispatch ? '已在执行前拒绝，未应用；可撤回这条记录后核对当前内容' : statusText };
  }
  function pendingSubmission(stage) { const item = entries(state).find(s => stage === undefined || scopesOf(s.operation).includes(stage) || stageOf(s.operation) === 'unassigned'); return item ? submissionInfo(item) : null; }
  const status = document.createElement('p'); status.id = 'material-status'; status.setAttribute('role', 'status');
  status.className = 'material-status'; document.body.append(status);
  const panel = document.createElement('dialog'); panel.id = 'material-records'; panel.className = 'material-records';
  const title = document.createElement('h2'); title.textContent = '标记与提交记录';
  const description = document.createElement('p'); description.textContent = data.live ? '勾选与批注自动保存到任务；只有点击明确提交才进入核验。以任务回执为准，备份材料是可选操作。' : '当前是离线材料，标记仅在此浏览器。日常继续请让助手打开本机工作台；此页的记录可由受支持浏览器工具收集，或用一次可选备份迁移。无需重复批准。';
  const output = document.createElement('textarea'); output.id = 'material-state'; output.readOnly = true; output.setAttribute('aria-label', '供助手读取的标记与提交记录');
  const close = document.createElement('button'); close.textContent = '关闭'; close.onclick = () => panel.close();
  const records = document.createElement('div'); records.id = 'material-submissions';
  const pathHint = document.createElement('p'); pathHint.textContent = '日常固定使用同一个本机工作台入口，助手读取任务中的记录和回执。离线副本仅用于备份迁移；不同草稿版本须先核对。';
  if (data.material.canonical_path) pathHint.textContent += ' 主材料：' + data.material.canonical_path;
  const detail=document.createElement('details'),summary=document.createElement('summary');summary.textContent='查看完整记录';detail.append(summary,output);
  const saveRecords = document.createElement('button'); saveRecords.textContent = '备份材料 HTML（可选）'; saveRecords.onclick = () => save.click();
  panel.append(title, description, records, pathHint, detail, saveRecords, close); document.body.append(panel);
  if (data.material.font_report) { const fontNotice = document.createElement('p'); fontNotice.id = 'material-font-notice'; fontNotice.textContent = data.material.font_report.notice; panel.insertBefore(fontNotice, detail); }
  const recordButton = document.createElement('button'); recordButton.id = 'material-records-open'; recordButton.textContent = '标记记录'; recordButton.onclick = () => { publish(); panel.showModal(); };
  const save = document.createElement('button'); save.id = 'material-save'; save.textContent = '备份材料'; save.title = '可选：导出完整 HTML，用于备份或跨浏览器迁移；日常无需下载';
  document.querySelector('.header-actions').prepend(recordButton, save);
  function message(text) { status.textContent = text; }
  let remoteHash = data.material.state_hash, syncTimer, syncPromise = null, submitting = false;
  const sessionToken = () => window.__pptWorkbenchToken || location.hash.slice(1);
  const connected = () => data.live && !window.pptWorkbenchMaterial?.disconnected;
  const retry = document.createElement('button'); retry.id = 'material-reconnect'; retry.textContent = '检查连接与回执'; retry.hidden = !data.live;
  retry.onclick = async () => {
    try {
      const response = await fetch('/material-state', { headers: { Authorization: 'Bearer ' + sessionToken() } });
      if (!response.ok) throw Error('连接不可用');
      const result = await response.json();
      data.material.receipts = result.receipts;
      if (result.state) state = merge(result.state, state, true);
      rememberBaseline(result.state?.drafts);
      remoteHash = result.state_hash; window.pptWorkbenchMaterial.disconnected = false;
      reconcile(); publish();
      // Checking a connection is read-only. Never resend an old submission or
      // silently replace a concurrent draft, even if connectivity has returned.
      message('连接可用，回执已核对。差异草稿保留在标记记录中，请选择需要的版本后继续。未自动重发提交。');
    } catch { message('工作台连接仍不可用。请让助手恢复本机入口，当前页面保持打开；材料备份仅用于备用迁移。'); }
  };
  panel.append(retry);
  async function flush() {
    clearTimeout(syncTimer);
    if (syncPromise) await syncPromise.catch(() => false);
    if (!connected()) return false;
    const sent = copy(state);
    syncPromise = (async () => {
      const response = await fetch('/material-state', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + sessionToken() }, body: JSON.stringify({ state: sent, base_state_hash: remoteHash }) });
      const result = await response.json();
      if (!response.ok) throw Error(result.error);
      remoteHash = result.state_hash;
      rememberBaseline(result.state.drafts);
      message('草稿已保存到当前任务。明确提交和阶段批准以任务回执为准；无需下载材料。');
      return true;
    })();
    try { return await syncPromise; }
    catch (error) {
      if (window.pptWorkbenchMaterial) window.pptWorkbenchMaterial.disconnected = true;
      message(error.message === 'material-draft-conflict' ? '另一窗口或助手已更新任务记录，未覆盖对方内容。当前草稿保留在此浏览器，请刷新后核对两个版本；未自动提交。' : '草稿尚未写入任务，当前标记保留在此浏览器。请保持页面打开并让助手恢复工作台连接；无需反复下载材料。');
      return false;
    } finally { syncPromise = null; }
  }
  function publish() {
    embedded.textContent = safeJSON(state); output.value = JSON.stringify(state, null, 2);
    records.replaceChildren();
    for (const conflict of state.draft_conflicts ?? []) {
      const row = document.createElement('article'); row.dataset.draftConflict = conflict.key;
      const heading = document.createElement('strong'); heading.textContent = '草稿版本待核对 · ' + conflict.key.split('/')[0];
      const detail = document.createElement('details'), summary = document.createElement('summary'); summary.textContent = '查看任务版本与本窗口版本';
      const versions = document.createElement('pre'); versions.textContent = '任务版本\n' + JSON.stringify(conflict.remote,null,2) + '\n本窗口版本\n' + JSON.stringify(conflict.local,null,2); detail.append(summary,versions); row.append(heading,detail);
      for (const [choice, label] of [['remote','采用任务版本'],['local','保留本窗口版本']]) {
        const button = document.createElement('button'); button.textContent = label; button.dataset.draftChoice = choice; button.dataset.draftKey = conflict.key;
        button.onclick = () => { state.drafts[conflict.key] = copy(conflict[choice]); state.draft_conflicts = state.draft_conflicts.filter(c => c !== conflict); persist(true); message('草稿版本选择已记录；请重新打开对应内容核对，不会自动提交或批准。'); };
        row.append(button);
      }
      records.append(row);
    }
    for (const item of entries(state).map(submissionInfo)) {
      const row = document.createElement('article'); row.dataset.submissionId = item.id; row.dataset.status = item.status;
      const heading = document.createElement('strong'); heading.textContent = item.stage_label + ' · ' + item.action_label;
      const info = document.createElement('p'); info.textContent = item.status_text + '。提交时间：' + item.operation.submitted_at + '；编号：' + item.id;
      const withdraw = document.createElement('button'); withdraw.textContent = '撤回待处理提交';
      withdraw.disabled = item.status === 'outcome-unknown' || item.status === 'conflict' && !item.rejected_before_dispatch || ['applying', 'outcome-unknown'].includes(data.material.receipts?.[item.id]?.status);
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
  function persist(resolvingConflict = false) {
    state.updated_at = new Date(Math.max(Date.now(), Date.parse(state.updated_at) + 1)).toISOString();
    try {
      const saved = JSON.parse(localStorage.getItem(key) || 'null');
      if (valid(saved)) { state.updated_at = new Date(Math.max(Date.parse(state.updated_at), Date.parse(saved.updated_at) + 1)).toISOString(); state = resolvingConflict ? { ...merge(saved, state), drafts: state.drafts, draft_conflicts: state.draft_conflicts } : merge(saved, state); reconcile(); }
      localStorage.setItem(key, JSON.stringify(state)); storageOK = true;
    } catch { storageOK = false; }
    publish();
    message(storageOK ? state.submission ? (connected() ? '明确提交已暂存，等待核验回执；尚未确认应用。' : '明确提交仅暂存于浏览器，尚未送达任务；请恢复工作台连接后核对。') : '标记已保存在此浏览器。' : '浏览器未能保存标记。请保持页面打开，等待任务保存或用备份材料保留内容。');
    if (connected() && !submitting) { clearTimeout(syncTimer); syncTimer = setTimeout(() => void flush(), 350); }
  }
  save.onclick = async () => {
    publish();
    let model = copy(data), base = source;
    if(data.live && !window.pptWorkbenchMaterial.disconnected){
      save.disabled=true;
      try{
        const response=await fetch('/export',{headers:{Authorization:'Bearer '+(window.__pptWorkbenchToken||location.hash.slice(1))}});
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
    message(data.live && window.pptWorkbenchMaterial.disconnected ? '已备份本窗口已加载的材料、标记与提交；未加载环节需恢复连接后导出完整备份。' : '已生成可选备份，包含当前材料、标记与提交。备份不会申请或重复执行批准；日常继续使用本机工作台即可。');
  };
  function getDraft(scope, contentHash) { return copy(state.drafts[scope + '/' + contentHash] ?? null); }
  function setDraft(scope, contentHash, draft) { state.drafts[scope + '/' + contentHash] = copy(draft); persist(); }
  function previousDraft(scope, contentHash) {
    return Object.entries(state.drafts).filter(([k]) => k.startsWith(scope + '/') && k !== scope + '/' + contentHash).map(([, v]) => v).at(-1) ?? null;
  }
  function queue(action) {
    if (state.draft_conflicts?.length) throw Error('草稿有多个版本，请先在标记记录中选择并重新核对；尚未提交。');
    if (scopesOf(action).some(scope => pendingSubmission(scope))) throw Error('本环节已有待处理提交，请查看提交记录并核对状态。其它环节仍可查看和提交。');
    const operation = { schema_version: 1, run_id: data.runtime.run_id, base_snapshot_hash: data.runtime.snapshot_hash,
      ...copy(action), submitted_at: new Date().toISOString(), actor: 'user' };
    setEntries(state, [...entries(state), { id: crypto.randomUUID(), operation }]); persist();
    return { status: 'awaiting-assistant', queued: true, submission: copy(entries(state).at(-1)) };
  }
  function rememberSubmissionReceipt(submission,receipt){
    if(!receipt?.operation||!same(receipt.operation,submission.operation)||!['applied','already-satisfied','stale','conflict','applying','outcome-unknown'].includes(receipt.status))throw Error('提交回执与原操作不一致，请让助手核对。');
    data.material.receipts??={};data.material.receipts[submission.id]=copy(receipt);reconcile();persist();
    window.dispatchEvent(new Event('ppt-material-submission-change'));
  }
  function markSubmissionUnknown(submission){
    const receipt=data.material.receipts?.[submission.id];
    if(receipt?.operation&&same(receipt.operation,submission.operation))return;
    state.submission_history??=[];
    if(!state.submission_history.some(h=>h.id===submission.id&&h.status==='outcome-unknown'&&same(h.operation,submission.operation)))
      state.submission_history.push({...copy(submission),status:'outcome-unknown',error:'提交后未收到可核验回执',recorded_at:new Date().toISOString()});
    persist();message('提交结果未知，原操作已保留。请让助手核对原提交与回执，勿重复提交或撤回。');
    window.dispatchEvent(new Event('ppt-material-submission-change'));
  }
  async function submit(action) {
    if (!connected()) return queue(action);
    if (submitting) throw Error('提交处理中，请等待原回执。');
    submitting = true;
    let submission;
    try {
      // Persist drafts first. A failed save never turns into a blind operation.
      if (!await flush()) throw Error('草稿尚未送达任务，请先恢复工作台连接；此次操作未发送。');
      submission = queue(action).submission;
      const response = await fetch('/material-operation', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + sessionToken() }, body: JSON.stringify({ material_id: data.material.id, submission }) });
      const result = await response.json();
      if (result.receipt) rememberSubmissionReceipt(submission, result.receipt);
      if (!response.ok) { const error = Error(result.error); error.code = result.error; throw error; }
      if (!result.receipt) throw Error('material-submission-outcome-unknown');
      return result;
    } catch (error) { if (submission) markSubmissionUnknown(submission); throw error; }
    finally {
      // Read only after dispatch, including failures. Never retry the POST.
      try {
        const response = await fetch('/material-state', { headers: { Authorization: 'Bearer ' + sessionToken() } });
        if (response.ok) { const result = await response.json(); remoteHash = result.state_hash; data.material.receipts = result.receipts; if (result.state) state = merge(result.state, state, true); rememberBaseline(result.state?.drafts); reconcile(); publish(); }
      } catch { /* Original submission and unknown status stay in local storage. */ }
      submitting = false;
    }
  }
  window.pptWorkbenchMaterial = { getDraft, setDraft, previousDraft, message, queue,
    submit, flush,
    rememberSubmissionReceipt,markSubmissionUnknown,
    pendingSubmission,
    pendingSubmissions: () => entries(state).map(submissionInfo),
    save: () => save.click(),
    openRecords: () => { publish(); if(!panel.open)panel.showModal(); },
    model() {
      const model=copy(data);
      for(const item of [...model.styles,...model.chapters.flatMap(c=>c.pages),...Object.values(model.previews).flat()])if(item.image)item.image=mediaImage(item.image);
      return model;
    },
    async rememberReview(view) {
      const media={};
      for(const image of view.images)if(!mediaImage(image.file)){
        const response=await fetch('/artifact/'+image.file.split('/').map(encodeURIComponent).join('/'),{headers:{Authorization:'Bearer '+(window.__pptWorkbenchToken||location.hash.slice(1))}});
        if(!response.ok)throw Error('material-image-unavailable');
        const blob=await response.blob();
        if(blob.size>256*1024){const bitmap=await createImageBitmap(blob),scale=Math.min(1,1600/bitmap.width,1000/bitmap.height),canvas=document.createElement('canvas');canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);const ctx=canvas.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();media[image.file]=canvas.toDataURL('image/jpeg',.85);}
        else media[image.file]=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob);});
      }
      Object.assign(data.material.media,media);data.material.reviews[view.stage]=copy(view);
    },
    readReview: stage => { const view = data.material.reviews[stage]; if (!view) throw Error('这份材料尚未包含该环节，请由助手更新材料。'); return copy(view); },
    image: mediaImage,
    async send(action) { try { return queue(action); } catch (e) { message(e.message); return false; } },
    async marks(marks) { const result = await this.send({ type: 'feedback-marks', input: { review_hash: data.runtime.snapshot_hash, marks: copy(marks) } }); if (result) document.getElementById('mark-dialog').close(); return result; },
    refreshFeedback: async () => {},
  };
  for(const applied of appliedReceipts){
    if (Object.values(data.material.receipts ?? {}).some(receipt => ['applied','already-satisfied'].includes(receipt.status) &&
      receipt.operation?.confirmation?.review_hash === applied.confirmation.review_hash &&
      receipt.operation.type === applied.operation.type && same(receipt.operation.input, applied.operation.input))) continue;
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
    try { const other = JSON.parse(event.newValue); if (valid(other)) { state = merge(state, other, !!data.live); reconcile(); publish(); window.dispatchEvent(new Event('ppt-material-submission-change')); message('另一窗口的记录已收到。存在不同草稿时请在标记记录中核对版本；未自动批准。'); } } catch { /* A malformed browser cache must not replace this material. */ }
  });
  publish();
  if (state.draft_conflicts?.length) { try { localStorage.setItem(key, JSON.stringify(state)); } catch { /* Kept in the open page. */ } panel.showModal(); }
  message(storageOK ? state.submission ? '已恢复待处理提交，请查看回执。未自动重发；无需重复批准。' : data.live ? '本机工作台已连接，草稿自动保存到任务；备份材料可选。' : '离线材料已就绪，标记保存在此浏览器。日常继续请让助手打开本机工作台。' : '浏览器存储不可用，请等待任务保存或用备份材料保留标记。');
})();
