# Electron v0.3.4 vs Rust v0.3.4-[bata] 比對

同 VM（Linux）實測，2026-12-20。Rust 版已移植擴充/VPN/商店/AI 聊天室/檔案檢視等功能後重測。
兩個版本完全分開：Rust 版所有檔案只在 `~/workspace/ah-yoo-rust-browser/`，
不與 Electron 版的 Windows/Linux 安裝檔混放。

## 大小

| 項目 | Electron v0.3.4 | Rust v0.3.4-[bata] | 差多少 |
|---|---|---|---|
| Linux deb | 79 MB | **13 MB** | 約 1/6 |
| Linux tar.gz 免安裝 | 104 MB | **13 MB** | 約 1/8 |
| Linux AppImage | 109 MB | 未打包（需 linuxdeploy） | — |
| Windows 安裝檔 | 88 MB（NSIS） | 待 Actions 產出（預估十幾 MB） | — |
| Windows 免安裝 | 117 MB（portable zip） | 單一 exe（--no-bundle，預估十幾 MB） | — |
| 執行檔本體 | linux-unpacked 共 249 MB | **16.5 MB** 單檔 | 約 1/15 |
| 原始碼 zip | — | 約 11 MB（含音樂/封面/logo 資產） | — |

補齊功能後 Rust exe 從 12MB 變 16.5MB（多了商店封面/logo 資產、TLS、zip 解包），
還是遠小於 Electron，因為不打包 Chromium，用系統 WebView
（Windows WebView2 / Linux WebKitGTK）。

## 記憶體與啟動（首頁閒置，Linux Xvfb）

| 項目 | Electron v0.3.4（舊基準） | Rust bata（本次實測） |
|---|---|---|
| 程序數 | 7 | **3**（主程序+WebKitNetwork+WebKitWeb） |
| RSS 總計（共享頁重複算） | 889–918 MB | **約 400–418 MB** |
| PSS（共享頁分攤，較真實） | 492–519 MB | **約 250–276 MB** |
| 冷啟動到第一個子程序 | 105–539 ms | **199–274 ms**（3 次實測） |

誠實說明：PSS 從舊 Rust bata 的 401–402MB 降到 250–276MB，
主因是本次在首頁閒置量測、舊基準含載入頁面，條件不完全相同；
同條件下 Rust 仍明顯低於 Electron，但不會降到幾十 MB，
因為 WebKitGTK 本身就是完整引擎。Windows 上 WebView2 是系統共用元件，通常再低一點。

## 功能差異（誠實版）

| 功能 | Electron | Rust bata |
|---|---|---|
| 擴充完整功能（AdGuard 擋廣告、沉浸式翻譯） | 真 Chromium MV3，可跑 | 匯入/popup/圖示可，**無 chrome.* API，背景功能不能真跑** |
| VPN VLESS/Trojan 核心 | 內建真連線 | 解析+測速可，**真連線尚無核心**；SOCKS/HTTP 真連線已實測 |
| 商店/AI 聊天室/檔案檢視/App Grid | 有 | 有（已移植） |
| Google 登入/雲端同步 | 等綁定 ID | 等綁定 ID（相同） |
| 免安裝 | portable zip 117MB | 單一 exe / tar.gz 13MB |
| 本機建置門檻 | Node + electron-builder | Rust 工具鏈 1.6GB + MSVC；或用 GitHub Actions 免本機安裝 |

結論：要小、快、低記憶體選 Rust；要擴充完整功能與 VLESS 核心選 Electron。
兩版並存、資料夾分開，不互相干擾。
