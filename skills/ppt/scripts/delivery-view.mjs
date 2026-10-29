const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function deliveryHtml(title, pages, files) {
  return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;; img-src &apos;self&apos;; style-src &apos;self&apos;; script-src &apos;self&apos;; base-uri &apos;none&apos;; form-action &apos;none&apos;">' +
    '<title>' + esc(title) + '</title><link rel="stylesheet" href="preview.css"><script src="preview.js" defer></script></head>' +
    '<body data-mode="gallery"><header><p class="eyebrow">PPT AGENT / DELIVERY</p><h1>' + esc(title) + '</h1>' +
    '<p>可编辑 PPTX 的真实 LibreOffice 渲染，不是最高画质图片替代预览。未做 Microsoft PowerPoint 实机验证。</p>' +
    '<p>此离线页面仅供浏览，不授予验收或发布批准。</p><div class="downloads">' + files.map(f => '<a href="' + esc(encodeURI(f.path)) + '">' + esc(f.label) + '</a>').join(' ') +
    '</div></header><nav aria-label="预览控制"><button data-mode="gallery">画廊 G</button><button data-mode="scroll">长页 S</button>' +
    '<button data-mode="present">演示 P</button><button id="previous" aria-label="上一页">上一页</button><button id="next" aria-label="下一页">下一页</button>' +
    '<button id="notes" aria-pressed="false">讲稿 N</button><button id="fullscreen">全屏 F</button><span id="position" role="status" aria-live="polite"></span></nav>' +
    '<main aria-label="幻灯片列表">' + pages.map((p, i) => '<article data-page="' + i + '"' + (i === 0 ? ' class="active"' : '') + '>' +
      '<button class="slide" data-select="' + i + '" aria-label="演示第 ' + (i + 1) + ' 页：' + esc(p.title) + '">' +
      '<img src="' + esc(p.preview) + '" alt="' + esc(p.title) + '" width="1920" height="1080"></button>' +
      '<h2>' + (i + 1) + '. ' + esc(p.title) + '</h2><p class="page-meta">' + esc(p.page_id) + ' · ' + esc(p.seconds ?? '未指定') + ' 秒</p>' +
      '<pre class="notes" hidden>' + esc(p.notes || '此页无讲稿') + '</pre></article>').join('') +
    '</main><footer>快捷键：G 画廊 / S 长页 / P 演示 / ← → 翻页 / N 讲稿 / F 全屏 / Esc 退出演示。技术验证见交付清单。</footer></body></html>';
}

export const previewCss = `:root{color-scheme:light;--paper:#f7f3eb;--ink:#20303a;--accent:#a34227;--rule:#c7bbaa}
*{box-sizing:border-box}body{margin:0;background:linear-gradient(135deg,#fffaf2,var(--paper));color:var(--ink);font:17px/1.65 'PingFang SC','Noto Sans CJK SC',sans-serif}
header,footer{max-width:1440px;margin:auto;padding:32px 24px}header{border-top:5px solid var(--accent)}h1{font:clamp(28px,4vw,48px)/1.25 'Songti SC',Georgia,serif;overflow-wrap:anywhere}h2{font-size:20px;overflow-wrap:anywhere}
.eyebrow{font:12px ui-monospace,monospace;letter-spacing:.12em;color:var(--accent)}a{color:var(--accent)}.downloads{display:flex;flex-wrap:wrap;gap:20px}
nav{position:sticky;top:0;z-index:3;display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:12px 24px;background:#f7f3ebf5;border-block:1px solid var(--rule)}
button{font:inherit;color:inherit;background:#fffaf2;border:1px solid var(--rule);padding:7px 12px;cursor:pointer}button:focus-visible,a:focus-visible{outline:3px solid var(--accent);outline-offset:3px}button[aria-pressed=true]{background:var(--ink);color:var(--paper)}
main{max-width:1440px;margin:auto;padding:28px 24px;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(420px,100%),1fr));gap:28px}article{min-width:0}.slide{display:block;padding:0;width:100%;border:1px solid var(--rule)}img{display:block;width:100%;height:auto}.page-meta{font-size:13px}.notes{white-space:pre-wrap;overflow-wrap:anywhere;font-family:inherit;font-size:16px;line-height:1.7;background:#fffaf2;border-left:3px solid var(--accent);padding:16px}
body[data-mode=scroll] main{display:block;max-width:1100px}body[data-mode=scroll] article{margin-bottom:48px}body[data-mode=present] header,body[data-mode=present] footer{display:none}body[data-mode=present] main{display:block;max-width:1600px;padding:12px}body[data-mode=present] article:not(.active){display:none}body[data-mode=present] img{max-height:calc(100dvh - 160px);object-fit:contain}body[data-mode=present] h2{font-size:16px;margin:4px 0}
@media(max-width:600px){header,footer{padding:24px 16px}main{padding:20px 16px}nav{padding:8px}button{font-size:14px}body[data-mode=present] img{max-height:65dvh}}
@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important;animation:none!important;transition:none!important}}
`;

export const previewJs = `'use strict';
(() => {
  const pages = Array.from(document.querySelectorAll('article[data-page]'));
  let index = 0;
  const status = document.getElementById('position');
  function select(next) {
    index = Math.max(0, Math.min(pages.length - 1, next));
    pages.forEach((page, i) => page.classList.toggle('active', i === index));
    status.textContent = (index + 1) + ' / ' + pages.length;
    document.getElementById('previous').disabled = index === 0;
    document.getElementById('next').disabled = index === pages.length - 1;
  }
  function mode(value) {
    document.body.dataset.mode = value;
    document.querySelectorAll('button[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === value)));
  }
  document.querySelectorAll('button[data-mode]').forEach(b => b.addEventListener('click', () => mode(b.dataset.mode)));
  document.querySelectorAll('button[data-select]').forEach(b => b.addEventListener('click', () => { select(Number(b.dataset.select)); mode('present'); }));
  document.getElementById('previous').addEventListener('click', () => select(index - 1));
  document.getElementById('next').addEventListener('click', () => select(index + 1));
  document.getElementById('notes').addEventListener('click', event => {
    const show = event.currentTarget.getAttribute('aria-pressed') !== 'true';
    event.currentTarget.setAttribute('aria-pressed', String(show));
    document.querySelectorAll('.notes').forEach(n => { n.hidden = !show; });
  });
  document.getElementById('fullscreen').addEventListener('click', async () => {
    try { if (document.fullscreenElement) await document.exitFullscreen();
      else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
      else status.textContent = '当前浏览器不支持全屏';
    } catch { status.textContent = '当前浏览器未允许全屏'; }
  });
  document.addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable) return;
    const k = e.key.toLowerCase();
    if (k === 'arrowright' || k === 'arrowleft') { e.preventDefault(); select(index + (k === 'arrowright' ? 1 : -1)); }
    else if (k === 'g') mode('gallery'); else if (k === 's') mode('scroll'); else if (k === 'p') mode('present');
    else if (k === 'n') document.getElementById('notes').click(); else if (k === 'f') document.getElementById('fullscreen').click();
    else if (k === 'escape') mode('gallery');
  });
  mode('gallery'); select(0);
})();
`;
