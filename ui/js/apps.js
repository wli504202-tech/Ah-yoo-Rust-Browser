'use strict';
// App Grid + homepage shortcuts: real brand logos copied into ui/assets/icons/
const ICON_EXT = { chatgpt: 'png', copilot: 'png', grok: 'png', canva: 'png', minecraft: 'png', slack: 'png', vscode: 'png', ahyoo: 'png' };
const iconSrc = n => `assets/icons/${n}.${ICON_EXT[n] || 'svg'}`;
const APPS = [
  ['Gmail', 'Google', 'gmail', 'https://mail.google.com/'], ['Drive', 'Google', 'drive', 'https://drive.google.com/'],
  ['Docs', 'Google', 'docs', 'https://docs.google.com/'], ['Sheets', 'Google', 'sheets', 'https://sheets.google.com/'],
  ['Slides', 'Google', 'slides', 'https://slides.google.com/'], ['行事曆', 'Google', 'calendar', 'https://calendar.google.com/'],
  ['地圖', 'Google', 'maps', 'https://maps.google.com/'], ['YouTube', 'Google', 'youtube', 'https://www.youtube.com/'],
  ['相簿', 'Google', 'photos', 'https://photos.google.com/'], ['翻譯', 'Google', 'translate', 'https://translate.google.com/'],
  ['Meet', 'Google', 'meet', 'https://meet.google.com/'], ['Keep', 'Google', 'keep', 'https://keep.google.com/'],
  ['聯絡人', 'Google', 'contacts', 'https://contacts.google.com/'], ['Gemini', 'Google', 'gemini', 'https://gemini.google.com/'],
  ['Outlook', 'Microsoft / Edge', 'outlook', 'https://outlook.live.com/'], ['OneDrive', 'Microsoft / Edge', 'onedrive', 'https://onedrive.live.com/'],
  ['Word', 'Microsoft / Edge', 'word', 'https://www.office.com/launch/word'], ['Excel', 'Microsoft / Edge', 'excel', 'https://www.office.com/launch/excel'],
  ['PowerPoint', 'Microsoft / Edge', 'powerpoint', 'https://www.office.com/launch/powerpoint'], ['Teams', 'Microsoft / Edge', 'teams', 'https://teams.microsoft.com/'],
  ['Bing', 'Microsoft / Edge', 'bing', 'https://www.bing.com/'], ['Copilot', 'Microsoft / Edge', 'copilot', 'https://copilot.microsoft.com/'],
  ['ChatGPT', 'AI', 'chatgpt', 'https://chatgpt.com/'], ['Claude', 'AI', 'claude', 'https://claude.ai/'],
  ['DeepSeek', 'AI', 'deepseek', 'https://chat.deepseek.com/'], ['Qwen', 'AI', 'qwen', 'https://chat.qwen.ai/'],
  ['Grok', 'AI', 'grok', 'https://grok.com/'], ['Perplexity', 'AI', 'perplexity', 'https://www.perplexity.ai/'],
  ['計算機', '工具', 'calculator', 'ahyoo://tool-calculator'], ['時鐘', '工具', 'clock', 'ahyoo://tool-clock'],
  ['碼錶', '工具', 'stopwatch', 'ahyoo://tool-stopwatch'], ['取色器', '工具', 'colorpicker', 'ahyoo://tool-color'],
  ['單位換算', '工具', 'converter', 'ahyoo://tool-converter'], ['檔案檢視', '工具', 'filestudio', 'ahyoo://files'],
  ['密碼保管庫', '工具', 'vault', 'ahyoo://vault'], ['擴充功能', '工具', 'extensions', 'ahyoo://extensions'],
  ['阿柚商店', '工具', 'ahyoo', 'ahyoo://store'], ['VPN', '工具', 'extensions', 'ahyoo://vpn'],
  ['Notion', '生產力', 'notion', 'https://www.notion.so/'], ['Trello', '生產力', 'trello', 'https://trello.com/'],
  ['Slack', '生產力', 'slack', 'https://slack.com/'], ['Zoom', '生產力', 'zoom', 'https://zoom.us/'],
  ['Canva', '生產力', 'canva', 'https://www.canva.com/'], ['Dropbox', '生產力', 'dropbox', 'https://www.dropbox.com/'],
  ['GitHub', '開發', 'github', 'https://github.com/'], ['VS Code', '開發', 'vscode', 'https://vscode.dev/'],
  ['Figma', '開發', 'figma', 'https://www.figma.com/'], ['Stack Overflow', '開發', 'stackoverflow', 'https://stackoverflow.com/'],
  ['Bilibili', '媒體', 'bilibili', 'https://www.bilibili.com/'], ['Spotify', '媒體', 'spotify', 'https://open.spotify.com/'],
  ['Netflix', '媒體', 'netflix', 'https://www.netflix.com/'], ['Twitch', '媒體', 'twitch', 'https://www.twitch.tv/'],
  ['TikTok', '媒體', 'tiktok', 'https://www.tiktok.com/'], ['Roblox', '媒體', 'roblox', 'https://www.roblox.com/'],
  ['Steam', '媒體', 'steam', 'https://store.steampowered.com/'], ['Minecraft', '媒體', 'minecraft', 'https://www.minecraft.net'],
  ['Instagram', '社群 / 其他', 'instagram', 'https://www.instagram.com/'], ['Facebook', '社群 / 其他', 'facebook', 'https://www.facebook.com/'],
  ['Threads', '社群 / 其他', 'threads', 'https://www.threads.net/'], ['X', '社群 / 其他', 'x', 'https://x.com/'],
  ['Discord', '社群 / 其他', 'discord', 'https://discord.com/app'], ['WhatsApp', '社群 / 其他', 'whatsapp', 'https://web.whatsapp.com/'],
  ['Telegram', '社群 / 其他', 'telegram', 'https://web.telegram.org/'], ['LINE', '社群 / 其他', 'line', 'https://line.me/'],
  ['AHYOO 官網', '社群 / 其他', 'ahyoo', 'https://ahyoo-gamer-v3.pages.dev/'],
];
function openApp(url) {
  $('appgrid').classList.remove('open');
  if (url.startsWith('ahyoo://')) openInternal(url.slice(8));
  else openUrl(url);
}
function renderAppGrid(filter = '') {
  const cats = [...new Set(APPS.map(a => a[1]))];
  $('appgrid').innerHTML = `<div class="row"><h3 style="color:var(--pink)">App Grid 應用中心</h3>
    <input id="agq" placeholder="搜尋應用…" value="${esc(filter)}" style="flex:1">
    <button onclick="document.getElementById('appgrid').classList.remove('open')">✕ 關閉</button></div>` +
    cats.map(cat => {
      const items = APPS.filter(a => a[1] === cat && (!filter || a[0].toLowerCase().includes(filter.toLowerCase())));
      if (!items.length) return '';
      return `<div class="agcat">${esc(cat)}</div><div class="aggrid">` +
        items.map(a => `<div class="agapp" onclick="openApp('${esc(a[3])}')"><img src="${iconSrc(a[2])}" alt=""><div>${esc(a[0])}</div></div>`).join('') + '</div>';
    }).join('');
  $('agq').oninput = e => { const v = e.target.value; renderAppGrid(v); const q = $('agq'); q.focus(); q.setSelectionRange(v.length, v.length); };
}
document.addEventListener('DOMContentLoaded', () => {
  const shortcuts = [
    ['官網', 'assets/avatar.png', 'https://ahyoo-gamer-v3.pages.dev/'],
    ['YouTube', iconSrc('youtube'), 'https://www.youtube.com/@%E9%98%BF%E6%9F%9A-ahyooo-gamer'],
    ['GitHub', iconSrc('github'), 'https://github.com/wli504202-tech'],
    ['ChatGPT', iconSrc('chatgpt'), 'https://chatgpt.com'],
    ['Gemini', iconSrc('gemini'), 'https://gemini.google.com'],
    ['Roblox', iconSrc('roblox'), 'https://www.roblox.com/'],
    ['Minecraft', iconSrc('minecraft'), 'https://www.minecraft.net'],
    ['Discord', iconSrc('discord'), 'https://discord.com/app'],
  ];
  $('shortcuts').innerHTML = shortcuts.map(s =>
    `<div class="sc" onclick="openUrl('${esc(s[2])}')"><img src="${esc(s[1])}"><div>${esc(s[0])}</div></div>`).join('');
  renderAppGrid();
  $('gridArrow').onclick = () => $('appgrid').classList.toggle('open');
});
