'use strict';
// File viewer (Rust bata): drag in -> new tab with path/size/mtime.
// PDF/docx/pptx/xlsx/CSV/image/media/code/Markdown/folder/zip/hex.
// HTML three-pane: file tree | code | preview (same-folder css/js run).
// .zip/.crx/manifest folder auto-switch to extension import.
async function unzipEntries(buf) {
  const dv = new DataView(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= 0; i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('不是有效的 zip');
  const count = dv.getUint16(eocd + 10, true);
  let off = dv.getUint32(eocd + 16, true);
  const entries = [];
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(off, true) !== 0x02014b50) break;
    const method = dv.getUint16(off + 10, true);
    const compSize = dv.getUint32(off + 20, true);
    const nameLen = dv.getUint16(off + 28, true);
    const extraLen = dv.getUint16(off + 30, true);
    const commentLen = dv.getUint16(off + 32, true);
    const localOff = dv.getUint32(off + 42, true);
    const name = dec.decode(new Uint8Array(buf, off + 46, nameLen));
    entries.push({ name, method, compSize, localOff });
    off += 46 + nameLen + extraLen + commentLen;
  }
  async function read(entry) {
    const lNameLen = dv.getUint16(entry.localOff + 26, true);
    const lExtraLen = dv.getUint16(entry.localOff + 28, true);
    const start = entry.localOff + 30 + lNameLen + lExtraLen;
    const comp = new Uint8Array(buf, start, entry.compSize);
    if (entry.method === 0) return comp.slice().buffer;
    if (entry.method === 8) {
      const stream = new Blob([comp]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return await new Response(stream).arrayBuffer();
    }
    throw new Error('不支援的壓縮方法 ' + entry.method);
  }
  return { entries, read };
}
const xmlText = (xml, tag) => [...xml.matchAll(new RegExp(`<${tag}[^>]*>([^<]*)</${tag}>`, 'g'))].map(m => m[1]);
function highlight(code) {
  // single-pass so inserted span tags are never re-matched
  return esc(code).replace(
    /(\/\/[^\n]*|#[^\n]*)|(&quot;[^&]*?&quot;|'[^'\n]*')|\b(function|return|const|let|var|if|else|for|while|class|import|from|def|print|fn|pub|struct|impl|async|await|new)\b|\b(\d+\.?\d*)\b/g,
    (m, com, str, kw, num) => com ? `<span class="com">${com}</span>`
      : str ? `<span class="str">${str}</span>`
      : kw ? `<span class="kw">${kw}</span>`
      : `<span class="num">${num}</span>`);
}
function mdToHtml(md) {
  return md.split('\n').map(line => {
    if (/^### /.test(line)) return `<h3>${esc(line.slice(4))}</h3>`;
    if (/^## /.test(line)) return `<h2 style="font-size:22px">${esc(line.slice(3))}</h2>`;
    if (/^# /.test(line)) return `<h2>${esc(line.slice(2))}</h2>`;
    if (/^[-*] /.test(line)) return `<div>• ${esc(line.slice(2))}</div>`;
    if (/^```/.test(line)) return '';
    return line.trim() ? `<p style="line-height:1.8">${esc(line).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')}</p>` : '<br>';
  }).join('');
}
function fileTabTitle(name) { return name; }
async function showFile(name, buf, meta) {
  tabs.push({ title: fileTabTitle(name), url: 'ahyoo://files', kind: 'internal', page: 'fileview' });
  cur = tabs.length - 1;
  invoke('page_hide').catch(() => {});
  render();
  const el = $('internal');
  const ext = (name.split('.').pop() || '').toLowerCase();
  const head = `<h2>${esc(name)}</h2><p class="mut">${meta || ''} · ${(buf.byteLength / 1024).toFixed(1)} KB</p>`;
  const text = () => new TextDecoder().decode(buf);
  try {
    if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp'].includes(ext)) {
      const url = URL.createObjectURL(new Blob([buf]));
      el.innerHTML = head + `<img src="${url}" style="max-width:100%;border-radius:14px">`;
    } else if (['mp3', 'ogg', 'm4a', 'wav', 'flac'].includes(ext)) {
      el.innerHTML = head + `<audio controls autoplay src="${URL.createObjectURL(new Blob([buf]))}" style="width:100%"></audio>`;
    } else if (['mp4', 'webm', 'mov'].includes(ext)) {
      el.innerHTML = head + `<video controls autoplay src="${URL.createObjectURL(new Blob([buf]))}" style="max-width:100%;border-radius:14px"></video>`;
    } else if (ext === 'pdf') {
      el.innerHTML = head + `<iframe src="${URL.createObjectURL(new Blob([buf], { type: 'application/pdf' }))}" style="width:100%;height:76vh;border:0;border-radius:14px;background:#fff"></iframe>`;
    } else if (ext === 'docx') {
      const { entries, read } = await unzipEntries(buf);
      const doc = entries.find(e => e.name === 'word/document.xml');
      if (!doc) throw new Error('docx 裡找不到 word/document.xml');
      const xml = new TextDecoder().decode(await read(doc));
      const paras = xml.split(/<w:p[ >]/).map(p => xmlText(p, 'w:t').join('')).filter(Boolean);
      el.innerHTML = head + `<div class="card">${paras.map(p => `<p style="line-height:1.9">${esc(p)}</p>`).join('')}</div>`;
    } else if (ext === 'pptx') {
      const { entries, read } = await unzipEntries(buf);
      const slides = entries.filter(e => /^ppt\/slides\/slide\d+\.xml$/.test(e.name))
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      let html = head;
      for (let i = 0; i < slides.length; i++) {
        const xml = new TextDecoder().decode(await read(slides[i]));
        html += `<div class="card"><b>投影片 ${i + 1}</b>${xmlText(xml, 'a:t').map(t => `<p style="line-height:1.8">${esc(t)}</p>`).join('')}</div>`;
      }
      el.innerHTML = html || head + '<p class="mut">沒有投影片</p>';
    } else if (ext === 'xlsx') {
      const { entries, read } = await unzipEntries(buf);
      const sharedEntry = entries.find(e => e.name === 'xl/sharedStrings.xml');
      const shared = sharedEntry ? xmlText(new TextDecoder().decode(await read(sharedEntry)), 't') : [];
      const sheet = entries.find(e => /^xl\/worksheets\/sheet\d+\.xml$/.test(e.name));
      if (!sheet) throw new Error('xlsx 裡找不到工作表');
      const xml = new TextDecoder().decode(await read(sheet));
      const rows = [...xml.matchAll(/<row[^>]*>(.*?)<\/row>/gs)].map(r =>
        [...r[1].matchAll(/<c([^>]*)>(?:<v>([^<]*)<\/v>)?/g)].map(c =>
          c[1].includes('t="s"') ? (shared[+c[2]] || '') : (c[2] || '')));
      el.innerHTML = head + `<div style="overflow:auto"><table class="tbl">${rows.map(r =>
        `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table></div>`;
    } else if (ext === 'csv' || ext === 'tsv') {
      const sep = ext === 'tsv' ? '\t' : ',';
      const rows = text().split(/\r?\n/).filter(Boolean).map(r => r.split(sep));
      el.innerHTML = head + `<div style="overflow:auto"><table class="tbl">${rows.map(r =>
        `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table></div>`;
    } else if (ext === 'zip') {
      const { entries } = await unzipEntries(buf);
      // extension zip? auto-switch to import
      if (entries.some(e => /(^|\/)manifest\.json$/.test(e.name))) {
        el.innerHTML = head + '<p>偵測到擴充功能 zip，自動切換匯入…</p>';
        const u8 = new Uint8Array(buf); let bin = '';
        for (let i = 0; i < u8.length; i += 32768) bin += String.fromCharCode(...u8.subarray(i, i + 32768));
        const info = await invoke('ext_install_b64', { dataB64: btoa(bin) });
        await refreshExtBar();
        el.innerHTML = head + `<div class="card">已自動匯入擴充功能（ID ${esc(info.id)}）。<button onclick="openInternal('extensions')">開擴充管理</button></div>`;
        toast('擴充 zip 已自動匯入');
        return;
      }
      el.innerHTML = head + `<div class="card"><b>zip 內容（${entries.length} 項）</b>${entries.map(e =>
        `<div class="mut">${esc(e.name)} · ${(e.compSize / 1024).toFixed(1)} KB</div>`).join('')}</div>`;
    } else if (ext === 'md') {
      el.innerHTML = head + `<div class="card">${mdToHtml(text())}</div>`;
    } else if (['html', 'htm'].includes(ext)) {
      await showHtmlThreePane(el, head, name, text(), meta);
    } else if (['js', 'ts', 'css', 'json', 'py', 'rs', 'java', 'c', 'cpp', 'sh', 'txt', 'xml', 'yml', 'yaml', 'toml', 'ini', 'log'].includes(ext)) {
      const code = text();
      el.innerHTML = head + (ext === 'py' ? '<p class="mut">Python 檔案：瀏覽器不能直接執行，顯示程式碼（誠實說明）。</p>' : '') +
        `<pre class="code">${code.split('\n').map((l, i) => `<span class="mut">${String(i + 1).padStart(4)}</span> ${highlight(l)}`).join('\n')}</pre>`;
    } else {
      const u8 = new Uint8Array(buf.slice(0, 4096));
      const hex = [...u8].map((b, i) => (i % 16 === 0 ? '\n' + i.toString(16).padStart(8, '0') + '  ' : '') + b.toString(16).padStart(2, '0') + ' ').join('');
      el.innerHTML = head + `<p class="mut">二進位檔案：只顯示 hex 預覽，不執行。</p><pre class="code">${esc(hex)}</pre>`;
    }
  } catch (e) {
    el.innerHTML = head + `<div class="card">檔案檢視失敗：${esc(e.message || String(e))}</div>`;
    toast('檔案檢視失敗: ' + (e.message || e));
  }
}
async function showHtmlThreePane(el, head, name, code, meta) {
  // same-folder css/js inlined so the whole set really runs together
  let preview = code;
  const dirPath = window._fileDir || '';
  let treeHtml = `<div class="mut">${esc(name)}</div>`;
  if (dirPath) {
    try {
      const items = await invoke('fs_list', { path: dirPath });
      treeHtml = items.map(i => `<div class="mut" style="cursor:pointer" onclick="handleDroppedPath('${esc(i.path)}')">${i.is_dir ? '📁' : '·'} ${esc(i.name)}</div>`).join('');
      for (const ref of [...code.matchAll(/(?:src|href)="([^"#]+)"/g)].map(m => m[1]).filter(u => !/^(https?:|data:)/.test(u))) {
        try {
          const b64 = await invoke('fs_read_b64', { path: dirPath + '/' + ref });
          const txt = decodeURIComponent(escape(atob(b64)));
          if (ref.endsWith('.css')) preview = preview.replace(new RegExp(`<link[^>]*href="${ref}"[^>]*>`), `<style>${txt}</style>`);
          else if (ref.endsWith('.js')) preview = preview.replace(new RegExp(`<script[^>]*src="${ref}"[^>]*></script>`), `<script>${txt.replace(/<\/script>/g, '<\\/script>')}<\/script>`);
        } catch {}
      }
    } catch {}
  }
  el.innerHTML = head + `<div style="display:grid;grid-template-columns:210px 1fr 1fr;gap:12px;height:74vh">
    <div class="card" style="overflow:auto"><b>檔案樹</b>${treeHtml}</div>
    <pre class="code" style="overflow:auto;margin:0">${highlight(code)}</pre>
    <iframe id="htmlPreview" style="width:100%;height:100%;border:1px solid #7c3aed55;border-radius:12px;background:#fff"></iframe></div>
    <p class="mut">右側預覽整份一起執行（同資料夾 CSS/JS 已內嵌）。</p>`;
  $('htmlPreview').srcdoc = preview;
}
async function handleDroppedPath(path) {
  try {
    const info = await invoke('fs_info', { path });
    if (info.is_dir) {
      const items = await invoke('fs_list', { path });
      if (items.some(i => i.name === 'manifest.json')) {
        toast('偵測到擴充資料夾，自動切換匯入…');
        await extImportPath(path);
        openInternal('extensions');
        return;
      }
      tabs.push({ title: info.name, url: 'ahyoo://files', kind: 'internal', page: 'fileview' });
      cur = tabs.length - 1; invoke('page_hide').catch(() => {}); render();
      $('internal').innerHTML = `<h2>${esc(info.name)}</h2><p class="mut">${esc(path)} · 資料夾 ${items.length} 項</p>
       <div class="card">${items.map(i => `<div class="row" style="cursor:pointer" onclick="handleDroppedPath('${esc(i.path)}')">
        <span>${i.is_dir ? '資料夾' : '檔案'}</span><span style="flex:1">${esc(i.name)}</span>
        <span class="mut">${i.is_dir ? '' : (i.size / 1024).toFixed(1) + ' KB'} · ${new Date(i.modified_ms).toLocaleString('zh-TW')}</span></div>`).join('')}</div>`;
      return;
    }
    if (/\.(crx)$/i.test(path)) { await extImportPath(path); openInternal('extensions'); return; }
    window._fileDir = path.slice(0, Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')));
    const b64 = await invoke('fs_read_b64', { path });
    const bin = atob(b64); const buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    await showFile(info.name, buf.buffer,
      `${esc(path)} · 修改 ${new Date(info.modified_ms).toLocaleString('zh-TW')}`);
  } catch (e) { toast('開啟檔案失敗: ' + e, 6000); }
}
async function handleDroppedFile(file) {
  if (/\.(crx)$/i.test(file.name)) { extImportFile(file); return; }
  window._fileDir = '';
  const buf = await file.arrayBuffer();
  await showFile(file.name, buf, `拖入檔案 · 修改 ${new Date(file.lastModified).toLocaleString('zh-TW')}`);
}
function renderFiles(el) {
  el.innerHTML = `<h2>檔案檢視</h2><p class="mut">把檔案拖進視窗開新分頁顯示（學 Chrome/Edge）：
   PDF、Word、PPT、Excel/CSV、圖片、影音、程式碼、Markdown；HTML 三欄預覽整份執行；
   .zip/.crx/擴充資料夾自動切換匯入，一般 zip 顯示內容清單。</p>
   <div class="row"><button class="gold" onclick="pickAnyFile()">選擇檔案開啟</button>
   <button onclick="pickFolderPath()">輸入資料夾路徑開啟</button></div>`;
}
function pickAnyFile() {
  const pick = $('filePick'); pick.accept = '';
  pick.onchange = () => { if (pick.files[0]) handleDroppedFile(pick.files[0]); pick.value = ''; };
  pick.click();
}
function pickFolderPath() {
  const p = prompt('輸入資料夾或檔案完整路徑：');
  if (p) handleDroppedPath(p.trim());
}
