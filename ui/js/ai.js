'use strict';
// AI: arc fan orbs (hidden = visibility:hidden + pointer-events:none, never
// clickable), 350ms long-press drag physics, short press opens official site,
// two-state chat (glowing orb model picker -> wave-glass chat), API providers
// with auto model fetch + red delete API.
let aiProviders = JSON.parse(localStorage.aiProviders || '[]'); // {id,name,baseUrl,models}
let aiCurrent = localStorage.aiCurrent || '';
let chatHistory = [];
function aiFanBuild() {
  const fan = $('aifan');
  const cx = 470, cy = 470;
  fan.innerHTML = `<svg width="560" height="560" style="position:absolute;inset:0;pointer-events:none">
    ${AI_SITES.map((a, i) => {
      const ang = Math.PI + i / (AI_SITES.length - 1) * (Math.PI / 2) * -1 - 0; // arc up-left
      const r = 330, x = cx + Math.cos(Math.PI * 0.5 + (i / (AI_SITES.length - 1)) * Math.PI * 0.5) * -r;
      const y = cy - Math.sin((i / (AI_SITES.length - 1)) * Math.PI * 0.5) * r;
      return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="${a[3]}" stroke-width="2" opacity="0.55"/>`;
    }).join('')}</svg>` +
    AI_SITES.map((a, i) => {
      const r = 330;
      const x = cx - Math.cos((i / (AI_SITES.length - 1)) * Math.PI * 0.5) * r;
      const y = cy - Math.sin((i / (AI_SITES.length - 1)) * Math.PI * 0.5) * r;
      return `<div class="orb" data-i="${i}" style="--c:${a[3]};left:${x - 43}px;top:${y - 43}px;animation:floaty ${2.6 + i * 0.2}s ease-in-out infinite">
        <img src="${iconSrc(a[1].replace(/\.(svg|png)$/, ''))}"><span>${a[0]}</span></div>`;
    }).join('') +
    `<div class="orb" data-chat="1" style="--c:#d946ef;left:${cx - 150}px;top:${cy - 43}px"><span style="font-size:14px">AI 聊天室</span><span>API / 網頁</span></div>`;
  fan.querySelectorAll('.orb').forEach(orb => {
    let pressTimer = null, dragging = false, sx = 0, sy = 0, ox = 0, oy = 0, moved = false;
    orb.addEventListener('pointerdown', e => {
      sx = e.clientX; sy = e.clientY; ox = orb.offsetLeft; oy = orb.offsetTop; moved = false;
      orb.setPointerCapture(e.pointerId);
      pressTimer = setTimeout(() => { dragging = true; orb.classList.add('drag'); }, 350);
    });
    orb.addEventListener('pointermove', e => {
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) + Math.abs(dy) > 8) moved = true;
      if (dragging) {
        orb.style.left = ox + dx + 'px'; orb.style.top = oy + dy + 'px';
        // pull neighbours on the same arc (physics easter egg)
        fan.querySelectorAll('.orb').forEach(o => {
          if (o === orb) return;
          const d = Math.hypot(o.offsetLeft - orb.offsetLeft, o.offsetTop - orb.offsetTop);
          if (d < 190) o.style.transform = `translate(${dx * 0.18}px,${dy * 0.18}px) scale(1.06)`;
        });
      }
    });
    orb.addEventListener('pointerup', () => {
      clearTimeout(pressTimer);
      fan.querySelectorAll('.orb').forEach(o => o.style.transform = '');
      orb.classList.remove('drag');
      const wasDrag = dragging; dragging = false;
      if (wasDrag && moved) { aiFanBuild(); $('aifan').classList.add('open'); return; } // spring back
      if (moved) return;
      $('aifan').classList.remove('open');
      if (orb.dataset.chat) openAiChat();
      else { const a = AI_SITES[+orb.dataset.i]; openUrl(a[2], true); } // 短按開官網新分頁，不跳登入彈窗
    });
  });
}
document.addEventListener('DOMContentLoaded', () => {
  aiFanBuild();
  $('aibtn').onclick = () => $('aifan').classList.toggle('open');
});

// ---------- chat room two states ----------
let chatMode = 'api'; // api = 建議使用, web = 免費
function openAiChat() { $('aichat').style.display = 'flex'; renderChatOrbState(); }
function renderChatOrbState() {
  const models = aiProviders.flatMap(p => (p.models || []).map(m => ({ p, m })));
  $('aichat').innerHTML = `
   <div class="row" style="padding:14px"><b>AI 聊天室</b><span class="pill">${chatMode === 'api' ? 'API 模式（建議使用）' : '網頁模式（免費，版面較簡陋）'}</span>
   <span style="flex:1"></span><button title="切換 API/網頁模式" onclick="chatMode=chatMode==='api'?'web':'api';renderChatOrbState()">⤢</button>
   <button onclick="document.getElementById('aichat').style.display='none'">✕</button></div>
   <div style="flex:1;overflow:auto;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:16px">
     <div class="modelorb" onclick="renderChatRoom()"><span style="font-size:26px">AI</span><span>${esc(aiCurrent || '選模型')}</span></div>
     ${chatMode === 'web'
       ? `<p class="mut">網頁免費模式：點廠商開官網聊天</p><div class="row" style="justify-content:center">
          ${AI_SITES.map(a => `<button onclick="openUrl('${a[2]}',true)">${a[0]}</button>`).join('')}</div>`
       : models.length
         ? `<div class="row" style="justify-content:center">${models.slice(0, 12).map(x =>
             `<button onclick="aiCurrent='${esc(x.p.id)}|${esc(x.m)}';localStorage.aiCurrent=aiCurrent;renderChatRoom()">${esc(x.m)}</button>`).join('')}</div>`
         : `<p class="mut">尚未設定 API 供應商。新增後會自動抓模型清單。</p>`}
     <button onclick="addProviderDialog()">＋ 新增第三方 API 供應商</button>
     <button onclick="renderApiManager()">管理 / 刪除 API</button>
   </div>
   <div class="row" style="padding:12px"><input id="chatInput0" placeholder="輸入訊息，Enter 進入聊天室…" style="flex:1"
     onkeydown="if(event.key==='Enter'){renderChatRoom(this.value)}"></div>`;
}
function renderChatRoom(firstMsg = '') {
  $('aichat').innerHTML = `
   <div class="row" style="padding:12px;background:linear-gradient(90deg,#3b1470,#701a4d)">
     <b>AI 聊天</b><span class="pill">${esc(aiCurrent || '未選模型')}</span><span style="flex:1"></span>
     <button title="回模式切換" onclick="renderChatOrbState()">⤢</button>
     <button onclick="document.getElementById('aichat').style.display='none'">✕</button></div>
   <div id="chatlog">${chatHistory.map(m => `<div class="msg ${m.role === 'user' ? 'me' : 'ai'}">${esc(m.content)}</div>`).join('') ||
     '<div class="msg ai">你好，我是阿柚的 AI 助手。API 模式需要先新增供應商並選模型；網頁模式可直接開官網。</div>'}</div>
   <div class="row" style="padding:12px"><input id="chatInput" placeholder="輸入訊息…" style="flex:1"
     onkeydown="if(event.key==='Enter')sendChat()"><button class="gold" onclick="sendChat()">送出</button></div>`;
  $('chatlog').scrollTop = 1e9;
  if (firstMsg) { $('chatInput').value = firstMsg; sendChat(); }
  else $('chatInput').focus();
}
async function sendChat() {
  const input = $('chatInput'), text = input.value.trim(); if (!text) return;
  input.value = '';
  chatHistory.push({ role: 'user', content: text });
  renderChatRoom();
  if (chatMode === 'web' || !aiCurrent) {
    chatHistory.push({ role: 'assistant', content: '（網頁免費模式/未選模型）請按右上 ⤢ 切到 API 模式並選模型，或在網頁模式開廠商官網聊天。不假裝已回答。' });
    renderChatRoom(); return;
  }
  const [pid, model] = aiCurrent.split('|');
  const provider = aiProviders.find(p => p.id === pid);
  if (!provider) { toast('找不到供應商，請重新新增'); return; }
  const key = await invoke('secret_get', { name: 'ai-key-' + pid }).catch(() => '');
  chatHistory.push({ role: 'assistant', content: '思考中…' }); renderChatRoom();
  try {
    const r = await invoke('host_fetch', {
      url: provider.baseUrl.replace(/\/$/, '') + '/chat/completions',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({ model, messages: chatHistory.filter(m => m.content !== '思考中…') }),
    });
    const data = JSON.parse(r.body);
    const reply = data.choices?.[0]?.message?.content || ('API 回應異常 (' + r.status + '): ' + r.body.slice(0, 300));
    chatHistory[chatHistory.length - 1] = { role: 'assistant', content: reply };
  } catch (e) {
    chatHistory[chatHistory.length - 1] = { role: 'assistant', content: '聊天失敗: ' + (e.message || e) };
  }
  renderChatRoom();
}
function addProviderDialog() {
  const p = $('panel'); p.style.display = 'block'; invoke('page_hide').catch(() => {});
  p.innerHTML = `<button style="float:right" onclick="closePanel()">✕</button><h2>新增第三方 API 供應商</h2>
   <p class="mut">輸入 OpenAI 相容的 Base URL 與 API Key，按下後自動抓取模型清單（GET /models）。Key 存入 Rust 密鑰儲存（app-data 加密檔，非 OS keyring，誠實說明）。</p>
   <p>名稱<br><input id="apName" placeholder="例如 OpenAI / DeepSeek / 自訂" style="width:100%"></p>
   <p>Base URL<br><input id="apUrl" placeholder="https://api.openai.com/v1" style="width:100%"></p>
   <p>API Key<br><input id="apKey" type="password" placeholder="sk-…" style="width:100%"></p>
   <p><button class="gold" onclick="saveProvider()">連接並自動抓模型</button>
   <button class="danger" onclick="deleteCurrentApi()">刪除 API</button></p><p id="apMsg" class="mut"></p>`;
}
async function saveProvider() {
  const name = $('apName').value.trim() || '自訂供應商';
  const baseUrl = $('apUrl').value.trim().replace(/\/$/, '');
  const key = $('apKey').value.trim();
  if (!baseUrl || !key) { $('apMsg').textContent = 'URL 與 Key 都要填'; return; }
  $('apMsg').textContent = '抓取模型中…';
  try {
    const r = await invoke('host_fetch', { url: baseUrl + '/models', headers: { Authorization: 'Bearer ' + key } });
    if (r.status !== 200) throw new Error('HTTP ' + r.status + ' ' + r.body.slice(0, 200));
    const models = (JSON.parse(r.body).data || []).map(m => m.id).filter(Boolean);
    if (!models.length) throw new Error('供應商沒有回傳任何模型');
    const id = 'p' + Date.now();
    aiProviders.push({ id, name, baseUrl, models });
    localStorage.aiProviders = JSON.stringify(aiProviders);
    await invoke('secret_set', { name: 'ai-key-' + id, value: key });
    aiCurrent = id + '|' + models[0]; localStorage.aiCurrent = aiCurrent;
    closePanel(); toast(`已連接 ${name}，抓到 ${models.length} 個模型`);
    openAiChat();
  } catch (e) { $('apMsg').textContent = '連接失敗: ' + (e.message || e); }
}
async function deleteCurrentApi() {
  const pid = (aiCurrent || '').split('|')[0];
  if (!pid) return toast('目前沒有選取的 API 可刪');
  await deleteProvider(pid);
}
async function deleteProvider(pid) {
  const p = aiProviders.find(x => x.id === pid);
  if (!confirm(`確定刪除 API「${p?.name || pid}」？Key 會真的從密鑰儲存移除。`)) return;
  aiProviders = aiProviders.filter(x => x.id !== pid);
  localStorage.aiProviders = JSON.stringify(aiProviders);
  await invoke('secret_delete', { name: 'ai-key-' + pid }).catch(() => {});
  if ((aiCurrent || '').startsWith(pid + '|')) { aiCurrent = ''; localStorage.aiCurrent = ''; }
  toast(`已刪除 API：${p?.name || pid}`);
  renderApiManager();
}
function renderApiManager() {
  const p = $('panel'); p.style.display = 'block'; invoke('page_hide').catch(() => {});
  p.innerHTML = `<button style="float:right" onclick="closePanel()">✕</button><h2>已儲存的 API</h2>
   <p class="mut">每個 API 都有自己的刪除按鈕（怕被盜順手刪）。刪除前確認，真的移除 Key。</p>
   ${aiProviders.map(x => `<div class="card row"><div style="flex:1"><b>${esc(x.name)}</b>
     <div class="mut">${esc(x.baseUrl)} · ${x.models?.length || 0} 個模型</div></div>
     <button onclick="aiCurrent='${x.id}|${esc(x.models?.[0] || '')}';localStorage.aiCurrent=aiCurrent;closePanel();openAiChat()">使用</button>
     <button class="danger" onclick="deleteProvider('${x.id}')">刪除 API</button></div>`).join('') ||
     '<p class="mut">尚無已儲存的 API</p>'}
   <button onclick="addProviderDialog()">＋ 新增第三方 API 供應商</button>`;
}
