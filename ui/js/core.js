'use strict';
const invoke = window.__TAURI__?.core.invoke || (async (c, a) => { throw new Error('Tauri 不可用: ' + c); });
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const VERSION = 'v0.3.4-[bata]';
let toastTimer;
function toast(msg, ms = 4200) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}
function winCtl(a) { try { window.__TAURI__.window.getCurrentWindow()[a](); } catch (e) { toast('視窗控制失敗: ' + e); } }

// ---------- state ----------
let tabs = [{ title: '起始頁', url: '', kind: 'home' }], cur = 0;
let historyList = JSON.parse(localStorage.hist || '[]');
let bookmarks = JSON.parse(localStorage.bm || '[{"t":"官網","u":"https://ahyoo-gamer-v3.pages.dev/"},{"t":"YouTube","u":"https://www.youtube.com/"},{"t":"GitHub","u":"https://github.com/wli504202-tech"}]');
let engine = localStorage.engine || 'google';
let downloads = JSON.parse(localStorage.dl || '[]');
let sitePerms = JSON.parse(localStorage.sitePerms || '{}'); // origin -> {popups,notifications,location,camera,microphone,cookies,javascript,images,sound,autoplay}
const engines = {
  google: 'https://www.google.com/search?q=', bing: 'https://www.bing.com/search?q=',
  duckduckgo: 'https://duckduckgo.com/?q=', youtube: 'https://www.youtube.com/results?search_query=',
  bilibili: 'https://search.bilibili.com/all?keyword=',
};
const AI_SITES = [
  ['Gemini', 'gemini.svg', 'https://gemini.google.com', '#38bdf8'],
  ['ChatGPT', 'chatgpt.png', 'https://chatgpt.com', '#34d399'],
  ['Claude', 'claude.svg', 'https://claude.ai', '#fb923c'],
  ['Grok', 'grok.png', 'https://grok.com', '#e5e7eb'],
  ['DeepSeek', 'deepseek.svg', 'https://chat.deepseek.com', '#60a5fa'],
  ['Perplexity', 'perplexity.svg', 'https://www.perplexity.ai', '#2dd4bf'],
  ['Copilot', 'copilot.png', 'https://copilot.microsoft.com', '#a78bfa'],
  ['Qwen', 'qwen.svg', 'https://chat.qwen.ai', '#f472b6'],
];
function currentProxy() { return localStorage.vpnProxy || ''; }

function bounds() {
  const r = $('view').getBoundingClientRect();
  invoke('page_bounds', { x: r.x, y: r.y, w: r.width, h: r.height }).catch(() => {});
}
function render() {
  $('tabs').innerHTML = tabs.map((t, i) =>
    `<div class="tab ${i == cur ? 'on' : ''}" title="${esc(t.title)}" onclick="switchTab(${i})"><span>${esc(t.title.slice(0, 10))}${t.title.length > 10 ? '…' : ''}</span><b onclick="event.stopPropagation();closeTab(${i})">✕</b></div>`).join('');
  const t = tabs[cur], home = t.kind === 'home';
  $('home').style.display = home ? 'flex' : 'none';
  $('internal').style.display = t.kind === 'internal' ? 'block' : 'none';
  $('bookmarks').style.display = home ? 'flex' : 'none'; // 書籤列只有初始/新分頁
  $('view').style.height = home ? 'calc(100vh - 126px)' : 'calc(100vh - 92px)';
  $('addr').value = t.url || '';
  $('star').textContent = bookmarks.some(b => b.u === t.url) ? '★' : '☆';
  $('bookmarks').innerHTML = bookmarks.map(b => `<a onclick="openUrl('${esc(b.u)}')">${esc(b.t)}</a>`).join('');
  $('hist').innerHTML = historyList.slice(-20).reverse().map(u => `<a title="${esc(u)}" onclick="openUrl('${esc(u)}')">${esc(u.slice(0, 36))}</a>`).join('') || '<a>（尚無）</a>';
  $('bms').innerHTML = bookmarks.map(b => `<a onclick="openUrl('${esc(b.u)}')">${esc(b.t)}</a>`).join('');
  requestAnimationFrame(bounds);
  updateMusicForTab();
}
async function openUrl(u, newTabToo) {
  if (newTabToo) { tabs.push({ title: '', url: '', kind: 'web' }); cur = tabs.length - 1; }
  tabs[cur] = { title: u.replace(/^https?:\/\//, '').split('/')[0], url: u, kind: 'web' };
  historyList.push(u); localStorage.hist = JSON.stringify(historyList.slice(-500));
  closePanel(); render();
  try { await invoke('page_open', { url: u, proxy: currentProxy() }); }
  catch (e) { toast('開啟頁面失敗: ' + e); }
  bounds();
  setTimeout(async () => { // refresh title-ish from real URL
    try { const real = await invoke('page_url'); if (real && tabs[cur].kind === 'web') { tabs[cur].url = real; render(); } } catch {}
  }, 1600);
}
function goHome() { tabs[cur] = { title: '起始頁', url: '', kind: 'home' }; invoke('page_hide').catch(() => {}); render(); }
function newTab() { tabs.push({ title: '起始頁', url: '', kind: 'home' }); cur = tabs.length - 1; invoke('page_hide').catch(() => {}); render(); }
function switchTab(i) {
  cur = i; const t = tabs[i];
  if (t.kind === 'web') invoke('page_open', { url: t.url, proxy: currentProxy() }).catch(e => toast('' + e));
  else invoke('page_hide').catch(() => {});
  render();
}
function closeTab(i) {
  tabs.splice(i, 1);
  if (!tabs.length) tabs = [{ title: '起始頁', url: '', kind: 'home' }];
  cur = Math.min(cur, tabs.length - 1); switchTab(cur);
}
function navPage(a) { if (tabs[cur].kind === 'web') invoke('page_nav', { action: a }).catch(() => {}); }
function normalize(v) {
  v = v.trim();
  if (/^https?:\/\//.test(v)) return v;
  if (/^[\w-]+(\.[\w-]+)+([/?#].*)?$/.test(v)) return 'https://' + v;
  return (engines[engine] || engines.google) + encodeURIComponent(v);
}
function openInternal(page, arg) {
  tabs[cur] = { title: page, url: 'ahyoo://' + page, kind: 'internal', page, arg };
  invoke('page_hide').catch(() => {});
  render();
  renderInternal(page, arg);
}
function accountClick() { toast('登入系統尚未開啟（Google 綁定 ID 尚未提供，目前是訪客模式，不假裝已登入）'); }

// ---------- search: black sea wave + music duck + timing/speed ----------
async function doSearch() {
  const v = $('q').value.trim(); if (!v) return;
  const url = normalize(v);
  duckMusic(true);
  const cv = $('seaWave'); cv.style.display = 'block';
  cv.width = innerWidth; cv.height = innerHeight - 92;
  const ctx = cv.getContext('2d'); const t0 = performance.now();
  const nav = navigator.connection || {};
  const speed = nav.downlink ? nav.downlink + ' Mbps' : '未知';
  const grade = nav.effectiveType ? nav.effectiveType.toUpperCase() : '未知';
  await new Promise(res => {
    const start = performance.now();
    (function frame(now) {
      const p = Math.min(1, (now - start) / 750);
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.beginPath(); ctx.moveTo(0, cv.height);
      for (let x = 0; x <= cv.width * p + 60; x += 8) {
        const y = cv.height * 0.45 + Math.sin(x / 55 + now / 130) * 46 + Math.sin(x / 23 - now / 90) * 16;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(cv.width * p + 60, cv.height); ctx.closePath();
      const g = ctx.createLinearGradient(0, 0, cv.width, 0);
      g.addColorStop(0, 'rgba(2,0,10,0.97)'); g.addColorStop(1, 'rgba(30,8,64,0.92)');
      ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = '#a855f7'; ctx.lineWidth = 3; ctx.stroke();
      if (p < 1) requestAnimationFrame(frame); else res();
    })(start);
  });
  await openUrl(url);
  // black search layout injection (best-effort CSS into page webview)
  setTimeout(() => invoke('page_eval', {
    js: `(()=>{const s=document.createElement('style');s.textContent='html{color-scheme:dark}body{background:#05020d!important;color:#eee!important}';document.head.appendChild(s)})()`
  }).catch(() => {}), 900);
  const ms = Math.round(performance.now() - t0);
  toast(`搜尋完成 ${ms}ms · 網速 ${speed} · 訊號 ${grade}（黑色海浪過場，音樂已自動降音）`, 3600);
  setTimeout(() => { cv.style.display = 'none'; duckMusic(false); }, 500);
}

// ---------- music: rotate / fade / duck / import / analysis ----------
const playlist = [
  { name: 'Game On 1', src: 'assets/game-on-1.ogg' },
  { name: 'Game On 2', src: 'assets/game-on-2.ogg' },
  { name: 'Close To Me 一點點', src: 'assets/startup-music.m4a' },
];
let trackIdx = 0, actx = null, analyser = null, targetVol = 0.9, fadeTimer = null;
const audio = () => $('audio');
function setVol(v) { audio().volume = Math.max(0, Math.min(1, v)); }
function fadeTo(v) {
  clearInterval(fadeTimer);
  fadeTimer = setInterval(() => {
    const c = audio().volume, d = v - c;
    if (Math.abs(d) < 0.03) { setVol(v); clearInterval(fadeTimer); if (v === 0) audio().pause(); }
    else setVol(c + Math.sign(d) * 0.045);
  }, 60);
}
function duckMusic(on) { if (!audio().paused) fadeTo(on ? 0.18 : targetVol); }
function updateMusicForTab() {
  const home = tabs[cur]?.kind === 'home';
  if (!home && !audio().paused) fadeTo(0);           // 離開首頁淡出
  else if (home && audio().dataset.wasPlaying === '1' && audio().paused) { audio().play().catch(() => {}); fadeTo(targetVol); }
}
async function playTrack(i) {
  trackIdx = (i + playlist.length) % playlist.length;
  const t = playlist[trackIdx];
  audio().src = t.src; $('track').textContent = t.name;
  try {
    await audio().play();
    audio().dataset.wasPlaying = '1'; $('play').textContent = '暫停'; fadeTo(targetVol);
    analyseCurrent(t);
  } catch (e) {
    $('play').textContent = '播放';
    toast(`播放失敗: ${t.name}（${e.message || e}）不假裝播放中`);
  }
}
async function analyseCurrent(t) {
  try {
    const buf = t.file ? await t.file.arrayBuffer() : await (await fetch(t.src)).arrayBuffer();
    const ac = actx || new AudioContext();
    const decoded = await ac.decodeAudioData(buf.slice(0));
    const ch = decoded.getChannelData(0), peaks = [];
    const seg = Math.floor(ch.length / 64);
    let sum = 0;
    for (let i = 0; i < 64; i++) {
      let m = 0; for (let j = 0; j < seg; j += 97) m = Math.max(m, Math.abs(ch[i * seg + j] || 0));
      peaks.push(m); sum += m;
    }
    $('musicInfo').textContent = `分析: ${decoded.duration.toFixed(1)}s · 64段 peaks 平均 ${(sum / 64).toFixed(2)}`;
    window._peaks = peaks;
  } catch (e) { $('musicInfo').textContent = '分析失敗: ' + (e.message || e); }
}
function initMusic() {
  $('play').onclick = () => {
    if (audio().paused) playTrack(trackIdx);
    else { audio().pause(); audio().dataset.wasPlaying = ''; $('play').textContent = '播放'; }
  };
  $('next').onclick = () => playTrack(trackIdx + 1);
  $('prev').onclick = () => playTrack(trackIdx - 1);
  audio().onended = () => playTrack(trackIdx + 1); // 真的換歌輪播
  audio().onplay = () => {
    if (!actx) {
      try {
        actx = new AudioContext();
        const s = actx.createMediaElementSource(audio());
        analyser = actx.createAnalyser(); analyser.fftSize = 256;
        s.connect(analyser); analyser.connect(actx.destination);
      } catch {}
    }
    if (actx?.state === 'suspended') actx.resume();
  };
  $('importMusic').onclick = () => $('musicPick').click();
  $('musicPick').onchange = e => {
    const files = [...e.target.files];
    if (!files.length) return;
    for (const f of files) playlist.push({ name: f.name, src: URL.createObjectURL(f), file: f });
    toast(`已匯入 ${files.length} 首音樂，開始播放 ${files[0].name}`);
    playTrack(playlist.length - files.length);
  };
}

// ---------- spectrum halo ----------
function drawWave() {
  const cv = $('wave'), ctx = cv.getContext('2d');
  (function frame() {
    if ($('home').style.display !== 'none') {
      cv.width = innerWidth; cv.height = innerHeight - 126;
      ctx.clearRect(0, 0, cv.width, cv.height);
      const cx = cv.width / 2, cy = cv.height / 2, R = Math.min(cv.width, cv.height) * 0.34;
      const data = new Uint8Array(96);
      if (analyser && !audio().paused) analyser.getByteFrequencyData(data);
      for (let i = 0; i < 96; i++) {
        const a = i / 96 * Math.PI * 2;
        const base = window._peaks ? window._peaks[i % 64] * 60 : 0;
        const v = (data[i] || 18 + Math.sin(Date.now() / 600 + i) * 12 + base) / 255 * 78;
        ctx.strokeStyle = `hsl(${275 + i},90%,70%)`; ctx.lineWidth = 3; ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
        ctx.lineTo(cx + Math.cos(a) * (R + v), cy + Math.sin(a) * (R + v)); ctx.stroke();
      }
      // aurora band
      ctx.beginPath();
      for (let x = 0; x <= cv.width; x += 10) ctx.lineTo(x, cy + Math.sin(x / 160 + Date.now() / 900) * 60);
      ctx.strokeStyle = 'rgba(103,232,249,0.35)'; ctx.lineWidth = 22; ctx.stroke();
    }
    requestAnimationFrame(frame);
  })();
}

// ---------- panels / context menu / find ----------
function openPanel(name) {
  const p = $('panel'); p.style.display = 'block';
  invoke('page_hide').catch(() => {});
  if (name === 'settings') renderSettings(p);
}
function closePanel() {
  $('panel').style.display = 'none';
  if (tabs[cur]?.kind === 'web') invoke('page_show').catch(() => {});
}
function findInPage() {
  const q = $('findq').value; if (!q) return;
  invoke('page_eval', { js: `window.find(${JSON.stringify(q)})` }).catch(e => toast('尋找失敗: ' + e));
}

// ---------- site permissions init script ----------
function refreshPermScript() {
  const js = `(()=>{try{const perms=${JSON.stringify(sitePerms)};const o=location.origin;const p=perms[o];if(!p)return;
    if(p.javascript===false){document.documentElement.innerHTML='<body style=background:#05020d;color:#eee;font-family:sans-serif;padding:40px>JavaScript 已被 Ah yoo~ Rust Browser 封鎖（網站權限）</body>';return}
    if(p.images===false){const s=document.createElement('style');s.textContent='img,video{visibility:hidden!important}';document.addEventListener('DOMContentLoaded',()=>document.head.appendChild(s))}
    if(p.popups===false){window.open=()=>null}
    if(p.notifications===false&&window.Notification){Notification.requestPermission=()=>Promise.resolve('denied')}
    if(p.location===false&&navigator.geolocation){navigator.geolocation.getCurrentPosition=(ok,err)=>err&&err({code:1,message:'blocked by Ah yoo~ Rust Browser'})}
    if((p.camera===false||p.microphone===false)&&navigator.mediaDevices){const orig=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=c=>{if((c.video&&p.camera===false)||(c.audio&&p.microphone===false))return Promise.reject(new DOMException('blocked','NotAllowedError'));return orig(c)}}
    if(p.sound===false){document.addEventListener('DOMContentLoaded',()=>document.querySelectorAll('audio,video').forEach(m=>m.muted=true))}
    if(p.autoplay===false){document.addEventListener('DOMContentLoaded',()=>document.querySelectorAll('audio,video').forEach(m=>{m.autoplay=false;m.pause()}))}
    if(p.cookies===false){try{Object.defineProperty(document,'cookie',{get:()=>'',set:()=>{}})}catch(e){}}
  }catch(e){}})()`;
  invoke('page_set_init_script', { js }).catch(() => {});
}

// ---------- downloads bar ----------
function showDownloads() {
  const bar = $('dlbar');
  if (!downloads.length) { bar.style.display = 'none'; return; }
  const last = downloads[downloads.length - 1];
  bar.style.display = 'block';
  bar.innerHTML = `下載: ${esc(last.name)}（${esc(last.status)}） <a href="#" onclick="openInternal('downloads');return false">下載管理</a>
   <div class="mut">Ah yoo~ Rust Browser ${VERSION} · <a href="#" onclick="openUrl('https://ahyoo-gamer-v3.pages.dev/');return false">前往官網</a></div>`;
}
async function downloadUrl(url, name) {
  const rec = { name: name || url.split('/').pop() || 'download', url, status: '下載中…', at: Date.now() };
  downloads.push(rec); localStorage.dl = JSON.stringify(downloads); showDownloads();
  try {
    const r = await invoke('download_file', { url, filename: rec.name });
    rec.status = `完成 ${(r.size / 1048576).toFixed(1)}MB → ${r.path}`; rec.path = r.path; rec.size = r.size;
    toast(`下載完成: ${rec.name}（${(r.size / 1048576).toFixed(1)}MB）`);
  } catch (e) { rec.status = '失敗: ' + e; toast('下載失敗: ' + e); }
  localStorage.dl = JSON.stringify(downloads); showDownloads();
  return rec;
}

// ---------- init ----------
document.addEventListener('DOMContentLoaded', () => {
  $('sideAi').innerHTML = AI_SITES.map(a => `<a onclick="openUrl('${a[2]}',true)">${a[0]}</a>`).join('');
  $('q').onkeydown = e => { if (e.key === 'Enter') doSearch(); };
  $('searchBtn').onclick = doSearch;
  $('addr').onkeydown = e => { if (e.key === 'Enter') { const v = $('addr').value; if (v.startsWith('ahyoo://')) openInternal(v.slice(8)); else openUrl(normalize(v)); } };
  $('newtab').onclick = newTab;
  $('star').onclick = () => {
    const t = tabs[cur]; if (!t.url || t.kind !== 'web') return toast('這個分頁不能加書籤');
    if (!bookmarks.some(b => b.u === t.url)) { bookmarks.push({ t: t.title, u: t.url }); localStorage.bm = JSON.stringify(bookmarks); toast('已加入書籤'); render(); }
  };
  setInterval(() => { $('clock').textContent = new Date().toLocaleString('zh-TW') + ' · Rust ' + VERSION; }, 500);
  initMusic(); drawWave(); refreshPermScript(); render(); showDownloads();
  invoke('bench_ready').then(t => console.log('READY', t)).catch(() => {});
  // VPN: 開啟 10 秒後台測速
  setTimeout(() => { if (window.vpnAutoCheck) vpnAutoCheck(); }, 10000);
  // drag & drop files (Tauri gives real paths)
  try {
    window.__TAURI__.event.listen('tauri://drag-drop', ev => {
      const paths = ev.payload?.paths || [];
      for (const p of paths) handleDroppedPath(p);
    });
  } catch {}
  document.addEventListener('dragover', e => e.preventDefault());
  document.addEventListener('drop', e => {
    e.preventDefault();
    for (const f of e.dataTransfer.files) handleDroppedFile(f);
  });
});
document.addEventListener('keydown', e => {
  if (e.ctrlKey && e.key.toLowerCase() === 't') { e.preventDefault(); newTab(); }
  if (e.ctrlKey && e.key.toLowerCase() === 'w') { e.preventDefault(); closeTab(cur); }
  if (e.ctrlKey && e.key.toLowerCase() === 'f') { e.preventDefault(); $('find').style.display = 'flex'; $('findq').focus(); }
  if (e.ctrlKey && e.key.toLowerCase() === 'd') { e.preventDefault(); $('star').click(); }
  if (e.ctrlKey && e.key.toLowerCase() === 'r' && tabs[cur].page === 'vpn') { e.preventDefault(); if (window.vpnTestAll) vpnTestAll(); }
  if (e.key === 'Escape') { closePanel(); $('aichat').style.display = 'none'; }
});
document.addEventListener('contextmenu', e => {
  if (e.target.closest('.node')) return; // VPN node has own menu
  e.preventDefault();
  const c = $('ctx');
  c.innerHTML = `<div onclick="navPage('back')">上一頁</div><div onclick="navPage('reload')">重新整理</div>
   <div onclick="newTab()">新增分頁</div><div onclick="openInternal('store')">阿柚商店</div>
   <div onclick="openInternal('extensions')">擴充功能</div><div onclick="openInternal('vpn')">VPN</div>
   <div onclick="openPanel('settings')">設定</div>`;
  c.style.display = 'block'; c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px';
});
document.addEventListener('click', e => { if (!e.target.closest('#ctx')) $('ctx').style.display = 'none'; });
addEventListener('resize', bounds);

// Deep-link / e2e hook: #store #extensions #vpn #appgrid #aifan #settings
// #ext-import:<path> #file:<path>  (also handy for shortcuts)
document.addEventListener('DOMContentLoaded', async () => {
  let h = decodeURIComponent(location.hash.slice(1));
  if (!h) { try { h = await invoke('initial_hash'); } catch {} }
  if (!h) return;
  setTimeout(async () => {
    if (h.startsWith('ext-import:')) { await extImportPath(h.slice(11)).catch(() => {}); openInternal('extensions'); }
    else if (h.startsWith('file:')) handleDroppedPath(h.slice(5));
    else if (h.startsWith('vpn-apply:')) {
      const parts = h.split(':'); const [, kind, host, port] = parts; const target = parts.slice(4).join(':') || 'http://example.com/';
      vpnNodes = [{ kind, host, port: +port, name: 'e2e-node' }]; vpnSelected = 0; saveVpn();
      await vpnApplyNode(vpnNodes[0]);
      setTimeout(() => openUrl(target), 800);
    }
    else if (h === 'appgrid') $('appgrid').classList.add('open');
    else if (h === 'aifan') $('aifan').classList.add('open');
    else if (h === 'settings') openPanel('settings');
    else if (h === 'aichat') openAiChat();
    else openInternal(h);
  }, 700);
});
