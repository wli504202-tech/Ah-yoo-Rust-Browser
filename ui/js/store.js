'use strict';
// 阿柚 Ah yoo~ 商店 (Rust bata): covers copied into ui/assets/store-covers/,
// versions fetched live from GitHub Releases via Rust host_fetch. No fake ratings.
const STORE_OWNER = 'wli504202-tech';
const STORE_MAKER = 'Meta Muse AI ＆ 阿柚 Ah yoo~ gamer';
const CATALOG = [
  { id: 'launcher', cat: '應用程式', name: '阿柚 Ah yoo~ gamer 啟動器', repo: 'Ah-yoo-Game', gold: true, cover: 'launcher.jpg', theme: ['#f59e0b', '#f97316'], filter: t => !/_AI_CITY$/i.test(t), desc: 'AHYOO GAMER 官方啟動器：自動抓取最新版本、多連線分段下載顯示速度、Google 登入、遊戲更新管理。' },
  { id: 'browser', cat: '應用程式', name: '阿柚 Ah yoo~ 瀏覽器', repo: 'Ah-yoo-Browser', gold: true, cover: 'browser.jpg', theme: ['#a855f7', '#ec4899'], desc: '音樂反應波浪首頁、黑色海浪搜尋、App Grid、擴充、商店與遊戲模式。本 Rust bata 版也在同一個倉庫方向發展。' },
  { id: 'aicity', cat: '遊戲', name: 'AI_CITY', repo: 'Ah-yoo-Game', gold: true, cover: 'aicity.jpg', theme: ['#22d3ee', '#e879f9'], filter: t => /_AI_CITY$/i.test(t), desc: '阿柚的 AI 城市遊戲：雲端背景音樂、3D 按壓感按鈕，由啟動器管理更新。' },
  { id: 'backup', cat: '實用工具', name: '阿柚自動影片備份工具', repo: 'automatic-video-backup-tool', cover: 'backup.jpg', theme: ['#22c55e', '#16a34a'], desc: '控制中心＋安裝版客戶端，Windows 10/11 x64，一鍵打包安裝自動備份影片。' },
  { id: 'deepfetch', cat: '實用工具', name: 'DeepFetch 多線程高速下載器', repo: '-DeepFetch-Multi-threaded-High-speed-Downloader-CHINESE-only-', cover: 'deepfetch.jpg', theme: ['#38bdf8', '#2563eb'], desc: 'Python 圖形化多線程下載：分段加速、限速、歷史紀錄、自動重試。' },
  { id: 'bgplayer', cat: '實用工具', name: '輕量背景媒體播放器（中文）', repo: 'Lightweight-Background-Media-Player-Chinese', cover: 'bgplayer.jpg', theme: ['#f472b6', '#db2777'], desc: 'WinForms 輕量背景播放器：本地 MP3/OGG、YouTube 音訊、系統匣常駐。' },
  { id: 'cli-zh', cat: '實用工具', name: 'Computer-good-CLI-CHINESE', repo: 'Computer-good-CLI-CHINESE', cover: 'cli-zh.jpg', theme: ['#4ade80', '#16a34a'], desc: '中文輕量 CLI 工具，內建互動教學。' },
  { id: 'cli-en', cat: '實用工具', name: 'Computer-good-CLI-ENGLISH', repo: 'Computer-good-CLI-ENGLISH', cover: 'cli-en.png', theme: ['#60a5fa', '#2563eb'], desc: 'English lightweight CLI toolbox with interactive tutorials.' },
  { id: 'stock-zh', cat: '實用工具', name: '台股虛擬交易 Discord 機器人', repo: 'DC-TWSTOCK-TRADER-Chinese-', cover: 'stock-zh.jpg', theme: ['#4ade80', '#059669'], desc: 'Discord 台股虛擬交易＋Gemini AI 趨勢分析、Yahoo Finance 即時行情。' },
  { id: 'stock-en', cat: '實用工具', name: 'DC-TWSTOCK-TRADER-ENGLISH', repo: 'DC-TWSTOCK-TRADER-ENGLISH-', cover: 'stock-en.png', theme: ['#2dd4bf', '#0d9488'], desc: 'Discord Taiwan stock virtual trading with Gemini AI analysis.' },
  { id: 'glassflow', cat: '擴充功能', name: 'GlassFlow 玻璃新分頁', repo: 'beautiful-web-for-All', cover: 'glassflow.jpg', theme: ['#818cf8', '#c084fc'], extInstall: true, desc: 'MV3 擴充：新分頁儀表板、搜尋增強、桌寵、AI 對話。安裝會下載並匯入擴充管理（Rust bata 擴充相容限制見擴充頁說明）。' },
];
const storeCache = {};
async function fetchReleases(repo) {
  const hit = storeCache[repo];
  if (hit && Date.now() - hit.at < 600000) return hit;
  try {
    const url = `https://api.github.com/repos/${STORE_OWNER}/${repo}/releases?per_page=30`;
    let releases;
    try {
      const r = await invoke('host_fetch', { url, headers: { Accept: 'application/vnd.github+json' } });
      if (r.status !== 200) throw new Error('GitHub API ' + r.status);
      releases = JSON.parse(r.body);
    } catch (e1) {
      // fallback: WebView fetch (GitHub API sends CORS headers)
      const r2 = await fetch(url, { headers: { Accept: 'application/vnd.github+json' } });
      if (!r2.ok) throw new Error('GitHub API ' + r2.status + '（Rust fetch: ' + (e1.message || e1) + '）');
      releases = await r2.json();
    }
    storeCache[repo] = { at: Date.now(), releases, error: null };
  } catch (e) { storeCache[repo] = { at: Date.now(), releases: null, error: String(e.message || e) }; }
  return storeCache[repo];
}
function itemReleases(item, data) {
  if (!data?.releases) return [];
  return data.releases.filter(r => !item.filter || item.filter(r.tag_name));
}
let storeCat = '全部', storeQuery = '';
async function renderStore(el) {
  const launcher = CATALOG[0];
  el.innerHTML = `<h2>阿柚 Ah yoo~ 商店</h2><p class="mut">製作人：${STORE_MAKER} · 版本真抓 GitHub Releases · 無評分資料就不編造</p>
   <div class="hero"><img src="assets/store-covers/hero-launcher.jpg"><div class="cap">
     <span class="badge">推薦</span><span class="badge">熱門</span>
     <div style="font-size:26px;font-weight:800">${esc(launcher.name)}</div>
     <div class="mut" id="heroVer">最新版抓取中…</div>
     <button class="gold" onclick="storeDetail('launcher')">查看 / 安裝</button></div></div>
   <div class="row"><input id="storeQ" placeholder="搜尋商店…" value="${esc(storeQuery)}" style="flex:1">
   ${['全部', '應用程式', '實用工具', '遊戲', '擴充功能'].map(c =>
     `<button class="${storeCat === c ? 'gold' : ''}" onclick="storeCat='${c}';renderInternal('store')">${c}</button>`).join('')}</div>
   <div class="storegrid" id="storeGrid" style="margin-top:16px"></div>`;
  $('storeQ').oninput = e => { storeQuery = e.target.value; drawStoreGrid(); };
  drawStoreGrid();
  const data = await fetchReleases(launcher.repo);
  const rels = itemReleases(launcher, data);
  const hv = $('heroVer');
  if (hv) hv.textContent = data.error ? '抓取失敗: ' + data.error
    : rels.length ? `最新版 ${rels[0].tag_name} · 共 ${rels.length} 版 · ${new Date(rels[0].published_at).toLocaleString('zh-TW')}`
    : '尚未發佈';
  drawStoreGrid();
}
async function drawStoreGrid() {
  const grid = $('storeGrid'); if (!grid) return;
  const items = CATALOG.filter(i =>
    (storeCat === '全部' || i.cat === storeCat) &&
    (!storeQuery || (i.name + i.cat + i.repo + i.desc).toLowerCase().includes(storeQuery.toLowerCase())));
  grid.innerHTML = items.map(i => `
   <div class="storecard" style="box-shadow:0 10px 30px ${i.theme[0]}33" onclick="storeDetail('${i.id}')">
    <img class="cover" src="assets/store-covers/${i.cover}">
    <div class="bd">${i.gold ? '<span class="badge">推薦</span><span class="badge">熱門</span>' : ''}
     <div style="font-weight:800;background:linear-gradient(90deg,${i.theme[0]},${i.theme[1]});-webkit-background-clip:text;background-clip:text;color:transparent">${esc(i.name)}</div>
     <div class="mut">${esc(i.cat)} · ${esc(i.desc.slice(0, 52))}…</div>
     <div class="mut" id="ver-${i.id}">版本抓取中…</div></div></div>`).join('') ||
    '<p class="mut">沒有符合的項目</p>';
  for (const repo of [...new Set(items.map(i => i.repo))]) {
    const data = await fetchReleases(repo);
    for (const i of items.filter(x => x.repo === repo)) {
      const el = $('ver-' + i.id); if (!el) continue;
      const rels = itemReleases(i, data);
      el.textContent = data.error ? '抓取失敗: ' + data.error
        : rels.length ? `最新 ${rels[0].tag_name} · 共 ${rels.length} 版` : '尚未發佈（GitHub 無 Release）';
    }
  }
}
async function storeDetail(id) {
  const item = CATALOG.find(i => i.id === id); if (!item) return;
  const el = $('internal');
  el.innerHTML = `<button onclick="renderInternal('store')">← 返回商店</button>
   <div class="hero" style="margin-top:14px"><img src="assets/store-covers/${item.cover}">
   <div class="cap">${item.gold ? '<span class="badge">推薦</span><span class="badge">熱門</span>' : ''}
   <div style="font-size:28px;font-weight:800">${esc(item.name)}</div>
   <div class="mut">${esc(item.cat)} · 製作人：${STORE_MAKER} · GitHub：${STORE_OWNER}/${esc(item.repo)}</div></div></div>
   <p style="line-height:1.8">${esc(item.desc)}</p><div id="storeVers"><p class="mut">版本抓取中…</p></div>`;
  const data = await fetchReleases(item.repo);
  const box = $('storeVers'); if (!box) return;
  if (data.error) { box.innerHTML = `<div class="card">抓取失敗：${esc(data.error)}（誠實顯示，不編造版本）</div>`; return; }
  const rels = itemReleases(item, data);
  if (!rels.length) { box.innerHTML = `<div class="card"><h3>尚未發佈</h3><p class="mut">GitHub repo ${STORE_OWNER}/${esc(item.repo)} 目前沒有符合的 Release，發佈後會自動顯示。</p></div>`; return; }
  box.innerHTML = rels.map((r, idx) => `
   <details ${idx === 0 ? 'open' : ''}><summary>${idx === 0 ? '最新版 ' : ''}${esc(r.tag_name)} · ${new Date(r.published_at).toLocaleString('zh-TW')}</summary>
   <div class="card"><p class="mut" style="white-space:pre-wrap">${esc((r.body || '（無版本說明）').slice(0, 1200))}</p>
   ${(r.assets || []).map(a => `<div class="row" style="margin-top:8px"><span>${esc(a.name)}</span>
     <span class="mut">${(a.size / 1048576).toFixed(1)}MB · 下載 ${a.download_count} 次</span>
     <button class="${idx === 0 ? 'gold' : ''}" onclick="storeInstall('${item.id}','${esc(a.browser_download_url)}','${esc(a.name)}')">安裝 / 下載</button></div>`).join('') ||
     '<p class="mut">此版本沒有附件檔</p>'}
   </div></details>`).join('');
}
async function storeInstall(id, url, name) {
  const item = CATALOG.find(i => i.id === id);
  const rec = await downloadUrl(url, name);
  if (item?.extInstall && rec.path) {
    try {
      const info = await invoke('ext_install_path', { path: rec.path });
      toast(`GlassFlow 已匯入擴充管理（ID ${info.id}）。Rust bata 無 Chromium chrome.* API，完整功能限制見擴充頁。`, 6000);
      refreshExtBar();
    } catch (e) { toast('下載完成但匯入擴充失敗: ' + e, 6000); }
  }
}
