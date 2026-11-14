(() => {
  'use strict';
  const data = window.pptWorkbenchMaterial?.model() ?? JSON.parse(document.getElementById('workbench-data').textContent);
  const live = (data.live || data.material) && window.pptWorkbenchLive;
  const material = window.pptWorkbenchMaterial;
  const $ = id => document.getElementById(id);
  const viewport = $('viewport'), world = $('world');
  const svgNS = 'http://www.w3.org/2000/svg';
  let scene = [], edges = [], selected = null, expanded = false, hand = false, space = false;
  let tx = 0, ty = 0, scale = 1, width = 2090, height = 1140, drag = null, pinch = null, didDrag = false;
  const pointers = new Map(), modes = { layout: 'all', final: 'final' };
  const labels = { brief: '制作方案', evidence: '资料与证据', styles: '风格候选', cover: '封面', outline: '演示大纲', chapter: '章节', page: '页面', gallery: '页面产物', delivery: '最终交付', more: '展开页面' };
  const make = (tag, className, text) => {
    const el = document.createElement(tag); if (className) el.className = className;
    if (text !== undefined) el.textContent = text; return el;
  };
  const svg = (tag, attrs) => { const el = document.createElementNS(svgNS, tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v)); return el; };
  const allPages = data.chapters.flatMap(chapter => chapter.pages);
  const pageById = new Map(allPages.map(page => [page.id, page]));
  const intakeOpen = data.intake?.stage === 'brief' && data.intake.fields.length > 0;
  const pending = { section_order: null, page_orders: null, nodes: new Map(), style_id: null, marks: [], marker_drafts: {} };
  let reorder = null, editing = null;
  $('project-title').textContent = data.title;
  $('mode-label').textContent = live ? '任务画布' : data.demo ? '模板演示' : intakeOpen ? '待填写' : '只读快照';
  $('status-copy').textContent = live ? data.live ? '已连接真实任务 · 保存写回当前版本，批准按阶段执行' : '材料与标记可保留 · 确认提交后由助手核验应用' : intakeOpen
    ? (data.demo ? '模板演示 · 制作方案可填写缺项，不写审批锁' : '只提交缺项 · 保存 JSON 不写审批锁')
    : (data.demo ? '模板演示 · 占位图与状态不代表真实产物' : '只读快照 · 批准状态须由原阶段工具重验');

  if(live){
    window.pptWorkbenchUpdateBrief=view=>{
      if(view.stage!=='research'||!view.editor)return;
      data.brief=view.editor.fields.filter(f=>f.value!==''&&f.value!==null).map(f=>({label:f.label,value:Array.isArray(f.value)?f.value.join('、'):String(f.value)}));
      data.runtime.brief_status=view.phase==='brief'&&view.locked?'已确认':view.editor.fields.some(f=>f.required&&(f.value===''||f.value===null))?'待填写':'待确认';
      render(false);
    };
    const help={ '节点':'点击节点，在总画布内查看本环节内容、逐页画面和评审记录。', '制作方案':'缺失的字段可直接填写并保存到当前任务；审批需单独确认。', '状态边界':'查看、审批、意见和退回修改均在当前画布完成。生成请求的授权与实际执行分别记录。' };
    document.querySelectorAll('#help-dialog dt').forEach(dt=>{if(help[dt.textContent])dt.nextElementSibling.textContent=help[dt.textContent];});
  }

  function miniature(title, variant = '', src) {
    const el = make('div', 'mini-slide ' + variant + (src ? ' has-image' : ''));
    if (src) { const img = make('img'); img.src = src; img.alt = title; img.draggable = false; el.append(img); }
    else el.append(make('span', 'slide-copy', title), make('span', 'slide-rule'));
    return el;
  }
  function pageMiniature(page){
    if(page?.visual_plan&&window.pptCanvasStoryboard){const mini=window.pptCanvasStoryboard.thumbnail(page);mini.classList.add('canvas-plan-thumbnail');return mini;}
    if(page?.image)return miniature(page.title,'',page.image);
    const empty=make('div','canvas-plan-empty','页面生成方案待准备');return empty;
  }
  function properties(entries) {
    const dl = make('dl', 'properties');
    for (const item of entries) { const row = make('div', 'property'); row.append(make('dt', '', item.label), make('dd', '', item.value)); dl.append(row); }
    return dl;
  }
  function layout() {
    scene = []; edges = [];
    const add = node => { scene.push(node); return node; };
    add({ id: 'brief', kind: 'brief', title: '制作方案', x: 98, y: 122, w: 300, h: 212, status: live ? (data.runtime.brief_status??(data.intake?.fields.some(f=>f.required)?'待填写':'待确认')) : intakeOpen ? '待填写' : '待确认', description: data.summary });
    add({ id: 'evidence', kind: 'evidence', title: '资料与证据', x: 98, y: 376, w: 300, h: 225, status: '待核验' });
    add({ id: 'styles', kind: 'styles', title: '风格候选', x: 98, y: 644, w: 300, h: 300, status: '未选择' });
    add({ id: 'cover', kind: 'cover', title: data.title, x: 514, y: 122, w: 252, h: 204 });
    add({ id: 'outline', kind: 'outline', title: '演示大纲', x: 820, y: 122, w: 280, h: 172 });
    edges.push(['brief', 'evidence'], ['evidence', 'styles'], ['evidence', 'cover', 'flow'], ['styles', 'cover', 'flow'], ['cover', 'outline']);
    const chapters = data.chapters.length ? data.chapters : [];
    let y = 350;
    for (let row = 0; row < Math.ceil(chapters.length / 3); row++) {
      const group = chapters.slice(row * 3, row * 3 + 3);
      const rows = Math.max(1, ...group.map(c => expanded ? c.pages.length : Math.min(2, c.pages.length)));
      group.forEach((chapter, i) => {
        const x = 482 + i * 246, chapterId = 'chapter-' + chapter.id;
        add({ id: chapterId, kind: 'chapter', title: chapter.title, description: chapter.summary, x, y, w: 224, h: 76, chapter });
        edges.push(['cover', chapterId]);
        const pages = expanded ? chapter.pages : chapter.pages.slice(0, 2);
        pages.forEach((page, j) => {
          add({ ...page, id: 'page-' + page.id, pageId: page.id, chapterId: chapter.id, kind: 'page', x, y: y + 108 + j * 268, w: 224, h: 244 });
          edges.push([j ? 'page-' + pages[j - 1].id : chapterId, 'page-' + page.id]);
        });
      });
      y += 108 + rows * 268 + 35;
    }
    const hidden = chapters.reduce((n, c) => n + Math.max(0, c.pages.length - 2), 0);
    if (hidden) add({ id: 'more', kind: 'more', title: expanded ? '收起额外页面' : '展开其余 ' + hidden + ' 页', x: 482, y, w: 716, h: 45 });
    const midBottom = Math.max(968, y + (hidden ? 65 : 0));
    add({ id: 'layout', kind: 'gallery', title: '低画质布局', x: 1280, y: 122, w: 706, h: 354 });
    add({ id: 'final', kind: 'gallery', title: '高画质与可编辑稿', x: 1280, y: 524, w: 706, h: 354 });
    add({ id: 'delivery', kind: 'delivery', title: '最终交付', x: 1280, y: 926, w: 706, h: 130, status: '待接受' });
    const firstPage = data.chapters[0]?.pages[0];
    edges.push([firstPage ? 'page-' + firstPage.id : 'outline', 'layout', 'flow'], ['layout', 'final'], ['final', 'delivery']);
    height = Math.max(1140, midBottom + 95);
    return [{ title: '输入与制作方向', x: 78, y: 64, w: 340, h: 938 }, { title: '叙事与页面', note: '结构草案 · 未批准', x: 460, y: 64, w: 762, h: midBottom - 34 }, { title: '页面产物', x: 1258, y: 64, w: 750, h: 1020 }];
  }
  function marksFor(pageId, stage, imageHash) {
    const saved = (data.runtime?.feedback ?? []).filter(i => i.kind === 'mark' && i.status === 'open').map(i => ({ ...i, saved: true }));
    return [...saved, ...pending.marks].filter(mark => mark.page_id === pageId && mark.stage === stage && mark.image_hash === imageHash && mark.region_id === 'visual');
  }
  function paintMarks(content, marks) {
    for (const mark of marks) {
      const box = make('span', 'mark-box');
      Object.assign(box.style, { left: (mark.box.x * 100) + '%', top: (mark.box.y * 100) + '%', width: (mark.box.width * 100) + '%', height: (mark.box.height * 100) + '%' });
      content.append(box);
    }
  }
  function fitImageContent(frame) {
    const content = frame.querySelector('.image-content');
    const image = content.querySelector('img');
    const ratioW = image?.naturalWidth || 16, ratioH = image?.naturalHeight || 9;
    const width = frame.clientWidth, height = frame.clientHeight;
    const scale = Math.min(width / ratioW, height / ratioH);
    const boxW = ratioW * scale, boxH = ratioH * scale;
    Object.assign(content.style, { width: boxW + 'px', height: boxH + 'px', left: ((width - boxW) / 2) + 'px', top: ((height - boxH) / 2) + 'px' });
  }
  function imageSlot(page, stage, item) {
    const slot = make('button', 'image-slot');
    slot.type = 'button'; slot.dataset.pageId = page.id; slot.dataset.stage = stage;
    slot.setAttribute('aria-label', (item?.placeholder ? '查看准备稿 ' : '查看画面 ') + page.id);
    const frame = make('div', 'image-frame'), content = make('div', 'image-content');
    if (item?.image) { const img = make('img'); img.src = item.image; img.alt = page.title; img.draggable = false; img.onload = () => fitImageContent(frame); content.append(img); }
    else content.append(make('span', 'slot-empty', '画面预留'));
    const slotMarks = marksFor(page.id, stage, item?.image_hash ?? null);
    slot.dataset.markCount = String(slotMarks.length);
    paintMarks(content, slotMarks);
    frame.append(content); slot.append(frame);
    slot.addEventListener('click', event => { event.stopPropagation();
      if(live&&window.pptWorkbenchReview){window.pptWorkbenchImageMark=pageId=>{const target=pageById.get(pageId);const preview=data.previews[stage].find(p=>p.page_id===pageId);if(!target||!preview?.image||preview.placeholder){live.message('当前页尚无可标记的生成画面；准备稿仅供内容与几何检查。');return;}window.pptWorkbenchReview.close();openMarker(target,stage,preview);};window.pptWorkbenchReview.open(stage,page.id,false,true);return;}
      openMarker(page, stage, item || null); });
    requestAnimationFrame(() => fitImageContent(frame));
    return slot;
  }
  function galleryBody(node, container) {
    const stage = node.id === 'layout' ? 'layout' : 'final';
    const source = node.id === 'layout' ? data.previews.layout : data.previews[modes.final];
    const markable = stage === 'layout' || modes.final === 'final';
    const calibrationIds = data.runtime?.layout_calibration_page_ids;
    const entries = node.id === 'layout' && modes.layout === 'calibration' ?
      (calibrationIds ? calibrationIds.map(id => pageById.get(id)).filter(Boolean) : allPages.slice(0, 3)) : allPages;
    const grid = make('div', 'gallery-grid');
    for (const page of entries) {
      const item = source.find(preview => preview.page_id === page.id), tile = make('div', 'gallery-tile');
      tile.append(markable ? imageSlot(page, stage, item) : miniature(page.title, '', item?.image), make('p', '', page.id + '  ' + page.title));
      if (item?.note) tile.append(make('p', 'gallery-note', item.note));
      if(live&&!markable){const button=make('button','','查看与审批');button.onclick=e=>{e.stopPropagation();window.pptWorkbenchReview.open('editable:'+page.id,page.id);};tile.append(button);}
      grid.append(tile);
    }
    if (!entries.length) grid.append(make('p', '', '等待页面内容'));
    container.append(grid, make('p', 'gallery-count', markable ? '每页保留画面位。卡片内可上下滚动。点开后在原图上标记。' : '重建对照不在这里标记画面。'));
  }
  function renderNode(node) {
    const el = make('article', 'node ' + node.kind + (selected?.id === node.id ? ' selected' : ''));
    el.dataset.nodeId = node.id; if (node.chapterId) el.dataset.chapterId = node.chapterId; el.tabIndex = 0; el.setAttribute('aria-label', labels[node.kind] + '：' + node.title);
    Object.assign(el.style, { left: node.x + 'px', top: node.y + 'px', width: node.w + 'px', height: node.h + 'px' });
    const body = make('div', 'node-body');
    if (node.kind !== 'more') {
      const head = make('div', 'node-head');
      head.append(make('span', node.kind === 'page' ? 'page-number' : 'node-icon ' + (node.kind === 'styles' ? 'mint' : ''), node.kind === 'page' ? node.pageId : ({ brief: '▤', evidence: '▥', styles: '▧', cover: '▣', outline: '☷', chapter: '▥', gallery: '▧', delivery: '◇' }[node.kind])), make('h3', '', node.title));
      if (node.kind === 'gallery') {
        const tabs = make('div', 'gallery-tabs');
        const choices = node.id === 'layout' ? [['calibration', '三页校准'], ['all', '整套布局']] : [['final', '高画质'], ['editable', '重建对照']];
        choices.forEach(([value, label]) => { const b = make('button', '', label); b.setAttribute('aria-pressed', String(modes[node.id] === value)); b.addEventListener('click', e => { e.stopPropagation(); modes[node.id] = value; render(false); }); tabs.append(b); });
        head.append(tabs);
      } else if (node.status) head.append(make('span', 'tag amber', node.status));
      el.append(head);
    }
    if (node.kind === 'brief') body.append(properties(data.brief.slice(0, 4)));
    if (node.kind === 'evidence') {
      data.sources.slice(0, 4).forEach(s => { const row = make('div', 'source-row'); row.append(make('span', 'blue', '▤'), make('span', '', s.title), make('span', 'dot')); body.append(row); });
      if (!data.sources.length) body.append(make('small', '', '暂无资料，等待补充'));
    }
    if (node.kind === 'styles') {
      const grid = make('div', 'styles-grid');
      data.styles.slice(0, 4).forEach((s, i) => { const cell = make('div', 'style-item'); cell.append(miniature(data.title, ['', 'dark', 'editorial', 'blueprint'][i], s.image), make('p', '', s.title)); grid.append(cell); });
      body.append(grid); if (!data.styles.length) body.append(make('small', '', '风格尚未探索'));
    }
    if (node.kind === 'cover') body.append(pageMiniature(allPages[0]));
    if (node.kind === 'outline') { const list = make('ul'); data.chapters.slice(0, 4).forEach(c => list.append(make('li', '', c.title))); body.append(list); if (data.chapters.length > 4) body.append(make('small', '', '详情中查看全部章节')); }
    if (node.kind === 'chapter') body.append(make('p', '', node.description || '待补充章节说明'));
    if (node.kind === 'page') { body.append(pageMiniature(node), make('p', 'page-summary', node.summary || '内容待补充')); }
    if (node.kind === 'gallery') galleryBody(node, body);
    if (node.kind === 'more') body.textContent = (expanded ? '−  ' : '+  ') + node.title;
    if (node.kind === 'delivery') {
      const files = make('div', 'files');
      data.deliverables.slice(0, 4).forEach(file => { const tile = make('div', 'file-tile'); tile.append(make('span', 'file-glyph', '▤'), make('span', '', file.kind)); files.append(tile); });
      body.append(make('p', 'delivery-info', '整理文件，独立确认交付'), files);
    }
    el.append(body);
    if (node.kind === 'page') { const actions = make('div', 'node-actions'); for (const text of ['▧', '☰', '▤', '···']) actions.append(make('span', '', text)); el.append(actions); }
    el.addEventListener('click', e => { if (didDrag || e.target.closest('button')) return; if (node.kind === 'more') toggleMore(); else showDetail(node); });
    el.addEventListener('dblclick', e => { if (e.target.closest('button') || node.kind === 'more') return; focusNode(node); });
    el.addEventListener('keydown', e => { if (e.target.closest('button')) return; if (e.key === 'Enter') { e.preventDefault(); node.kind === 'more' ? toggleMore() : showDetail(node); } });
    el.addEventListener('focus', () => { if (!viewport.contains(document.activeElement)) return; const r = el.getBoundingClientRect(), v = viewport.getBoundingClientRect(); if (r.right < v.left || r.left > v.right || r.bottom < v.top || r.top > v.bottom) focusNode(node); });
    return el;
  }
  function render(fit = true) {
    const groups = layout(); $('groups').replaceChildren(); $('nodes').replaceChildren();
    world.style.width = width + 'px'; world.style.height = height + 'px';
    $('connections').querySelectorAll('.connection').forEach(e => e.remove());
    for (const group of groups) { const el = make('section', 'group'); Object.assign(el.style, { left: group.x + 'px', top: group.y + 'px', width: group.w + 'px', height: group.h + 'px' }); const label = make('div', 'group-label', group.title); if (group.note) label.append(make('span', 'tag', group.note)); el.append(label); $('groups').append(el); }
    for (const node of scene) $('nodes').append(renderNode(node));
    const map = new Map(scene.map(n => [n.id, n]));
    for (const [from, to, kind] of edges) {
      const a = map.get(from), b = map.get(to); if (!a || !b) continue;
      const horizontal = b.x > a.x + a.w + 20;
      const start = horizontal ? [a.x + a.w, a.y + a.h / 2] : [a.x + a.w / 2, a.y + a.h];
      const end = horizontal ? [b.x, b.y + b.h / 2] : [b.x + b.w / 2, b.y];
      const mid = horizontal ? (start[0] + end[0]) / 2 : (start[1] + end[1]) / 2;
      const curve = horizontal ? `M${start} C${mid},${start[1]} ${mid},${end[1]} ${end}` : `M${start} C${start[0]},${mid} ${end[0]},${mid} ${end}`;
      $('connections').append(svg('path', { d: curve, class: 'connection ' + (kind || '') }));
    }
    $('mini-nodes').replaceChildren(...scene.map(n => svg('rect', { x: n.x / width * 220, y: n.y / height * 120, width: n.w / width * 220, height: n.h / height * 120, rx: 1, class: 'mini-node' })));
    $('empty').hidden = Boolean(allPages.length);
    if (selected) selected = scene.find(n => n.id === selected.id) || null;
    fit ? fitAll() : transform();
  }
  window.pptWorkbenchSelectPage=pageId=>{
    if(!pageById.has(pageId))return;
    selected=scene.find(node=>node.kind==='page'&&node.pageId===pageId)??null;
    document.querySelectorAll('.node.page').forEach(node=>node.classList.toggle('selected',node.dataset.nodeId==='page-'+pageId));
  };
  window.pptWorkbenchNodeEdit=pageId=>{if(!pageById.has(pageId))return;window.pptWorkbenchReview?.close();openEditor({id:'page-'+pageId,kind:'page',title:pageById.get(pageId).title});};
  function showDetail(node) {
    selected = node;
    document.querySelectorAll('.node').forEach(el => el.classList.toggle('selected', el.dataset.nodeId === node.id));
    if (!live && node.kind === 'brief' && intakeOpen) { $('inspector').hidden = true; openIntake(); $('announcement').textContent = '已打开制作方案'; return; }
    if(live && window.pptWorkbenchReview){
      if(node.kind==='page'||node.kind==='chapter'){
        window.pptWorkbenchNodeEdit=pageId=>{const target=pageId&&pageById.has(pageId)?{id:'page-'+pageId,kind:'page',title:pageById.get(pageId).title}:node;window.pptWorkbenchReview.close();openEditor(target);};
        window.pptWorkbenchReview.open(data.runtime.narrative_locked?'pages':'narrative',node.kind==='page'?sourceNode(node)?.id:null,true);return;
      }
      const stage={brief:'research',evidence:'research',styles:'style',outline:'narrative',cover:'narrative',delivery:'delivery'}[node.kind];
      if(stage){$('inspector').hidden=true;window.pptWorkbenchReview.open(stage);return;}
      if(node.kind==='gallery'){$('inspector').hidden=true;window.pptWorkbenchReview.open(node.id==='layout'?'layout':modes.final==='editable'?'editable':'final');return;}
    }
    if (node.kind === 'chapter' || node.kind === 'page') { $('inspector').hidden = true; openEditor(node); return; }
    $('inspector').hidden = false;
    $('detail-kind').textContent = labels[node.kind]; $('detail-title').textContent = node.title;
    const body = $('detail-content'); body.replaceChildren();
    const section = (title, content) => { body.append(make('h3', '', title), make('p', '', content)); };
    if (node.kind === 'page' || node.kind === 'cover') body.append(miniature(node.title, '', node.image));
    if (node.kind === 'brief') body.append(properties(data.brief));
    if (node.kind === 'evidence') data.sources.forEach(s => section(s.title, [s.note, s.reference].filter(Boolean).join('\n') || '来源待补充'));
    if (node.kind === 'styles') data.styles.forEach(s => {
      body.append(miniature(s.title, '', s.image)); section(s.title, s.note || '未选择；图片仅供查看，不构成批准');
      const chosen = pending.style_id === s.id || data.runtime?.feedback.some(i => i.kind === 'style' && i.status === 'open' && i.candidate_id === s.id);
      const choose = make('button', '', chosen ? '已记入，尚未批准' : '先记下这个方向');
      choose.disabled = Boolean(live && (data.runtime.style_locked || !s.image));
      choose.addEventListener('click', event => { event.stopPropagation();
        if (live) { if (!canSubmitFeedback()) return; void live.send({ type: 'feedback', input: { kind: 'style', candidate_id: s.id, review_hash: data.runtime.snapshot_hash } }); return; }
        pending.style_id = s.id; markPending(); showDetail(node); });
      body.append(choose);
    });
    if (node.kind === 'outline') data.chapters.forEach(c => section(c.title, c.summary || '暂无说明'));
    if (node.description || node.summary) section('内容', node.description || node.summary);
    if (node.kind === 'page') { section('讲述备注', node.notes || '暂无备注'); section('布局意图', node.layout || '叙事确认后补齐'); section('关联依据', (node.evidence_ids || []).join('、') || '尚未关联'); }
    if (node.kind === 'chapter') section('页面', node.chapter.pages.map(p => p.id + ' · ' + p.title).join('\n'));
    if (node.kind === 'gallery') {
      const previews = data.previews[node.id === 'layout' ? 'layout' : modes.final];
      for (const p of previews) { body.append(miniature(pageById.get(p.page_id)?.title || p.page_id, '', p.image)); section(p.page_id, p.note || '预览不代替原阶段的校验与批准'); }
      if (!previews.length) section('尚无真实产物', '画布内为版式示意。生成后可通过模板数据替换为真实图片。');
    }
    if (node.kind === 'delivery') data.deliverables.forEach(f => { section(f.kind + ' · ' + f.title, f.reference || '尚未提供文件');
      if (live && f.reference) { const a = make('a', '', '打开 / 下载'); a.href = '/artifact/' + f.reference.split('/').map(encodeURIComponent).join('/'); a.target = '_blank'; a.rel = 'noopener'; body.append(a); }
    });
    section('状态边界', live ? '修改保存到当前任务；选择和标记不是批准。已有批准的结构修改先确认影响，再重新评审。' : '离线快照只导出调整，不写审批锁。');
    $('announcement').textContent = '已打开：' + node.title;
  }
  function openIntake() {
    const form = $('intake-fields'); form.replaceChildren();
    $('intake-note').textContent = '只填写还没确定的项。建议值可以改；已经确定的项不会出现在这里。';
    $('intake-error').textContent = ''; $('intake-result').hidden = true; $('intake-json').value = '';
    for (const field of data.intake.fields) {
      const label = make('label', '', field.label + (field.required ? '' : '（可留空）'));
      label.htmlFor = 'intake-' + field.name;
      const control = make(field.kind === 'select' ? 'select' : field.name === 'exclusions' ? 'textarea' : 'input');
      control.id = label.htmlFor; control.name = field.name;
      if (field.kind === 'number') { control.type = 'number'; control.min = '1'; control.max = '1000'; control.step = '1'; }
      if (field.kind === 'text' && field.name !== 'exclusions') control.type = 'text';
      if (field.kind === 'select') {
        if (field.value === undefined) { const blank = make('option', '', '请选择'); blank.value = ''; control.append(blank); }
        for (const option of field.options) {
          const item = make('option', '', option === 'public' ? '可公开' : option === 'private' ? '内部' : '敏感');
          item.value = option; control.append(item);
        }
      }
      if (field.value !== undefined) control.value = field.value;
      if (field.status === 'model_suggestion') label.append(make('small', '', ' 建议值'));
      label.append(control); form.append(label);
    }
    if (!$('intake-dialog').open) $('intake-dialog').showModal();
    form.querySelector('input,textarea,select')?.focus();
  }
  function briefResponse() {
    const fields = {};
    for (const field of data.intake.fields) {
      const raw = $('intake-' + field.name).value.trim();
      if (!raw) { if (field.required) return { error: '请填写' + field.label }; continue; }
      if (field.kind === 'number') {
        const value = Number(raw);
        if (!Number.isInteger(value) || value < 1 || value > 1000) return { error: field.label + '需要 1 到 1000 的整数' };
        fields[field.name] = { value };
      } else fields[field.name] = { value: raw };
    }
    if (!Object.keys(fields).length) return { error: '没有可保存的字段' };
    return { payload: { schema_version: 1, stage: 'brief', review_hash: data.intake.review_hash, decision: 'provide-fields', approvals_written: false, fields } };
  }
  function downloadOperation(type, input, confirmation = null, filename = 'ppt-operation.json') {
    const operation = { schema_version: 1, run_id: data.runtime?.run_id, base_snapshot_hash: data.runtime?.snapshot_hash,
      type, input, ...(confirmation ? { confirmation } : {}), submitted_at: new Date().toISOString(), actor: 'user' };
    const json = JSON.stringify(operation, null, 2) + '\n';
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const link = make('a'); link.href = url; link.download = filename; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return operation;
  }
  $('intake-form').addEventListener('submit', event => {
    event.preventDefault();
    const result = briefResponse();
    if (result.error) { $('intake-error').textContent = result.error; return; }
    if (live) { void live.send({ type: 'brief', input: result.payload }); return; }
    const operation = downloadOperation('brief', result.payload, null, 'ppt-brief-response.json');
    $('intake-json').value = JSON.stringify(operation, null, 2); $('intake-result').hidden = false; $('intake-error').textContent = '';
    $('announcement').textContent = '已生成填写结果，尚未写审批锁';
  });
  function sourceNode(node) {
    if (node.kind === 'chapter') return data.chapters.find(chapter => 'chapter-' + chapter.id === node.id);
    if (node.kind === 'page') return data.chapters.flatMap(chapter => chapter.pages).find(page => 'page-' + page.id === node.id);
    return null;
  }
  function markPending() {
    material?.setDraft('canvas',data.runtime.snapshot_hash,{section_order:pending.section_order,page_orders:pending.page_orders,nodes:[...pending.nodes.values()],style_id:pending.style_id,marks:pending.marks,marker_drafts:pending.marker_drafts});
    const changed = pending.section_order || pending.page_orders || pending.nodes.size || pending.style_id || pending.marks.length;
    $('save-structure').hidden = !changed;
  }
  function openEditor(node) {
    editing = node;
    const source = sourceNode(node);
    $('edit-title').textContent = node.kind === 'chapter' ? '修改章节' : '修改页面';
    $('edit-note').textContent = live ? '改完先记入本次调整，再点击画布顶部“保存结构调整”写回任务；保存不等于批准。' : '改完先记入本次调整。保存 JSON 不写叙事锁，也不等于批准新稿。';
    $('edit-node-title').value = source?.title || node.title;
    $('edit-node-summary').value = source?.summary || node.summary || '';
    $('edit-error').textContent = '';
    if (!$('edit-dialog').open) $('edit-dialog').showModal();
    $('edit-node-title').focus();
  }
  $('edit-form').addEventListener('submit', event => {
    event.preventDefault();
    const title = $('edit-node-title').value.trim(), summary = $('edit-node-summary').value.trim();
    if (!title) { $('edit-error').textContent = '标题不能为空'; return; }
    const source = sourceNode(editing);
    source.title = title; source.summary = summary;
    pending.nodes.set(editing.kind + ':' + source.id, { id: source.id, kind: editing.kind, title, summary });
    markPending(); $('edit-dialog').close(); render(false);
    $('announcement').textContent = '已记入结构调整，尚未写审批锁';
  });
  $('save-structure').onclick = () => {
    const payload = { schema_version: 1, stage: 'narrative-canvas', decision: 'adjust-structure', approvals_written: false, review_hash: data.structure_hash,
      submitted_at: new Date().toISOString(),
      section_order: pending.section_order || data.chapters.map(chapter => chapter.id), page_orders: pending.page_orders, nodes: [...pending.nodes.values()], style_id: pending.style_id, marks: pending.marks };
    if (live) {
      if (pending.marks.length) { void submitMarks(); return; }
      void live.send({ type: 'structure', input: { ...payload, style_id: null, marks: [] } }); return;
    }
    downloadOperation('structure', payload, null, 'ppt-structure-response.json');
    $('announcement').textContent = '已下载结构调整，尚未写审批锁';
  };
  const roundUnit = value => Math.round(Math.max(0, Math.min(1, value)) * 10000) / 10000;
  let marker = null, marking = null, selectedMark = null;
  const pageNavigation=window.pptPageNavigation;
  const markerPages=()=>marker?(data.previews[marker.stage]??[]).filter(item=>item.image&&!item.placeholder&&pageById.has(item.page_id)):[];
  function navigateMarker(delta){
    if(!marker||marking)return;
    const pages=markerPages(),index=pages.findIndex(item=>item.page_id===marker.page.id),next=pages[index+delta];
    if(index<0||!next)return;
    openMarker(pageById.get(next.page_id),marker.stage,next);$('mark-stage').focus({preventScroll:true});
  }
  const markerNavigation=pageNavigation.controls(navigateMarker);markerNavigation.root.id='mark-page-navigation';
  const markerHint=make('p','page-navigation-hint',pageNavigation.hint+'；仅切换可标记图片，拖动仍用于框选。');
  $('mark-stage').before(markerNavigation.root,markerHint);$('mark-stage').tabIndex=0;
  pageNavigation.bind($('mark-dialog'),{surface:'#mark-content',canNavigate:()=>$('mark-dialog').open&&Boolean(marker)&&!marking,navigate:navigateMarker});
  const markerKey = target => JSON.stringify([target.page.id, target.stage, target.image_hash]);
  const editableMarks = () => pending.marks.filter(mark => mark.page_id === marker.page.id && mark.stage === marker.stage && mark.image_hash === marker.image_hash);
  const markerError = make('p', 'mark-error'); markerError.id = 'mark-error'; markerError.setAttribute('role', 'alert'); markerError.hidden = true;
  const markerTarget = make('p', 'mark-target'); markerTarget.id = 'mark-target'; markerTarget.setAttribute('aria-live', 'polite');
  const newMark = make('button', 'mark-new', '填写新框说明'); newMark.type = 'button'; newMark.id = 'mark-new';
  $('mark-readout').before(markerTarget, newMark, markerError);
  $('mark-comment').setAttribute('aria-describedby', 'mark-target mark-error');
  new ResizeObserver(() => { if ($('mark-dialog').open) fitImageContent($('mark-frame')); }).observe($('mark-frame'));
  function showMarkerError(message = '') { markerError.textContent = message; markerError.hidden = !message; }
  function rememberMarkerDraft() {
    if (!marker) return;
    pending.marker_drafts[markerKey(marker)] = { text: $('mark-comment').value, selected: selectedMark ? editableMarks().indexOf(selectedMark) : null };
  }
  function refreshMarker() {
    const content = $('mark-content'), marks = marksFor(marker.page.id, marker.stage, marker.image_hash);
    content.querySelectorAll('.mark-box').forEach(box => box.remove());
    paintMarks(content, marks);
    [...content.querySelectorAll('.mark-box')].forEach((box, index) => box.classList.toggle('mark-selected', marks[index] === selectedMark));
    markerTarget.textContent = selectedMark ? '正在编辑框 ' + (marks.indexOf(selectedMark) + 1) + ' 的说明；输入会立即更新。再次拉框可新增同说明标记。' : '当前文字会用于下一个新框。先写说明或先拉框都可以。';
    refreshMarkList();
  }
  function selectMark(mark) {
    selectedMark = mark; $('mark-comment').value = mark.note ?? '';
    showMarkerError(); rememberMarkerDraft(); markPending(); refreshMarker(); $('mark-comment').focus();
  }
  newMark.onclick = () => {
    selectedMark = null; $('mark-comment').value = '';
    showMarkerError(); rememberMarkerDraft(); markPending(); refreshMarker(); $('mark-comment').focus();
  };
  $('mark-comment').addEventListener('input', () => {
    if (!marker) return;
    if (selectedMark) selectedMark.note = $('mark-comment').value.trim();
    showMarkerError(); rememberMarkerDraft(); markPending(); refreshMarker();
  });
  function canSubmitFeedback() {
    if (pending.section_order || pending.page_orders || pending.nodes.size) { live.message('请先保存结构调整，再选择风格或标记画面。'); return false; }
    return true;
  }
  function openMarker(page, stage, item) {
    if (item?.placeholder) { if(live)live.message('准备稿只提供内容与布局参考，尚无模型整页结果，不能框选或批准。');return; }
    if (live && (!canSubmitFeedback() || !item?.image)) { live.message('请先保存结构调整，并在已生成的图片上标记。'); return; }
    rememberMarkerDraft();
    marker = { page, stage, image_hash: item?.image_hash ?? null };
    window.pptWorkbenchSelectPage(page.id);window.pptWorkbenchReview?.selectPage(page.id);
    const navigationPages=markerPages();markerNavigation.update(navigationPages.findIndex(p=>p.page_id===page.id),navigationPages.length);
    const draft = pending.marker_drafts[markerKey(marker)], marks = editableMarks();
    selectedMark = Number.isInteger(draft?.selected) ? marks[draft.selected] ?? null : draft ? null : marks.find(mark => !mark.note?.trim()) ?? marks.at(-1) ?? null;
    $('mark-title').textContent = (stage === 'layout' ? '低画质' : '高画质') + ' · ' + page.id + ' ' + page.title;
    $('mark-note-copy').textContent = item?.image ? '在放大的原图上拉框。记录的是这张图内部的比例，不是概览图上的位置。' : '这页还没有画面，框会记在 16:9 预留位上。真正的图到来后，需要按新图重新标记。';
    $('mark-comment').value = draft?.text ?? selectedMark?.note ?? ''; $('mark-readout').textContent = ''; showMarkerError();
    const content = $('mark-content'); content.replaceChildren();
    if (item?.image) { const img = make('img'); img.src = item.image; img.alt = page.title; img.draggable = false; img.onload = () => fitImageContent($('mark-frame')); content.append(img); }
    else content.append(make('span', 'slot-empty', '画面预留'));
    refreshMarker(); rememberMarkerDraft(); markPending();
    if (!$('mark-dialog').open) $('mark-dialog').showModal();
    requestAnimationFrame(() => fitImageContent($('mark-frame')));
  }
  function refreshMarkList() {
    const marks = marksFor(marker.page.id, marker.stage, marker.image_hash);
    $('mark-list').replaceChildren(...marks.map((mark, index) => {
      const row = make('li'); row.classList.toggle('selected', mark === selectedMark);
      const edit = make(mark.saved ? 'span' : 'button', 'mark-edit', '框 ' + (index + 1) + '  ' + mark.box.x + ',' + mark.box.y + '  ' + (mark.note || '未写说明'));
      if (!mark.saved) { edit.type = 'button'; edit.setAttribute('aria-label', '编辑框 ' + (index + 1) + ' 说明'); edit.setAttribute('aria-pressed', String(mark === selectedMark)); edit.onclick = () => selectMark(mark); }
      row.append(edit);
      const remove = make('button', '', '删除'); remove.type = 'button';
      if (mark.saved) { remove.disabled = true; remove.textContent = '已提交'; }
      remove.addEventListener('click', () => {
        pending.marks = pending.marks.filter(item => item !== mark);
        if (selectedMark === mark) selectedMark = null;
        showMarkerError(); rememberMarkerDraft(); markPending(); refreshMarker();
      });
      row.append(remove); return row;
    }));
  }
  function contentPoint(event) {
    const rect = $('mark-content').getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return { x: 0, y: 0 };
    return { x: roundUnit((event.clientX - rect.left) / rect.width), y: roundUnit((event.clientY - rect.top) / rect.height) };
  }
  $('mark-content').addEventListener('pointerdown', event => {
    if (event.button !== 0 || !marker) return;
    const start = contentPoint(event);
    marking = { ...start, pointer: event.pointerId };
    event.currentTarget.setPointerCapture(event.pointerId);
  });
  $('mark-content').addEventListener('pointermove', event => {
    if (!marking || marking.pointer !== event.pointerId) return;
    const point = contentPoint(event);
    const box = { x: Math.min(marking.x, point.x), y: Math.min(marking.y, point.y), width: Math.abs(point.x - marking.x), height: Math.abs(point.y - marking.y) };
    $('mark-readout').textContent = 'x ' + roundUnit(box.x) + '  y ' + roundUnit(box.y) + '  宽 ' + roundUnit(box.width) + '  高 ' + roundUnit(box.height);
    const draft = $('mark-content').querySelector('.mark-draft') || make('span', 'mark-box mark-draft');
    Object.assign(draft.style, { left: (box.x * 100) + '%', top: (box.y * 100) + '%', width: (box.width * 100) + '%', height: (box.height * 100) + '%' });
    $('mark-content').append(draft);
  });
  $('mark-content').addEventListener('pointerup', event => {
    if (!marking || marking.pointer !== event.pointerId) return;
    const point = contentPoint(event);
    const box = { x: roundUnit(Math.min(marking.x, point.x)), y: roundUnit(Math.min(marking.y, point.y)), width: roundUnit(Math.abs(point.x - marking.x)), height: roundUnit(Math.abs(point.y - marking.y)) };
    marking = null; $('mark-content').querySelector('.mark-draft')?.remove();
    if (box.width < 0.01 || box.height < 0.01) return;
    selectedMark = { page_id: marker.page.id, stage: marker.stage, region_id: 'visual', image_hash: marker.image_hash, box, note: $('mark-comment').value.trim() };
    pending.marks.push(selectedMark);
    showMarkerError(); rememberMarkerDraft(); markPending(); refreshMarker();
    $('announcement').textContent = '已按原图比例记下标记，尚未写审批锁';
  });
  const cancelMarkGesture=()=>{marking=null;$('mark-content').querySelector('.mark-draft')?.remove();};
  $('mark-content').addEventListener('pointercancel',cancelMarkGesture);
  $('mark-dialog').addEventListener('close',cancelMarkGesture);window.addEventListener('blur',cancelMarkGesture);
  async function submitMarks() {
    rememberMarkerDraft(); markPending();
    const missing = pending.marks.find(mark => !mark.note?.trim());
    if (missing) {
      const page = pageById.get(missing.page_id), preview = data.previews[missing.stage]?.find(item => item.page_id === missing.page_id && item.image_hash === missing.image_hash);
      if (page && preview && !preview.placeholder) { openMarker(page, missing.stage, preview); selectMark(missing); }
      const index = marksFor(missing.page_id, missing.stage, missing.image_hash).indexOf(missing) + 1;
      showMarkerError('尚未提交：' + (missing.stage === 'layout' ? '低画质' : '高画质') + ' · ' + missing.page_id + ' 的框 ' + index + ' 未写说明。请填写该框说明，或删除不需要的框。');
      $('mark-comment').focus(); return false;
    }
    if (live && pending.marks.length) {
      const button = $('mark-done'); button.disabled = true; showMarkerError();
      try {
        const result = await live.marks(pending.marks);
        if (!result) showMarkerError($('live-status')?.querySelector('span')?.textContent || $('material-status')?.textContent || '标记尚未提交，请核对当前任务状态后重试。');
        return result;
      } catch (error) { showMarkerError(error.message || '标记尚未提交，输入和框选已保留。'); return false; }
      finally { button.disabled = false; }
    }
    $('mark-dialog').close(); return true;
  }
  $('mark-done').onclick = () => { void submitMarks(); };
  $('mark-dialog').addEventListener('close', () => { rememberMarkerDraft(); markPending(); marking = null; render(false); });
  function drawEdges() {
    $('connections').querySelectorAll('.connection').forEach(edge => edge.remove());
    const map = new Map(scene.map(node => [node.id, node]));
    for (const [from, to, kind] of edges) {
      const a = map.get(from), b = map.get(to); if (!a || !b) continue;
      const horizontal = b.x > a.x + a.w + 20;
      const start = horizontal ? [a.x + a.w, a.y + a.h / 2] : [a.x + a.w / 2, a.y + a.h];
      const end = horizontal ? [b.x, b.y + b.h / 2] : [b.x + b.w / 2, b.y];
      const mid = horizontal ? (start[0] + end[0]) / 2 : (start[1] + end[1]) / 2;
      const curve = horizontal ? `M${start} C${mid},${start[1]} ${mid},${end[1]} ${end}` : `M${start} C${start[0]},${mid} ${end[0]},${mid} ${end}`;
      $('connections').append(svg('path', { d: curve, class: 'connection ' + (kind || '') }));
    }
    $('mini-nodes').replaceChildren(...scene.map(node => svg('rect', { x: node.x / width * 220, y: node.y / height * 120, width: node.w / width * 220, height: node.h / height * 120, rx: 1, class: 'mini-node' })));
  }
  function placeNodes() {
    const groups = layout();
    world.style.width = width + 'px'; world.style.height = height + 'px';
    const map = new Map(scene.map(node => [node.id, node]));
    document.querySelectorAll('#nodes .node').forEach(el => {
      const node = map.get(el.dataset.nodeId); if (!node) return;
      el.style.left = node.x + 'px'; el.style.top = node.y + 'px';
    });
    $('groups').replaceChildren();
    for (const group of groups) { const el = make('section', 'group'); Object.assign(el.style, { left: group.x + 'px', top: group.y + 'px', width: group.w + 'px', height: group.h + 'px' }); const label = make('div', 'group-label', group.title); if (group.note) label.append(make('span', 'tag', group.note)); el.append(label); $('groups').append(el); }
    drawEdges();
  }
  function slotIndex(cards, x, y) {
    let best = 0, score = Infinity, after = false;
    cards.forEach((card, index) => {
      const rect = card.getBoundingClientRect();
      const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
      const distance = Math.hypot(x - cx, y - cy);
      if (distance < score) { score = distance; best = index; after = Math.abs(x - cx) > Math.abs(y - cy) ? x > cx : y > cy; }
    });
    return cards.length ? best + (after ? 1 : 0) : 0;
  }
  function byVisual(cards) {
    return [...cards].sort((a, b) => {
      const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      return Math.abs(ra.top - rb.top) > 30 ? ra.top - rb.top : ra.left - rb.left;
    });
  }
  function moveChapter(pointer) {
    const cards = byVisual(document.querySelectorAll('.node.chapter')).filter(card => card.dataset.nodeId !== reorder.id);
    const dragged = data.chapters.find(chapter => 'chapter-' + chapter.id === reorder.id);
    if (!dragged) return;
    const rest = data.chapters.filter(chapter => chapter !== dragged);
    rest.splice(slotIndex(cards, pointer.x, pointer.y), 0, dragged);
    if (rest.map(chapter => chapter.id).join() === data.chapters.map(chapter => chapter.id).join()) return;
    data.chapters.splice(0, data.chapters.length, ...rest);
    pending.section_order = data.chapters.map(chapter => chapter.id); markPending(); placeNodes();
  }
  function movePage(pointer) {
    const chapter = data.chapters.find(item => item.id === reorder.chapterId);
    const visibleCount = expanded ? chapter.pages.length : Math.min(2, chapter.pages.length);
    const visible = chapter.pages.slice(0, visibleCount), hidden = chapter.pages.slice(visibleCount);
    const cards = byVisual(document.querySelectorAll('.node.page')).filter(card => card.dataset.chapterId === chapter.id && card.dataset.nodeId !== reorder.id);
    const dragged = visible.find(page => 'page-' + page.id === reorder.id);
    if (!dragged) return;
    const rest = visible.filter(page => page !== dragged);
    rest.splice(Math.min(slotIndex(cards, pointer.x, pointer.y), rest.length), 0, dragged);
    if (rest.map(page => page.id).join() === visible.map(page => page.id).join()) return;
    chapter.pages = rest.concat(hidden);
    pending.page_orders = { ...(pending.page_orders || {}), [chapter.id]: chapter.pages.map(page => page.id) };
    markPending(); placeNodes();
  }
  function liftCard(card, pointer) {
    const rect = card.getBoundingClientRect();
    const ghost = card.cloneNode(true);
    ghost.classList.add('drag-ghost'); ghost.removeAttribute('id');
    ghost.style.width = rect.width + 'px'; ghost.style.height = rect.height + 'px';
    reorder.dx = rect.width / 2; reorder.dy = Math.min(28, rect.height / 2);
    ghost.style.left = (pointer.x - reorder.dx) + 'px'; ghost.style.top = (pointer.y - reorder.dy) + 'px';
    document.body.append(ghost); card.classList.add('drag-origin'); reorder.ghost = ghost;
    document.body.classList.add('is-card-dragging'); $('nodes').classList.add('settling');
    viewport.setPointerCapture(pointer.id);
  }
  function transform() {
    world.style.transform = `translate(${tx}px,${ty}px) scale(${scale})`;
    viewport.style.backgroundSize = `${Math.max(5, 18 * scale)}px ${Math.max(5, 18 * scale)}px`;
    viewport.style.backgroundPosition = `${tx}px ${ty}px`;
    $('zoom-label').textContent = Math.round(scale * 100) + '%';
    const r = viewport.getBoundingClientRect();
    for (const [key, value] of Object.entries({ x: -tx / scale / width * 220, y: -ty / scale / height * 120, width: r.width / scale / width * 220, height: r.height / scale / height * 120 })) $('mini-view').setAttribute(key, value);
  }
  function zoom(value, x = viewport.clientWidth / 2, y = viewport.clientHeight / 2) {
    const next = Math.max(.08, Math.min(2.5, value)); tx = x - (x - tx) * next / scale; ty = y - (y - ty) * next / scale; scale = next; transform();
  }
  function fitAll() { const w = viewport.clientWidth, h = viewport.clientHeight; scale = Math.max(.08, Math.min(1, (w - 70) / width, (h - 80) / height)); tx = (w - width * scale) / 2; ty = (h - height * scale) / 2 - 10; transform(); }
  function focusNode(node) { const w = Math.max(260, viewport.clientWidth - ($('inspector').hidden ? 0 : Math.min(320, viewport.clientWidth * .9))); scale = Math.min(1.35, (w - 80) / node.w, (viewport.clientHeight - 110) / node.h); tx = w / 2 - (node.x + node.w / 2) * scale; ty = viewport.clientHeight / 2 - (node.y + node.h / 2) * scale; transform(); }
  function toggleMore() { expanded = !expanded; render(); }
  function setHand(value) { hand = value; viewport.classList.toggle('hand', hand); $('hand-tool').classList.toggle('active', hand); $('select-tool').classList.toggle('active', !hand); }
  function results() {
    const visible = new Set(scene.map(n => n.pageId));
    const pool = [...scene, ...allPages.filter(p => !visible.has(p.id)).map(p => ({ ...p, id: 'page-' + p.id, pageId: p.id, kind: 'page', hiddenPage: true }))];
    const term = $('search-input').value.trim().toLowerCase(), found = pool.filter(n => n.kind !== 'more' && (n.title + (n.pageId || '') + labels[n.kind]).toLowerCase().includes(term));
    $('search-results').replaceChildren(...found.map(n => { const b = make('button', '', n.title); b.append(make('small', '', labels[n.kind])); b.onclick = () => { $('search-dialog').close(); if (n.hiddenPage) { expanded = true; render(false); } const target = scene.find(item => item.id === n.id); focusNode(target); showDetail(target); if(!$('inspector').hidden)$('detail-close').focus(); }; return b; }));
    $('search-count').textContent = found.length ? found.length + ' 个节点 · 选择后聚焦' : '没有匹配节点';
  }
  function openSearch() { $('search-input').value = ''; results(); if (!$('search-dialog').open) $('search-dialog').showModal(); $('search-input').focus(); }
  $('search-input').oninput = results; $('search-open').onclick = openSearch; $('outline-open').onclick = openSearch;
  $('fit').onclick = $('home').onclick = () => { $('inspector').hidden = true; fitAll(); };
  $('zoom-in').onclick = () => zoom(scale * 1.2); $('zoom-out').onclick = () => zoom(scale / 1.2); $('reset-zoom').onclick = () => zoom(1);
  $('hand-tool').onclick = () => setHand(true); $('select-tool').onclick = () => setHand(false);
  $('detail-close').onclick = () => { $('inspector').hidden = true; viewport.focus(); }; $('detail-focus').onclick = () => selected && focusNode(selected);
  const navigationHelp=make('dt','','查看页面'),navigationHelpText=make('dd','',pageNavigation.hint+'。查看、放大和框选窗口内通用；输入与方案编辑保留自身按键，首末页不循环。');
  $('help-dialog').querySelector('dl').append(navigationHelp,navigationHelpText);
  $('help-open').onclick = () => $('help-dialog').showModal(); document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => $(b.dataset.close).close());
  viewport.addEventListener('wheel', e => {
    const scroller = e.target.closest('.gallery .node-body');
    if (scroller) { scroller.scrollTop += e.deltaY; e.preventDefault(); return; }
    e.preventDefault(); const r = viewport.getBoundingClientRect(); if (e.shiftKey) { tx -= e.deltaY; ty -= e.deltaX; transform(); } else zoom(scale * Math.exp(-e.deltaY * .0015), e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });
  viewport.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('button')) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); didDrag = false;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()], r = viewport.getBoundingClientRect();
      pinch = { distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), scale, x: ((a.x + b.x) / 2 - r.left - tx) / scale, y: ((a.y + b.y) / 2 - r.top - ty) / scale }; drag = null; didDrag = true;
      viewport.setPointerCapture(e.pointerId); return;
    }
    const card = e.target.closest('.node.chapter,.node.page');
    if (card && !hand && !space) reorder = { id: card.dataset.nodeId, kind: card.classList.contains('page') ? 'page' : 'chapter', chapterId: card.dataset.chapterId || '', pointer: e.pointerId, x: e.clientX, y: e.clientY, active: false, ghost: null };
    else if (!e.target.closest('.node') || hand || space) { drag = { id: e.pointerId, x: e.clientX, y: e.clientY, tx, ty }; viewport.setPointerCapture(e.pointerId); viewport.classList.add('panning'); }
  });
  viewport.addEventListener('pointermove', e => {
    if (!pointers.has(e.pointerId)) return; pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pointers.size === 2) { const [a, b] = [...pointers.values()], r = viewport.getBoundingClientRect(); scale = Math.max(.08, Math.min(2.5, pinch.scale * Math.hypot(a.x - b.x, a.y - b.y) / pinch.distance)); tx = (a.x + b.x) / 2 - r.left - pinch.x * scale; ty = (a.y + b.y) / 2 - r.top - pinch.y * scale; didDrag = true; transform(); }
    else if (reorder?.pointer === e.pointerId) {
      if (!reorder.active && Math.hypot(e.clientX - reorder.x, e.clientY - reorder.y) > 5) {
        reorder.active = didDrag = true;
        if (reorder.kind === 'page' && !expanded) { expanded = true; render(false); }
        const origin = document.querySelector('[data-node-id="' + reorder.id + '"]');
        if (origin) liftCard(origin, { x: e.clientX, y: e.clientY, id: e.pointerId });
      }
      if (reorder.ghost) {
        reorder.ghost.style.left = (e.clientX - reorder.dx) + 'px'; reorder.ghost.style.top = (e.clientY - reorder.dy) + 'px';
        if (reorder.kind === 'chapter') moveChapter({ x: e.clientX, y: e.clientY }); else movePage({ x: e.clientX, y: e.clientY });
      }
    }
    else if (drag?.id === e.pointerId) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.hypot(dx, dy) > 3) didDrag = true; tx = drag.tx + dx; ty = drag.ty + dy; transform(); }
  });
  const endPointer = e => {
    if (reorder?.pointer === e.pointerId && reorder.active) {
      reorder.ghost?.remove();
      document.body.classList.remove('is-card-dragging'); $('nodes').classList.remove('settling');
      render(false);
      $('announcement').textContent = reorder.kind === 'page' ? '页面顺序已调整，尚未写审批锁' : '章节顺序已调整，页面随章节移动，尚未写审批锁';
    }
    reorder = null;
    pointers.delete(e.pointerId); if (viewport.hasPointerCapture(e.pointerId)) viewport.releasePointerCapture(e.pointerId); drag = null; pinch = null; viewport.classList.remove('panning');
  };
  viewport.addEventListener('pointerup', endPointer); viewport.addEventListener('pointercancel', endPointer);
  $('minimap').addEventListener('pointerdown', e => { const r = $('minimap').getBoundingClientRect(); const x = Math.max(0, Math.min(1, (e.clientX - r.left - 7) / (r.width - 14))); const y = Math.max(0, Math.min(1, (e.clientY - r.top - 7) / (r.height - 14))); tx = viewport.clientWidth / 2 - x * width * scale; ty = viewport.clientHeight / 2 - y * height * scale; transform(); });
  document.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey || e.target.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"])')) return;
    if (e.key === 'Escape') {
      if ($('mark-dialog').open) { $('mark-dialog').close(); return; }
      if ($('edit-dialog').open) { $('edit-dialog').close(); return; }
      if ($('intake-dialog').open) { $('intake-dialog').close(); return; }
      $('inspector').hidden = true; return;
    }
    if (document.querySelector('dialog[open]')) return;
    if (e.code === 'Space' && !e.target.closest('button')) { space = true; e.preventDefault(); }
    if (e.key === '/') { e.preventDefault(); openSearch(); }
    if (e.key.toLowerCase() === 'f') fitAll();
    if (e.key === '0') zoom(1);
    if (e.key === '+' || e.key === '=') zoom(scale * 1.2);
    if (e.key === '-') zoom(scale / 1.2);
    const delta = { ArrowLeft: [55, 0], ArrowRight: [-55, 0], ArrowUp: [0, 55], ArrowDown: [0, -55] }[e.key];
    if (delta) { e.preventDefault(); tx += delta[0]; ty += delta[1]; transform(); }
  });
  document.addEventListener('keyup', e => { if (e.code === 'Space') space = false; });
  window.addEventListener('blur', () => { space = false; pointers.clear(); drag = pinch = reorder = null; viewport.classList.remove('panning'); });
  new ResizeObserver(() => transform()).observe(viewport);
  const canvasDraft=material?.getDraft('canvas',data.runtime.snapshot_hash);
  if(canvasDraft){
    Object.assign(pending,{...canvasDraft,marker_drafts:canvasDraft.marker_drafts??{},nodes:new Map((canvasDraft.nodes??[]).map(n=>[n.kind+':'+n.id,n]))});
    for(const n of pending.nodes.values()){const target=n.kind==='chapter'?data.chapters.find(c=>c.id===n.id):pageById.get(n.id);if(target){target.title=n.title;target.summary=n.summary;}}
    if(pending.section_order)data.chapters.sort((a,b)=>pending.section_order.indexOf(a.id)-pending.section_order.indexOf(b.id));
    for(const c of data.chapters){const order=pending.page_orders?.[c.id];if(order)c.pages.sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id));}
    $('save-structure').hidden=!(pending.section_order||pending.page_orders||pending.nodes.size||pending.style_id||pending.marks.length);
  }
  render();
})();
