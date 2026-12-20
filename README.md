# Ah yoo~ Rust Browser v0.3.4-[bata]

Rust + Tauri 2 版（與 Electron 版完全分開，檔案只放在 Rust 專屬資料夾）。
系統 WebView：Windows 用 WebView2、Linux 用 WebKitGTK，不打包 Chromium，
所以執行檔小（16.5MB）、啟動快、記憶體低。

製作人：Meta Muse AI ＆ 阿柚 Ah yoo~ gamer

## 功能（已移植）
- 無邊框深色標題/分頁列、多分頁（標籤前 10 字＋…）、網址列、書籤星號、書籤列只在初始/新分頁
- 首頁：阿柚 ah yoo~、搜尋黑海浪過場、捷徑真實 logo、時鐘、音樂波浪頻譜光環、
  Game On 1/2 + Close To Me 輪播、匯入音樂+分析、淡入淡出/搜尋降音
- App Grid 應用中心（分類/搜尋/真實 logo）、左右側欄邊緣滑出、右鍵選單、Ctrl+T/W/F/D
- **擴充功能**：資料夾/.zip/.crx 匯入（選擇器+拖放，成功失敗都提示）、管理頁 ID/權限、
  工具列真圖示、popup 自家 HTML 渲染。誠實限制：無 Chromium chrome.* API，
  AdGuard 擋廣告/沉浸式翻譯等 MV3 背景功能不能真跑（完整功能用 Electron 版）
- **VPN 自訂義**：訂閱解析（base64/Clash/vless/trojan/vmess/ss/socks/http）、右鍵單測速、
  Ctrl+R 全測、金黃自動最快、黑色選擇按鈕、藍字免費 VPN 連結、10 秒後台測速通知+語音。
  SOCKS/HTTP 真連線（本地橋接）；VLESS 等尚無核心，誠實報錯
- **阿柚 Ah yoo~ 商店**：大橫幅+卡片格、專屬封面顏色、真抓 GitHub Releases 版本/其他版本、安裝下載
- **AI**：弧形扇出發光 orbs（隱藏不可點）、長按 350ms 拖曳物理、短按開官網新分頁、
  兩態聊天室（球體選模型→波浪玻璃）、第三方 API 自動抓模型、紅色刪除 API
- **檔案檢視**：拖入開新分頁，PDF/Word/PPT/Excel/CSV/圖片/影音/程式碼/Markdown/zip/hex；
  HTML 三欄左樹中碼右預覽整份執行；擴充檔自動轉匯入
- 網站逐站權限、密碼保管庫（AES-GCM）、效能中心、系統匣、設定玻璃彈窗、下載管理
- 帳號：訪客（Google 綁定 ID 尚未提供，登入尚未開啟，不假裝同步）

完整清單：`docs/FEATURES-RUST-v0.3.4-bata.md`
與 Electron 比對：`docs/COMPARE-ELECTRON-vs-RUST.md`
免安裝/D: 槽/Actions：`docs/PORTABLE-AND-D-DRIVE.md`

## 免安裝
- Windows：`cargo tauri build --no-bundle` 產單一 exe 直接跑（需 WebView2 Runtime，Win11 內建）
- Linux：tar.gz 解壓直接跑（需 WebKitGTK 4.1 + GTK3），或裝 deb
- **本機免裝 Rust**：推到 GitHub 後用 Actions 建置（`.github/workflows/build.yml`），
  windows-latest 原生建置，下載 Artifacts 就有免安裝 exe + NSIS + deb + tar.gz

## 建置
需要 Rust stable。Linux 依賴：
`libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev libssl-dev`
```
cd src-tauri && cargo build --release
```
Windows：裝 Rust（MSVC）+ WebView2，`cargo tauri build --no-bundle` 出免安裝 exe，
`cargo tauri bundle --bundles nsis` 出安裝檔。把 Rust 強制裝 D: 的 cmd 指令見
`docs/PORTABLE-AND-D-DRIVE.md`。
