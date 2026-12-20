'use strict';
// Internal pages + settings glass panel + vault + perf + tools.
function renderInternal(page, arg) {
  const el = $('internal');
  tabs[cur].title = { store: '阿柚商店', extensions: '擴充功能', vpn: 'VPN', history: '歷史紀錄', bookmarks: '書籤管理', downloads: '下載管理', vault: '密碼保管庫', perf: '效能中心', files: '檔案檢視' }[page] || page;
  render();
  if (page === 'store') renderStore(el);
  else if (page === 'extensions') renderExtensions(el);
  else if (page === 'vpn') renderVpn(el);
  else if (page === 'files') renderFiles(el);
  else if (page === 'history') {
    el.innerHTML = `<h2>歷史紀錄</h2><button class="danger" onclick="historyList=[];localStorage.hist='[]';renderInternal('history')">清除全部</button>
     <div class="card">${[...historyList].reverse().map(u => `<div class="row"><a href="#" style="flex:1" onclick="openUrl('${esc(u)}');return false">${esc(u)}</a></div>`).join('') || '<p class="mut">尚無歷史</p>'}</div>`;
  } else if (page === 'bookmarks') {
    el.innerHTML = `<h2>書籤管理</h2><div class="card">${bookmarks.map((b, i) => `<div class="row">
      <a href="#" style="flex:1" onclick="openUrl('${esc(b.u)}');return false">${esc(b.t)} · ${esc(b.u)}</a>
      <button class="danger" onclick="bookmarks.splice(${i},1);localStorage.bm=JSON.stringify(bookmarks);renderInternal('bookmarks')">刪除</button></div>`).join('') || '<p class="mut">尚無書籤</p>'}</div>`;
  } else if (page === 'downloads') {
    el.innerHTML = `<h2>下載管理</h2><div class="card">${[...downloads].reverse().map(d =>
      `<div class="row"><span style="flex:1">${esc(d.name)}</span><span class="mut">${esc(d.status)}</span>
       <span class="mut">${new Date(d.at).toLocaleString('zh-TW')}</span></div>`).join('') || '<p class="mut">尚無下載</p>'}</div>
     <p class="mut">Ah yoo~ Rust Browser ${VERSION} · <a href="#" onclick="openUrl('https://ahyoo-gamer-v3.pages.dev/');return false">前往官網</a></p>`;
  } else if (page === 'vault') renderVault(el);
  else if (page === 'perf') renderPerf(el);
  else if (page.startsWith('tool-')) renderTool(el, page.slice(5));
  else el.innerHTML = `<h2>${esc(page)}</h2><p class="mut">未知內部頁面</p>`;
}
async function renderPerf(el) {
  el.innerHTML = `<h2>效能中心 / 遊戲模式</h2><p class="mut">讀取真實程序記憶體中…</p>`;
  try {
    const p = await invoke('perf_info');
    el.innerHTML = `<h2>效能中心 / 遊戲模式</h2>
     <div class="card"><p>版本：Ah yoo~ Rust Browser ${esc(p.version)}（Rust + Tauri 2，系統 WebView，不打包 Chromium）</p>
     <p>程序數：${p.processes || '未知（此平台無法讀取）'}</p>
     <p>RSS 總記憶體：${p.rss_kb ? (p.rss_kb / 1024).toFixed(0) + ' MB（共享頁重複計算）' : '未知'}</p>
     <p class="mut">遊戲模式：關閉音樂波浪動畫與背景測速可再降占用。</p>
     <button onclick="localStorage.gameMode=localStorage.gameMode==='1'?'':'1';toast(localStorage.gameMode?'遊戲模式開啟：波浪動畫降載':'遊戲模式關閉');renderInternal('perf')">
       ${localStorage.gameMode === '1' ? '關閉遊戲模式' : '開啟遊戲模式'}</button>
     <button onclick="renderInternal('perf')">重新量測</button></div>`;
  } catch (e) { el.innerHTML = `<h2>效能中心</h2><p>量測失敗：${esc(String(e))}</p>`; }
}
// ---------- password vault: AES-GCM with master password (WebCrypto) ----------
let vaultKey = null, vaultItems = [];
async function vaultDerive(password, saltB64) {
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: Uint8Array.from(atob(saltB64), c => c.charCodeAt(0)), iterations: 150000, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const b64Of = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
async function vaultSave() {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, vaultKey,
    new TextEncoder().encode(JSON.stringify(vaultItems)));
  await invoke('secret_set', { name: 'vault-ciphertext', value: b64Of(iv) + ':' + b64Of(ct) });
}
function renderVault(el) {
  if (!vaultKey) {
    el.innerHTML = `<h2>密碼保管庫（本地加密）</h2>
     <p class="mut">AES-GCM + PBKDF2 主密碼加密，只存本機密鑰儲存。第一次使用請設定主密碼；忘記主密碼無法復原。</p>
     <div class="row"><input id="vaultPw" type="password" placeholder="主密碼" style="flex:1">
     <button class="gold" onclick="vaultUnlock()">解鎖 / 建立</button></div><p id="vaultMsg" class="mut"></p>`;
    return;
  }
  el.innerHTML = `<h2>密碼保管庫</h2>
   <div class="row"><input id="vSite" placeholder="網站"><input id="vUser" placeholder="帳號">
   <input id="vPass" type="password" placeholder="密碼"><button class="gold" onclick="vaultAdd()">新增</button>
   <button onclick="vaultKey=null;vaultItems=[];renderInternal('vault')">鎖定</button></div>
   <div class="card">${vaultItems.map((v, i) => `<div class="row"><span style="flex:1">${esc(v.site)} · ${esc(v.user)}</span>
     <button onclick="navigator.clipboard.writeText(vaultItems[${i}].pass);toast('密碼已複製')">複製密碼</button>
     <button class="danger" onclick="vaultItems.splice(${i},1);vaultSave().then(()=>renderInternal('vault'))">刪除</button></div>`).join('') ||
     '<p class="mut">尚無儲存的密碼</p>'}</div>`;
}
async function vaultUnlock() {
  const pw = $('vaultPw').value;
  if (pw.length < 4) { $('vaultMsg').textContent = '主密碼至少 4 個字'; return; }
  let salt = localStorage.vaultSalt;
  if (!salt) { salt = b64Of(crypto.getRandomValues(new Uint8Array(16))); localStorage.vaultSalt = salt; }
  vaultKey = await vaultDerive(pw, salt);
  const stored = await invoke('secret_get', { name: 'vault-ciphertext' }).catch(() => '');
  if (!stored) { vaultItems = []; await vaultSave(); toast('保管庫已建立'); renderInternal('vault'); return; }
  try {
    const [ivB64, ctB64] = stored.split(':');
    const pt = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: Uint8Array.from(atob(ivB64), c => c.charCodeAt(0)) }, vaultKey,
      Uint8Array.from(atob(ctB64), c => c.charCodeAt(0)));
    vaultItems = JSON.parse(new TextDecoder().decode(pt));
    renderInternal('vault');
  } catch { vaultKey = null; $('vaultMsg').textContent = '主密碼錯誤，解鎖失敗'; }
}
async function vaultAdd() {
  vaultItems.push({ site: $('vSite').value, user: $('vUser').value, pass: $('vPass').value });
  await vaultSave(); toast('已加密儲存'); renderInternal('vault');
}
// ---------- tools ----------
function renderTool(el, tool) {
  if (tool === 'calculator') {
    el.innerHTML = `<h2>計算機</h2><div class="card"><input id="calcIn" placeholder="例如 (12+8)*3" style="width:100%">
     <p id="calcOut" style="font-size:26px;margin-top:10px"></p>
     <button class="gold" onclick="try{calcOut.textContent=Function('return('+calcIn.value.replace(/[^0-9+\\-*/().% ]/g,'')+')')()}catch(e){calcOut.textContent='算式錯誤'}">=</button></div>`;
  } else if (tool === 'clock') {
    el.innerHTML = `<h2>時鐘</h2><div class="card" style="text-align:center"><div id="bigClock" style="font-size:64px"></div></div>`;
    const tick = () => { const c = $('bigClock'); if (c) { c.textContent = new Date().toLocaleTimeString('zh-TW'); setTimeout(tick, 500); } };
    tick();
  } else if (tool === 'stopwatch') {
    el.innerHTML = `<h2>碼錶</h2><div class="card" style="text-align:center"><div id="sw" style="font-size:54px">0.0</div>
     <button class="gold" id="swBtn">開始</button> <button onclick="swReset()">歸零</button></div>`;
    let t0 = 0, acc = 0, timer = null;
    window.swReset = () => { acc = 0; $('sw').textContent = '0.0'; };
    $('swBtn').onclick = e => {
      if (timer) { clearInterval(timer); timer = null; acc += Date.now() - t0; e.target.textContent = '開始'; }
      else { t0 = Date.now(); timer = setInterval(() => { const s = $('sw'); if (s) s.textContent = ((acc + Date.now() - t0) / 1000).toFixed(1); }, 50); e.target.textContent = '暫停'; }
    };
  } else if (tool === 'color') {
    el.innerHTML = `<h2>取色器</h2><div class="card"><input type="color" id="cp" value="#a855f7" style="width:120px;height:70px">
     <p id="cpOut">#a855f7</p></div>`;
    $('cp').oninput = e => $('cpOut').textContent = e.target.value;
  } else if (tool === 'converter') {
    el.innerHTML = `<h2>單位換算</h2><div class="card">
     <p>公里 <input id="km" type="number" value="1"> = <span id="mi"></span> 英里</p>
     <p>公斤 <input id="kg" type="number" value="1"> = <span id="lb"></span> 磅</p>
     <p>攝氏 <input id="c" type="number" value="25"> = <span id="f"></span> 華氏</p></div>`;
    const upd = () => { mi.textContent = (km.value * 0.621371).toFixed(3); lb.textContent = (kg.value * 2.20462).toFixed(3); f.textContent = (c.value * 9 / 5 + 32).toFixed(1); };
    el.querySelectorAll('input').forEach(i => i.oninput = upd); upd();
  }
}
// ---------- settings glass panel + site permissions ----------
const PERM_KEYS = [['popups', '彈出視窗'], ['notifications', '通知'], ['location', '定位'], ['camera', '相機'],
  ['microphone', '麥克風'], ['cookies', 'Cookie'], ['javascript', 'JavaScript'], ['images', '圖片'],
  ['sound', '聲音'], ['autoplay', '自動播放']];
function renderSettings(p) {
  p.innerHTML = `<button style="float:right" onclick="closePanel()">✕</button>
   <h2>設定 / 關於</h2>
   <p>Ah yoo~ Rust Browser <b>${VERSION}</b>（Rust + Tauri 2，系統 WebView：Windows WebView2 / Linux WebKitGTK，不打包 Chromium）</p>
   <p>製作人：Meta Muse AI ＆ 阿柚 Ah yoo~ gamer ·
   <a href="#" onclick="closePanel();openUrl('https://ahyoo-gamer-v3.pages.dev/');return false">前往官網</a></p>
   <h3>搜尋引擎</h3><p><select onchange="engine=this.value;localStorage.engine=engine">
     ${Object.keys(engines).map(e => `<option value="${e}" ${engine === e ? 'selected' : ''}>${e}</option>`).join('')}</select></p>
   <h3>帳號</h3><p class="mut">目前：訪客。Google 綁定 ID 尚未提供，登入系統尚未開啟，雲端同步未啟用（不假裝）。</p>
   <button onclick="accountClick()">＋ 登入</button>
   <h3>網站權限（逐站允許/封鎖）</h3>
   <p class="mut">輸入網站 origin（例如 https://example.com），逐項設定。重新開啟該站分頁後套用（注入腳本層級；
   WebView 原生層權限如相機/麥克風同時受系統 WebView 管控，誠實標示）。</p>
   <div class="row"><input id="permOrigin" placeholder="https://example.com" style="flex:1">
   <button onclick="permEdit()">編輯此站權限</button></div><div id="permEditor"></div>
   <div id="permList">${Object.keys(sitePerms).map(o => `<div class="row"><span style="flex:1">${esc(o)}</span>
     <button onclick="document.getElementById('permOrigin').value='${esc(o)}';permEdit()">編輯</button>
     <button class="danger" onclick="delete sitePerms['${esc(o)}'];localStorage.sitePerms=JSON.stringify(sitePerms);refreshPermScript();openPanel('settings')">刪除</button></div>`).join('') ||
     '<p class="mut">尚無逐站權限設定（預設全部允許）</p>'}</div>
   <h3>其他</h3>
   <p><button onclick="closePanel();openInternal('extensions')">擴充功能管理</button>
   <button onclick="closePanel();openInternal('vpn')">VPN</button>
   <button onclick="closePanel();openInternal('vault')">密碼保管庫</button>
   <button onclick="closePanel();openInternal('perf')">效能中心</button>
   <button onclick="closePanel();renderApiManager()">管理 / 刪除 API</button></p>
   <p class="mut">系統匣：已註冊（顯示/結束選單），無系統匣的環境會自動略過。自動更新：Rust bata 尚無 Release，未啟用。</p>`;
}
function permEdit() {
  const origin = $('permOrigin').value.trim().replace(/\/$/, '');
  if (!/^https?:\/\/[^/]+$/.test(origin)) return toast('origin 格式要像 https://example.com');
  const cur = sitePerms[origin] || {};
  $('permEditor').innerHTML = `<div class="card"><b>${esc(origin)}</b>` +
    PERM_KEYS.map(([k, label]) => `<div class="row"><span style="flex:1">${label}</span>
      <select onchange="permSet('${esc(origin)}','${k}',this.value)">
        <option value="allow" ${cur[k] !== false ? 'selected' : ''}>允許</option>
        <option value="block" ${cur[k] === false ? 'selected' : ''}>封鎖</option></select></div>`).join('') + '</div>';
}
function permSet(origin, key, val) {
  sitePerms[origin] = sitePerms[origin] || {};
  sitePerms[origin][key] = val !== 'block';
  localStorage.sitePerms = JSON.stringify(sitePerms);
  refreshPermScript();
  toast(`已設定 ${origin} 的權限，重新開啟該站分頁套用`);
}
