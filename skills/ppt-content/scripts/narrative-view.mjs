import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hash, optionalJson, writeText, runDirectory, failureCode } from '../../_shared/scripts/run-files.mjs';
import { narrativeContext, readNarrativeDraft, validateNarrative, validatePageSpecs, validatePageGeneration, validateNarrativeLock, validatePageSpecLock } from './narrative.mjs';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function regions(items) {
  return items.map(r => '<div class="region" style="flex-grow:' + Number(r.weight) + '"><span>' + esc(r.role) + '</span>' +
    (r.children ? '<div class="region-group">' + regions(r.children) + '</div>' : '<small>' + esc((r.content_refs ?? []).join(' · ')) + '</small>') + '</div>').join('');
}

export async function renderNarrative(workspace, runId, { live = false } = {}) {
  const ctx = await narrativeContext(workspace, runId);
  const { plan, candidates } = await readNarrativeDraft(ctx);
  const specs = await optionalJson(ctx.root, 'narrative/page-specs.json');
  if (specs) validatePageGeneration(specs, ctx);
  const narrativeLock = await optionalJson(ctx.root, 'narrative/narrative-lock.json');
  const pageLock = await optionalJson(ctx.root, 'narrative/page-spec-lock.json');
  if (pageLock) await validatePageSpecLock(workspace, runId);
  else if (narrativeLock) await validateNarrativeLock(workspace, runId);
  const diag = specs ? validatePageSpecs(specs.pages, plan, ctx) : validateNarrative(plan, ctx);
  const pageById = new Map((specs?.pages ?? []).map(p => [p.page_id, p]));
  const meta = { plan_hash: hash(plan), page_specs_hash: specs ? hash(specs) : null, narrative_locked: Boolean(narrativeLock), pages_locked: Boolean(pageLock) };
  const comparisons = candidates.candidates.length > 1 ? '<section class="candidates"><h2>候选叙事对比</h2><p>' + esc(candidates.alternatives_reason) +
    '</p><p>以下保留原始候选；当前采用方案及其修改以鱼骨图为准。切换会替换尚未批准的结构，旧稿保留在历史中。</p><div class="candidate-grid">' + candidates.candidates.map(candidate => {
      const diagnostics = validateNarrative(candidate, ctx);
      return '<article class="candidate"><span class="eyebrow">' + esc(candidate.candidate_id) + (candidate.candidate_id === plan.candidate_id ? ' / 当前采用' : '') +
        '</span><h3>' + esc(candidate.framework) + '</h3><p>' + esc(candidate.rationale) + '</p><p>' + esc(candidate.core_message) + '</p><small>' +
        diagnostics.page_count + ' 页 · ' + diagnostics.seconds + ' 秒 · 高潮第 ' + (candidate.pages.findIndex(p => p.role === 'climax') + 1) + ' 页</small>' +
        '<details><summary>查看页序与覆盖模块</summary><ol>' + candidate.pages.map(p => '<li>' + esc(p.conclusion) + ' <small>' + esc(p.module_ids.join(' / ')) + '</small></li>').join('') +
        '</ol></details>' + (diagnostics.issues.length ? '<p class="issue">' + esc(diagnostics.issues.join('；')) + '</p>' : '') +
        (live && !narrativeLock && candidate.candidate_id !== plan.candidate_id ? '<button data-candidate="' + esc(candidate.candidate_id) + '"' + (!diagnostics.ready ? ' disabled' : '') + '>采用此候选</button>' : '') + '</article>';
    }).join('') + '</div>' + (live && !narrativeLock ? '<label>选择原因 <input id="candidate-reason" placeholder="说明叙事取舍"></label>' : '') + '</section>' : '';
  const cards = plan.pages.map((page, index) => {
    const spec = pageById.get(page.page_id);
    const issues = diag.issues.filter(x => x.endsWith(':' + page.page_id));
    return '<article class="bone" data-section="' + esc(page.section_id) + '" data-risk="' + (issues.length ? 'yes' : 'no') + '">' +
      '<div class="content-branch"><span class="eyebrow">' + esc(page.role) + ' / ' + esc(page.section_id) + '</span><h2>' + esc(spec?.copy.title ?? page.conclusion) +
      '</h2><p>' + esc(page.conclusion) + '</p><span class="status">' + esc(spec?.status ?? '叙事待确认') + '</span></div>' +
      '<button class="spine-node" data-open="' + esc(page.page_id) + '" aria-label="查看第 ' + (index + 1) + ' 页详情"><b>' + String(index + 1).padStart(2, '0') + '</b><span>' + esc(page.page_id) + '</span></button>' +
      '<div class="layout-branch"><span class="eyebrow">HOW / ' + esc(spec?.layout.grammar ?? '待页面规格') + '</span><div class="wireframe grammar-' + esc(spec?.layout.grammar ?? 'stack') + '">' +
      (spec ? regions(spec.layout.regions) : '<p>叙事批准后补齐布局线框</p>') + '</div><small>' + page.seconds + ' 秒 · ' + esc(page.module_ids.join(' / ')) + '</small>' +
      (issues.length ? '<p class="issue">' + esc(issues.join('；')) + '</p>' : '') + '</div></article>';
  }).join('');
  const details = plan.pages.map(page => {
    const spec = pageById.get(page.page_id);
    return '<template id="page-' + esc(page.page_id) + '"><p class="eyebrow">' + esc(page.page_id) + ' / ' + esc(page.role) +
      '</p><h2>' + esc(spec?.copy.title ?? page.conclusion) + '</h2><h3>内容与证据</h3><p>' + esc(page.conclusion) + '</p><p>模块：' + esc(page.module_ids.join(', ')) +
      '</p>' + (spec ? '<pre>' + esc(JSON.stringify({ copy: spec.copy, claims: spec.claim_ids, datasets: spec.dataset_ids, assets: spec.asset_ids, speaker: spec.speaker, layout: spec.layout }, null, 2)) + '</pre>' : '<p>页面规格将在叙事批准后补齐。</p>') +
      (live && spec && !pageLock ? '<label>页面标题<input id="edit-title" value="' + esc(spec.copy.title) + '"></label><label>修改原因<input id="edit-reason" placeholder="说明这次修改"></label><button data-save="' + esc(page.page_id) + '">校验并保存标题</button>' : '') +
      (live && !narrativeLock ? '<label>核心结论<input id="edit-conclusion" value="' + esc(page.conclusion) + '"></label><label>叙事角色<select id="edit-role">' +
        ['setup', 'tension', 'proof', 'climax', 'resolution', 'action'].map(role => '<option' + (role === page.role ? ' selected' : '') + '>' + role + '</option>').join('') +
        '</select></label><label>预计秒数<input id="edit-seconds" type="number" min="1" value="' + page.seconds + '"></label><label>修改原因<input id="structure-reason" placeholder="说明结构调整原因"></label>' +
        '<div class="structure-actions"><button data-structure="edit-narrative-page">保存结论与角色</button><button data-structure="previous">前移一页</button><button data-structure="next">后移一页</button><button data-structure="remove-page">删除此页</button></div>' : '') +
      '</template>';
  }).join('');
  const state = JSON.stringify({ meta, pages: specs?.pages ?? [], narrative_pages: plan.pages }).replace(/</g, '\\u003c');
  return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>叙事鱼骨图</title>' +
    '<style>:root{--paper:#f6f1e8;--ink:#24323c;--accent:#c35c43;--rule:#d0c6b5;--scale:1}*{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at 10% 0,#fffaf0,transparent 65%),var(--paper);color:var(--ink);font:16px/1.6 Georgia,"Songti SC",serif}header,section.summary{padding:28px 5vw}header{border-bottom:1px solid var(--rule)}.eyebrow{font:11px/1.6 monospace;letter-spacing:.1em;color:#806650}h1{font-size:clamp(30px,4vw,54px);margin:8px 0;letter-spacing:-.04em}header p{max-width:70ch;margin:8px 0}nav{display:flex;gap:12px;flex-wrap:wrap;align-items:center;padding:16px 5vw;position:sticky;top:0;background:#f6f1e8f5;z-index:2;border-bottom:1px solid var(--rule)}button,select,input{font:inherit;border:1px solid var(--rule);border-radius:5px;background:#fffaf2;color:var(--ink);padding:8px 12px}button{cursor:pointer}button:hover,button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}.primary{background:var(--ink);color:#fff}.board{overflow:auto;padding:36px 5vw 44px}.fishbone{display:flex;width:max-content;gap:0;zoom:var(--scale)}.bone{display:grid;grid-template-rows:250px 62px 230px;width:300px;position:relative;padding:0 24px}.bone:before{content:"";position:absolute;left:0;right:0;top:280px;height:3px;background:var(--ink)}.content-branch{position:relative;border-top:3px solid var(--accent);padding:16px;background:#fffaf2}.content-branch:after{content:"";position:absolute;bottom:-31px;left:50%;height:31px;width:2px;background:var(--rule);transform:skewX(30deg)}h2{font-size:21px;line-height:1.35;margin:8px 0}.content-branch p{font-size:14px;margin:10px 0;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}.status{font:11px monospace;color:#715b46}.spine-node{z-index:1;align-self:center;justify-self:center;background:var(--paper);border:0;display:flex;gap:8px;align-items:center;padding:6px}.spine-node b{background:var(--ink);color:white;width:36px;height:36px;border-radius:50%;display:grid;place-items:center}.spine-node span{font:10px monospace}.layout-branch{padding-top:24px;position:relative}.layout-branch:before{content:"";position:absolute;top:0;left:50%;height:24px;width:2px;background:var(--rule);transform:skewX(-30deg)}.wireframe{margin:8px 0;display:flex;gap:4px;aspect-ratio:16/9;border:1px solid var(--rule);padding:6px;background:#eae2d3}.region{display:flex;flex-direction:column;min-width:0;padding:6px;border:1px solid #b8ae9b;background:#faf6ef;overflow:hidden}.region span{font:10px monospace}.region small{font-size:9px}.region-group{display:flex;gap:3px;flex:1}.wireframe p{font-size:12px}.issue{color:#a23222;font-size:12px}.summary{border-top:1px solid var(--rule)}#feedback{color:#9a3d25;max-width:600px}dialog{border:1px solid var(--rule);border-radius:10px;padding:28px;width:min(680px,94vw);max-height:85vh;background:#fffaf2;color:var(--ink)}dialog::backdrop{background:#24323c88}dialog pre{font:13px/1.7 monospace;white-space:pre-wrap;overflow-wrap:anywhere}dialog label{display:block;margin:16px 0}dialog input{width:100%}.close{float:right}small{font-size:12px}details{margin:12px 0}#detail{clear:both}@media(max-width:600px){header{padding:22px}nav{position:static;padding:12px 22px}.board{padding-left:22px}.bone{width:260px;padding:0 16px}.content-branch{padding:12px}.summary{padding:22px!important}}@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto}}</style></head><body>' +
    '<header><span class="eyebrow">PPT AGENT / NARRATIVE STUDIO</span><h1>先理清叙事，再落定每一页</h1><p>' + esc(plan.core_message) + '</p><p><b>' + esc(plan.framework) + '</b> · ' + esc(plan.rationale) + '</p><small>' + (live ? '本地受控评审：修改须通过服务器校验；批准按钮会记录你的明确决定。' : '离线评审快照：可查看与筛选，不会写入修改或审批。') + '</small></header>' +
    comparisons + '<nav><label>章节 <select id="section"><option value="">全部章节</option>' + plan.sections.map(s => '<option value="' + esc(s.section_id) + '">' + esc(s.title) + '</option>').join('') +
    '</select></label><label><input type="checkbox" id="risk"> 仅看页面问题</label><label>缩放 <input id="zoom" type="range" min="70" max="130" value="100"></label>' +
    (live ? '<button class="primary" id="approve">' + (pageLock ? '页面规格已锁定' : narrativeLock ? '批准整套页面规格' : '批准当前叙事') + '</button>' : '') +
    '<span id="feedback" role="status"></span></nav><div class="section-toggles" aria-label="章节折叠">' + plan.sections.map(s => '<button data-collapse="' + esc(s.section_id) + '" aria-expanded="true">' +
      esc(s.title) + ' · ' + plan.pages.filter(p => p.section_id === s.section_id).length + ' 页</button>').join('') + '</div><div class="board"><div class="fishbone">' + cards + '</div></div><section class="summary"><h2>整套诊断</h2><p>' +
    esc(diag.page_count) + ' 页 · ' + esc(diag.seconds) + ' 秒 · ' + (diag.ready ? '当前结构检查通过' : '仍需处理问题') + '</p><ul>' +
    diag.issues.map(issue => '<li class="issue">' + esc(issue) + '</li>').join('') + '</ul><details><summary>评审指纹</summary><pre>' + esc(JSON.stringify(meta, null, 2)) + '</pre></details></section>' +
    '<dialog id="drawer"><button class="close" id="close">关闭详情</button><div id="detail"></div></dialog>' + details +
    (live ? '<dialog id="confirmation" aria-labelledby="confirmation-title"><h2 id="confirmation-title">确认这次操作</h2><p id="confirmation-message"></p><button id="cancel-operation">取消操作</button> <button class="primary" id="confirm-operation">确认操作</button></dialog>' : '') +
    '<script>const state=' + state + ';const $=id=>document.getElementById(id);let selected=null;' +
    'function filter(){document.querySelectorAll(".bone").forEach(n=>{n.hidden=!!(($("section").value&&n.dataset.section!==$("section").value)||($("risk").checked&&n.dataset.risk!=="yes"));if(n.hidden)n.style.display="none";else n.style.display="grid"})}' +
    '$("section").onchange=filter;$("risk").onchange=filter;$("zoom").oninput=()=>document.documentElement.style.setProperty("--scale",$("zoom").value/100);$("close").onclick=()=>$("drawer").close();' +
    'document.querySelectorAll("[data-open]").forEach(b=>b.onclick=()=>{selected=b.dataset.open;$("detail").replaceChildren($("page-"+selected).content.cloneNode(true));$("drawer").showModal()});' +
    'document.querySelectorAll("[data-collapse]").forEach(b=>b.onclick=()=>{const collapsed=b.getAttribute("aria-expanded")==="true";b.setAttribute("aria-expanded",String(!collapsed));document.querySelectorAll(".bone").forEach(n=>{if(n.dataset.section===b.dataset.collapse)n.classList.toggle("collapsed",collapsed)})});' +
    (live ? 'async function send(body){const response=await fetch("/operation",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+window.__pptReviewToken},body:JSON.stringify(body)});const value=await response.json();if(!response.ok)throw Error(value.error||"操作失败");return value}' +
    'function ask(message){const dialog=$("confirmation");$("confirmation-message").textContent=message;dialog.returnValue="cancel";return new Promise(resolve=>{dialog.onclose=()=>resolve(dialog.returnValue==="confirm");dialog.showModal()})}' +
    '$("cancel-operation").onclick=()=>$("confirmation").close("cancel");$("confirm-operation").onclick=()=>$("confirmation").close("confirm");' +
    'async function structure(type,value,reason,page_id){return send({schema_version:1,type,value,reason,page_id,actor:"user",timestamp:new Date().toISOString(),before_hash:state.meta.plan_hash})}' +
    'document.querySelectorAll("[data-candidate]").forEach(b=>b.onclick=async()=>{try{if(!await ask("切换候选将替换当前未批准的叙事修改，旧稿会保留。继续？"))return;await structure("select-candidate",b.dataset.candidate,$("candidate-reason").value);location.reload()}catch(err){$("feedback").textContent=err.message}});' +
    'document.addEventListener("click",async e=>{const type=e.target.dataset.structure;if(!type)return;try{const pages=state.narrative_pages;const i=pages.findIndex(p=>p.page_id===selected);const reason=$("structure-reason").value;if(type==="previous"||type==="next"){const j=i+(type==="previous"?-1:1);if(j<0||j>=pages.length)throw Error("已经位于页序边界");const order=pages.map(p=>p.page_id);[order[i],order[j]]=[order[j],order[i]];await structure("reorder-pages",order,reason)}else if(type==="remove-page"){if(!await ask("确认删除当前页？必须保留必要叙事角色及必用模块。"))return;await structure(type,null,reason,selected)}else{await structure(type,{...pages[i],conclusion:$("edit-conclusion").value,role:$("edit-role").value,seconds:Number($("edit-seconds").value)},reason,selected)}location.reload()}catch(err){$("feedback").textContent=err.message;$("drawer").close()}});' +
    'document.addEventListener("click",async e=>{if(!e.target.dataset.save)return;try{const p=state.pages.find(p=>p.page_id===selected);await send({type:"edit-copy",schema_version:1,page_id:selected,before_hash:state.meta.page_specs_hash,actor:"user",timestamp:new Date().toISOString(),reason:$("edit-reason").value,value:{...p.copy,title:$("edit-title").value}});location.reload()}catch(err){$("feedback").textContent=err.message;$("drawer").close()}});' +
    '$("approve").onclick=async()=>{try{if(state.meta.pages_locked)return;if(!await ask(state.meta.narrative_locked?"确认批准整套页面内容与布局规格？":"确认批准当前叙事结构和页面顺序？"))return;await send({type:state.meta.narrative_locked?"approve-pages":"approve-narrative",before_hash:state.meta.narrative_locked?state.meta.page_specs_hash:state.meta.plan_hash});$("feedback").textContent="批准已记录；请返回任务继续。";$("approve").disabled=true}catch(err){$("feedback").textContent=err.message}};' : '') +
    '</script><style>.grammar-stack{flex-direction:column}.grammar-comparison{display:grid;grid-template-columns:1fr 1fr}.grammar-evidence-led,.grammar-visual-led{flex-direction:column}.grammar-stack .region-group{flex-direction:column}.bone .region{flex-basis:0}.candidates{padding:24px 5vw;border-bottom:1px solid var(--rule)}.candidate-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr));gap:16px}.candidate{border:1px solid var(--rule);padding:18px;background:#fffaf2;overflow-wrap:anywhere}.candidate h3{margin:6px 0}.candidates>label{display:block;margin-top:16px}.section-toggles{display:flex;flex-wrap:wrap;gap:8px;padding:16px 5vw 0}.bone.collapsed{width:100px;padding:0 8px}.bone.collapsed .content-branch,.bone.collapsed .layout-branch{visibility:hidden}.bone.collapsed .spine-node span{display:none}.fishbone:not(:has(.bone:not(.collapsed):not([hidden]))) .bone{grid-template-rows:0 62px 0}.fishbone:not(:has(.bone:not(.collapsed):not([hidden]))) .bone:before{top:30px}.structure-actions{display:flex;flex-wrap:wrap;gap:8px}button:disabled{opacity:.5;cursor:not-allowed}.candidates input{max-width:100%}</style></body></html>';
}

export async function buildNarrativeReview(workspace, runId) {
  const root = await runDirectory(workspace, runId);
  const html = await renderNarrative(workspace, runId);
  await writeText(root, 'narrative/narrative-review.html', html);
  return { html: path.join(root, 'narrative/narrative-review.html') };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildNarrativeReview(process.argv[2], process.argv[3]).then(x=>process.stdout.write(JSON.stringify(x)+'\n')).catch(e=>{process.stderr.write(JSON.stringify({error:failureCode(e)})+'\n');process.exitCode=1});
}
