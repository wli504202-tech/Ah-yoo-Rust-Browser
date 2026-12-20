'use strict';
// Extensions (Rust bata). Honest scope: Tauri system WebView has NO Chromium
// chrome.* extension APIs. Import (.zip/.crx/folder, picker + drag-drop,
// success/failure always toasted), manager with ID/description, toolbar
// icons, popup HTML opened at its own size in a glass window, content
// scripts injected best-effort via page_eval. MV3 background/service-worker
// features (AdGuard blocking, Immersive Translate Alt+A) cannot truly run.
let extensions = [];
function extName(m) { return (m.name || '未命名擴充').replace(/^__MSG_.*__$/, m.short_name || '擴充功能'); }
function extPopupPath(m) { return m.action?.default_popup || m.browser_action?.default_popup || m.page_action?.default_popup || ''; }
function extIconPath(m) {
  const icons = m.icons || m.action?.default_icon || {};
  if (typeof icons === 'string') return icons;
  const sizes = Object.keys(icons).map(Number).sort((a, b) => b - a);
  return sizes.length ? icons[sizes[0]] : '';
}
async function refreshExtBar() {
  try {
    const list = await invoke('ext_list');
    extensions = list.map(e => ({ ...e, m: JSON.parse(e.manifest) }));
    for (const e of extensions) { // resolve __MSG_x__ via _locales
      const resolve = async val => {
        const mm = /^__MSG_(.+)__$/.exec(val || '');
        if (!mm) return val;
        for (const loc of [e.m.default_locale, 'en', 'zh_TW', 'zh_CN'].filter(Boolean)) {
          try {
            const b64 = await invoke('ext_read_b64', { id: e.id, rel: `_locales/${loc}/messages.json` });
            const msgs = JSON.parse(decodeURIComponent(escape(atob(b64))));
            if (msgs[mm[1]]?.message) return msgs[mm[1]].message;
          } catch {}
        }
        return val;
      };
      e.m.name = await resolve(e.m.name);
      e.m.description = await resolve(e.m.description);
    }
  } catch { extensions = []; }
  const bar = $('extbar');
  bar.innerHTML = '';
  for (const e of extensions) {
    const btn = document.createElement('button');
    btn.className = 'extbtn'; btn.title = extName(e.m);
    btn.innerHTML = '<span style="font-weight:800">E</span>';
    btn.onclick = () => openExtPopup(e);
    bar.appendChild(btn);
    const ip = extIconPath(e.m);
    if (ip) invoke('ext_read_b64', { id: e.id, rel: ip }).then(b64 => {
      const ext = ip.split('.').pop().toLowerCase();
      btn.innerHTML = `<img src="data:image/${ext === 'svg' ? 'svg+xml' : ext};base64,${b64}">`;
    }).catch(() => {});
  }
}
async function openExtPopup(e) {
  const popup = extPopupPath(e.m);
  const p = $('panel'); p.style.display = 'block'; invoke('page_hide').catch(() => {});
  if (!popup) {
    p.innerHTML = `<button style="float:right" onclick="closePanel()">✕</button><h2>${esc(extName(e.m))}</h2>
     <p class="mut">這個擴充沒有宣告 popup（manifest 無 default_popup）。ID 只在擴充管理頁顯示。</p>`;
    return;
  }
  try {
    const b64 = await invoke('ext_read_b64', { id: e.id, rel: popup });
    const html = decodeURIComponent(escape(atob(b64)));
    // inline same-folder css/js best-effort
    const inlined = await inlineExtAssets(e, popup, html);
    p.style.inset = '90px auto auto auto'; p.style.right = '18px'; p.style.width = 'min(420px,92vw)';
    p.innerHTML = `<div class="row"><b>${esc(extName(e.m))}</b><span style="flex:1"></span>
      <button onclick="closePanel();resetPanelSize()">✕</button></div>
      <iframe id="extFrame" style="width:100%;height:480px;border:0;background:#fff;border-radius:12px"></iframe>
      <p class="mut">popup 以擴充自家 HTML 渲染。Rust bata 無 chrome.* API，popup 內需要 chrome.* 的功能會失敗（誠實限制，不是假裝成功）。</p>`;
    $('extFrame').srcdoc = inlined;
  } catch (err) {
    p.innerHTML = `<button style="float:right" onclick="closePanel();resetPanelSize()">✕</button>
     <h2>${esc(extName(e.m))}</h2><p>popup 開啟失敗：${esc(String(err))}</p>`;
  }
}
function resetPanelSize() { const p = $('panel'); p.style.inset = ''; p.style.right = ''; p.style.width = ''; }
async function inlineExtAssets(e, popupPath, html) {
  const dir = popupPath.includes('/') ? popupPath.slice(0, popupPath.lastIndexOf('/') + 1) : '';
  const refs = [...html.matchAll(/(?:src|href)="([^"#]+)"/g)].map(m => m[1])
    .filter(u => !/^(https?:|data:|chrome)/.test(u));
  for (const ref of refs.slice(0, 24)) {
    try {
      const rel = (dir + ref).replace(/^\.\//, '');
      const b64 = await invoke('ext_read_b64', { id: e.id, rel });
      const text = decodeURIComponent(escape(atob(b64)));
      if (ref.endsWith('.css')) html = html.replace(new RegExp(`<link[^>]*href="${ref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*>`), `<style>${text}</style>`);
      else if (ref.endsWith('.js')) html = html.replace(new RegExp(`<script[^>]*src="${ref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*></script>`), `<script>${text.replace(/<\/script>/g, '<\\/script>')}<\/script>`);
    } catch {}
  }
  return html;
}
async function injectContentScripts() {
  for (const e of extensions) {
    for (const cs of e.m.content_scripts || []) {
      for (const jsPath of cs.js || []) {
        try {
          const b64 = await invoke('ext_read_b64', { id: e.id, rel: jsPath });
          const code = decodeURIComponent(escape(atob(b64)));
          await invoke('page_eval', { js: code });
        } catch (err) {
          console.warn('content script 注入失敗', extName(e.m), jsPath, err);
        }
      }
    }
  }
}
async function extImportPath(path) {
  try {
    const info = await invoke('ext_install_path', { path });
    const m = JSON.parse(info.manifest);
    await refreshExtBar();
    toast(`擴充匯入成功：${extName(m)} v${m.version || ''}（ID ${info.id}）`, 6000);
    if (tabs[cur].page === 'extensions') renderInternal('extensions');
    return info;
  } catch (e) {
    toast('擴充匯入失敗：' + e, 7000);
    throw e;
  }
}
async function extImportFile(file) {
  try {
    const buf = new Uint8Array(await file.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 32768) bin += String.fromCharCode(...buf.subarray(i, i + 32768));
    const info = await invoke('ext_install_b64', { dataB64: btoa(bin) });
    const m = JSON.parse(info.manifest);
    await refreshExtBar();
    toast(`擴充匯入成功：${extName(m)} v${m.version || ''}（ID ${info.id}）`, 6000);
    if (tabs[cur].page === 'extensions') renderInternal('extensions');
  } catch (e) { toast('擴充匯入失敗：' + e, 7000); }
}
function renderExtensions(el) {
  el.innerHTML = `<h2>擴充功能</h2>
   <p class="mut">支援資料夾 / .zip / .crx，選擇器或直接拖進視窗都可以；成功失敗都會跳提示講原因，絕不默默跳過。
   誠實限制：Tauri 系統 WebView 沒有 Chromium 的 chrome.* 擴充 API，所以 AdGuard 擋廣告、沉浸式翻譯 Alt+A 這類
   MV3 背景功能在 Rust bata 不能真跑；popup HTML 會以自家大小渲染、content script 盡力注入。完整擴充功能請用 Electron 版。</p>
   <div class="row"><button class="gold" onclick="pickExtFile()">匯入擴充檔案（.zip/.crx）</button>
   <button onclick="pickExtFolder()">匯入擴充資料夾（輸入路徑）</button></div>
   <div id="extList" style="margin-top:14px"><p class="mut">載入中…</p></div>`;
  refreshExtBar().then(() => {
    const box = $('extList'); if (!box) return;
    box.innerHTML = extensions.map(e => `<div class="card row">
      <div style="flex:1"><b>${esc(extName(e.m))}</b> <span class="pill">v${esc(e.m.version || '?')}</span>
      <span class="pill">MV${e.m.manifest_version || '?'}</span>
      <div class="mut">${esc(e.m.description || '')}</div>
      <div class="mut">ID：${esc(e.id)} · popup：${esc(extPopupPath(e.m) || '無')} ·
      權限：${esc((e.m.permissions || []).join(', ') || '無')}</div></div>
      <button onclick="openExtPopup(extensions.find(x=>x.id==='${e.id}'))">開 popup</button>
      <button class="danger" onclick="removeExt('${e.id}')">移除</button></div>`).join('') ||
      '<p class="mut">尚無擴充功能，匯入 .zip/.crx/資料夾試試。</p>';
  });
}
function pickExtFile() {
  const pick = $('filePick');
  pick.accept = '.zip,.crx';
  pick.onchange = () => { if (pick.files[0]) extImportFile(pick.files[0]); pick.value = ''; };
  pick.click();
}
function pickExtFolder() {
  const path = prompt('輸入擴充資料夾完整路徑（裡面要有 manifest.json）：');
  if (path) extImportPath(path.trim());
}
async function removeExt(id) {
  if (!confirm('確定移除這個擴充功能？')) return;
  try {
    await invoke('ext_remove', { id });
    await refreshExtBar();
    toast('擴充已移除');
    renderInternal('extensions');
  } catch (e) { toast('移除失敗: ' + e); }
}
document.addEventListener('DOMContentLoaded', refreshExtBar);
