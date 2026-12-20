'use strict';
// VPN 自訂義 (Rust bata): subscription parse (base64/plain/Clash YAML),
// speed test, gold fastest / black select buttons, local SOCKS5 bridge in
// Rust for socks/http nodes. vless/trojan/vmess/ss: parse + TCP speed test,
// apply honestly reports missing core instead of faking a connection.
function b64decodeLoose(s) {
  s = s.trim().replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  return decodeURIComponent([...bin].map(c => '%' + c.charCodeAt(0).toString(16).padStart(2, '0')).join(''));
}
function parseNodeLink(link) {
  link = link.trim(); if (!link) return null;
  try {
    if (link.startsWith('vmess://')) {
      const j = JSON.parse(b64decodeLoose(link.slice(8)));
      return { kind: 'vmess', name: j.ps || 'VMess', host: j.add, port: +j.port, raw: link };
    }
    const m = link.match(/^(\w+):\/\/([^#]*)(?:#(.*))?$/);
    if (!m) return null;
    const kind = m[1].toLowerCase(), rest = m[2], name = decodeURIComponent(m[3] || '');
    if (kind === 'ss') {
      // ss://base64(method:pass)@host:port#name  or ss://base64(method:pass@host:port)
      let body = rest, host = '', port = 0, user = '', pass = '';
      if (body.includes('@')) {
        const [cred, hp] = body.split('@');
        const dec = b64decodeLoose(cred);
        [user, pass] = dec.split(':');
        [host, port] = hp.split(':');
      } else {
        const dec = b64decodeLoose(body);
        const mm = dec.match(/^([^:]+):(.+)@(.+):(\d+)$/);
        if (mm) [, user, pass, host, port] = mm;
      }
      return { kind: 'ss', name: name || 'Shadowsocks', host, port: +port, user, pass, raw: link };
    }
    const u = new URL(link);
    return {
      kind: kind === 'socks5' ? 'socks' : kind,
      name: name || kind.toUpperCase(),
      host: u.hostname, port: +u.port,
      user: decodeURIComponent(u.username || ''), pass: decodeURIComponent(u.password || ''),
      raw: link,
    };
  } catch { return null; }
}
function parseClashYaml(text) {
  const nodes = [];
  const blocks = text.split(/\n\s*-\s+/);
  for (const b of blocks) {
    const get = k => (b.match(new RegExp(k + ':\\s*"?([^"\\n,}]+)"?')) || [])[1]?.trim();
    const type = get('type'), server = get('server'), port = get('port');
    if (!type || !server || !port) continue;
    nodes.push({
      kind: type === 'socks5' ? 'socks' : type, name: get('name') || type,
      host: server, port: +port, user: get('username') || '', pass: get('password') || '', raw: '',
    });
  }
  return nodes;
}
function parseSubscription(text) {
  text = (text || '').trim();
  if (!text) return [];
  if (/proxies\s*:/.test(text)) return parseClashYaml(text);
  let lines = text.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  if (lines.length === 1 && !lines[0].includes('://')) {
    try { lines = b64decodeLoose(lines[0]).split(/\r?\n/).map(s => s.trim()).filter(Boolean); } catch {}
  }
  return lines.map(parseNodeLink).filter(n => n && n.host && n.port);
}
if (typeof module !== 'undefined') module.exports = { parseSubscription, parseNodeLink, parseClashYaml };

// ---------- UI ----------
let vpnNodes = typeof localStorage !== 'undefined' ? JSON.parse(localStorage.vpnNodes || '[]') : [];
let vpnSelected = typeof localStorage !== 'undefined' ? +(localStorage.vpnSelected || -1) : -1;
function saveVpn() {
  localStorage.vpnNodes = JSON.stringify(vpnNodes);
  localStorage.vpnSelected = vpnSelected;
}
function renderVpn(el) {
  el.innerHTML = `<h2>VPN 自訂義</h2>
   <p class="mut">貼上訂閱連結按「獲取」抓節點（vless/trojan/vmess/ss/socks/http、base64、Clash YAML）。
   右鍵節點單測網速、Ctrl+R 全部測速。Rust bata 內建 SOCKS/HTTP 真連線核心（本地橋接走節點）；
   VLESS/Trojan/VMess/Shadowsocks 尚無核心，套用會誠實報錯、不假裝連線。設定保存在本機，重開還在。</p>
   <div class="row"><input id="vpnSub" placeholder="訂閱連結 https://… 或直接貼節點連結" style="flex:1" value="${esc(localStorage.vpnSubUrl || '')}">
   <button class="gold" onclick="vpnFetch()">獲取</button></div>
   <div id="vpnList" style="margin-top:14px"></div>
   <div class="row" style="justify-content:flex-end;margin-top:14px">
     <button id="vpnBlackBtn" class="black" onclick="vpnApplySelected()">選擇想要的VPN節點 ${vpnSelected >= 0 ? '1/1' : '0/1'} 使用這個!</button>
     <button class="gold" onclick="vpnApplyFastest()">自動選擇速度最快的並套用</button>
   </div>
   <p style="margin-top:12px"><a href="#" onclick="openUrl('https://www.youtube.com/watch?v=chcFg878840&',true);return false" style="color:#38bdf8">[想要免費VPN? 點我!!]</a></p>
   <p class="mut" id="vpnStatus">${localStorage.vpnProxy ? '目前已套用代理: ' + esc(localStorage.vpnProxy) + ' <button onclick="vpnDisconnect()">斷開 VPN</button>' : '目前未套用 VPN（直連）'}</p>`;
  drawVpnList();
}
function drawVpnList() {
  const box = $('vpnList'); if (!box) return;
  box.innerHTML = vpnNodes.map((n, i) => `
   <div class="node ${i === vpnSelected ? 'sel' : ''}" onclick="vpnSelected=${i};saveVpn();renderInternal('vpn')"
        oncontextmenu="event.preventDefault();vpnTestOne(${i})" title="右鍵單測網速">
     <span class="pill">${esc(n.kind)}</span><div style="flex:1"><b>${esc(n.name)}</b>
     <div class="mut">${esc(n.host)}:${n.port}</div></div>
     <span>${n.ms === undefined ? '未測' : n.ms < 0 ? '-1' : n.ms + ' ms'}</span>
     <button onclick="event.stopPropagation();vpnTestOne(${i})">測速</button></div>`).join('') ||
    '<p class="mut">尚無節點，貼訂閱連結按「獲取」。</p>';
  const bb = $('vpnBlackBtn');
  if (bb) bb.textContent = `選擇想要的VPN節點 ${vpnSelected >= 0 ? '1/1' : '0/1'} 使用這個!`;
}
async function vpnFetch() {
  const v = $('vpnSub').value.trim(); if (!v) return toast('先貼訂閱連結或節點連結');
  let text = v;
  if (/^https?:\/\//.test(v) && !v.includes('://') === false && !/^(vless|trojan|vmess|ss|socks|http):\/\//.test(v.replace(/^https?/, 'http'))) {
    // subscription URL
  }
  if (/^https?:\/\//.test(v)) {
    localStorage.vpnSubUrl = v;
    toast('獲取訂閱中…');
    try {
      const r = await invoke('host_fetch', { url: v });
      if (r.status !== 200) throw new Error('HTTP ' + r.status);
      text = r.body;
    } catch (e) { toast('訂閱獲取失敗: ' + (e.message || e), 6000); return; }
  }
  const nodes = parseSubscription(text);
  if (!nodes.length) { toast('解析不到任何節點（格式不支援或訂閱內容為空），沒有默默跳過', 6000); return; }
  vpnNodes = nodes; vpnSelected = -1; saveVpn();
  toast(`已獲取 ${nodes.length} 個節點`);
  renderInternal('vpn');
}
async function vpnTestOne(i) {
  const n = vpnNodes[i]; if (!n) return;
  n.ms = undefined; drawVpnList();
  try {
    if (n.kind === 'socks' || n.kind === 'http') {
      n.ms = await invoke('proxy_test', { kind: n.kind, host: n.host, port: n.port, user: n.user || '', pass: n.pass || '' });
    } else {
      n.ms = await invoke('tcp_ping', { host: n.host, port: n.port, timeoutMs: 4000 });
    }
  } catch { n.ms = -1; }
  saveVpn(); drawVpnList();
  return n.ms;
}
async function vpnTestAll() {
  if (!vpnNodes.length) return toast('尚無節點可測');
  toast(`全部測速中（${vpnNodes.length} 個）…`);
  await Promise.all(vpnNodes.map((_, i) => vpnTestOne(i)));
  const ok = vpnNodes.filter(n => n.ms >= 0);
  toast(ok.length ? `測速完成，最快 ${Math.min(...ok.map(n => n.ms))} ms` : '全部測速失敗（-1）');
}
async function vpnApplyNode(n) {
  if (!n) return toast('先選擇一個節點（0/1）');
  if (n.kind !== 'socks' && n.kind !== 'http') {
    toast(`${n.kind.toUpperCase()} 在 Rust bata 尚無內建核心，無法真連線（不假裝）。SOCKS/HTTP 節點可直接套用。`, 7000);
    return;
  }
  try {
    const port = await invoke('vpn_bridge_start', { kind: n.kind, host: n.host, port: n.port, user: n.user || '', pass: n.pass || '' });
    localStorage.vpnProxy = `socks5://127.0.0.1:${port}`;
    toast(`VPN 已套用：${n.name}（流量經本地橋接走節點，重新開啟分頁生效）`, 6000);
    if (tabs[cur].kind === 'web') openUrl(tabs[cur].url);
    renderInternal('vpn');
  } catch (e) { toast('VPN 套用失敗: ' + e, 7000); }
}
function vpnApplySelected() { vpnApplyNode(vpnNodes[vpnSelected]); }
async function vpnApplyFastest() {
  if (!vpnNodes.length) return toast('尚無節點');
  await vpnTestAll();
  const ok = vpnNodes.map((n, i) => ({ n, i })).filter(x => x.n.ms >= 0).sort((a, b) => a.n.ms - b.n.ms);
  if (!ok.length) return toast('全部節點測速 -1，無法自動選擇');
  vpnSelected = ok[0].i; saveVpn();
  vpnApplyNode(ok[0].n);
}
function vpnDisconnect() {
  localStorage.vpnProxy = '';
  toast('VPN 已斷開（直連），重新開啟分頁生效');
  renderInternal('vpn');
}
// 開啟 10 秒後台測速 + 通知 + 語音「阿柚~」
async function vpnAutoCheck() {
  if (!vpnNodes.length) return;
  await Promise.all(vpnNodes.map((_, i) => vpnTestOne(i).catch(() => -1)));
  const ok = vpnNodes.filter(n => n.ms >= 0);
  const fastest = ok.length ? Math.min(...ok.map(n => n.ms)) : -1;
  const avg = ok.length ? Math.round(ok.reduce((s, n) => s + n.ms, 0) / ok.length) : -1;
  if (!ok.length || fastest > 100) {
    const msg = `VPN 節點平均 ${avg}ms、最快 ${fastest}ms，建議先關閉 VPN 用自己的網路，等尖峰時間過了再開。謝謝使用，Ah yoo~`;
    toast(msg, 9000);
    invoke('system_notify', { title: 'Ah yoo~ Rust Browser VPN', body: msg }).catch(() => {});
    try { if (Notification.permission === 'granted') new Notification('Ah yoo~ VPN 提醒', { body: msg }); } catch {}
    try {
      const u = new SpeechSynthesisUtterance('阿柚~');
      u.lang = 'zh-TW'; speechSynthesis.speak(u);
    } catch {}
  }
}
