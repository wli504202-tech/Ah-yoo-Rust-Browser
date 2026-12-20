# Ah yoo~ Rust Browser v0.3.4-[bata] 免安裝打包 + Windows D: 槽建置研究

製作人：Meta Muse AI ＆ 阿柚 Ah yoo~ gamer
結論先講：**有免安裝版**。Windows 是單一 exe 直接跑（不用安裝），Linux 是 tar.gz 解壓直接跑。
而且**本機可以完全不裝 Rust**：用 GitHub Actions 在雲端原生建置，下載 Artifacts 就好（見最後一節，最輕鬆）。

---

## 1. Windows 免安裝 exe（portable）

- 指令：`cargo tauri build --no-bundle`
  產物在 `src-tauri\target\release\ah-yoo-rust-browser.exe`，這顆就是免安裝版，
  複製到任何資料夾/隨身碟雙擊就能跑，不寫登錄、不需要安裝程式。
- 為什麼能單檔：Tauri 在 Windows 把 `WebView2LoaderStatic` 靜態連結進 exe，
  前端 `ui/` 資產也內嵌在 exe 裡，所以不需要旁邊放 DLL 或資料夾。
- 唯一條件：目標電腦要有 **Microsoft Edge WebView2 Runtime**。
  Windows 11 內建、更新過的 Windows 10 也有；真的沒有的話，
  到微軟官網裝一次 Evergreen Runtime（約 2MB 引導程式）即可，之後所有 Tauri 程式共用。
- 資料放哪：目前 app data（擴充、密鑰、設定）在
  `%APPDATA%\com.ahyoo.rustbrowser.bata\`，不在 exe 旁邊。
  真 portable mode（資料跟 exe 同資料夾）做法：啟動時偵測 exe 同目錄有沒有
  `portable.txt`，有就把 app data 改到 exe 旁的 `data\` 資料夾——bata 尚未實作，
  列為下一步，不假裝已有。
- NSIS vs MSI：`cargo tauri bundle --bundles nsis` 是一般 setup.exe 安裝檔（可選安裝位置、
  建捷徑、可解除安裝）；MSI 是企業部署格式。給一般使用者用 NSIS 就夠，
  免安裝 exe 則是連安裝都省了。三者是同一顆程式，只是包裝不同。

## 2. Linux 免安裝（tar.gz）與 AppImage

- 已打包：`Ah-yoo-Rust-Browser-0.3.4-bata-linux-x64.tar.gz`，解壓後 `./ah-yoo-rust-browser` 直接跑。
- 條件：系統要有 WebKitGTK 4.1 + GTK3（Ubuntu/Debian：`sudo apt install libwebkit2gtk-4.1-0 libgtk-3-0`）。
  deb 版會自動處理這些相依。
- AppImage：需要 linuxdeploy 把 WebKitGTK 一起打包，體積會變大很多，
  bata 未打包；要的話在 Actions 的 ubuntu job 加 `--bundles appimage` 即可。

## 3. Rust 工具鏈容量（實測）

在助手 VM 實測（default profile，含 clippy/rustfmt/rust-analyzer 等元件）：

| 項目 | 大小 |
|---|---|
| Rust 工具鏈總計（rustup + cargo） | **1.6 GB** |
| 本專案 source zip | 約 8–12 MB（資產圖/音樂佔多數） |
| Linux deb | 約 8–10 MB |
| 建置暫存 `src-tauri/target` | 約 1 GB（建完可刪） |

- `--profile minimal` 只裝 rustc + cargo + std，通常比 default 再小幾百 MB；
  建 Tauri 用 minimal 就夠，不需要 clippy/rust-analyzer。
- Windows 還需要 **MSVC Build Tools**（Visual Studio 的 C++ 建置工具）：
  只勾「使用 C++ 的桌面開發」核心元件約 **2–4 GB**，完整 VS 會到 6GB 以上。
  這是 Tauri Windows 建置的硬需求，rustup-init 會偵測並提示安裝。
- WebView2 Runtime：Windows 11 / 新版 Windows 10 系統內建，不占額外空間。

## 4. Windows cmd 強制把 Rust 裝在 D:（全部 cmd 版）

先下載 `rustup-init.exe`（https://rustup.rs），然後開 cmd 逐行貼：

```bat
mkdir D:\Rust\rustup D:\Rust\cargo D:\Rust\tmp
set RUSTUP_HOME=D:\Rust\rustup
set CARGO_HOME=D:\Rust\cargo
set TEMP=D:\Rust\tmp
set TMP=D:\Rust\tmp
cd /d D:\Rust
rustup-init.exe -y --profile minimal --default-toolchain stable --no-modify-path
set PATH=D:\Rust\cargo\bin;%PATH%
rustc --version
cargo --version
```

- `--no-modify-path` 是不讓它改系統 PATH（避免污染 C: 的使用者設定）；
  代價是每個新 cmd 視窗要自己 `set PATH=D:\Rust\cargo\bin;%PATH%`，
  或把上面幾行存成 `D:\Rust\env.bat`，要用時先跑它。
- 想永久生效又不碰 C:：`setx RUSTUP_HOME D:\Rust\rustup`、`setx CARGO_HOME D:\Rust\cargo`
  （setx 寫的是使用者環境變數登錄值，本身在 C: 但只有幾十 bytes）。
- 建置本專案（解壓 source zip 到 D: 後）：

```bat
cd /d D:\Ah-yoo-Rust-Browser\src-tauri
cargo install tauri-cli --version "^2" --locked
cargo tauri build --no-bundle
```

  免安裝 exe 就在 `target\release\ah-yoo-rust-browser.exe`。
  要 NSIS 安裝檔再跑 `cargo tauri bundle --bundles nsis`。

- 哪些仍會碰 C:（誠實清單）：
  - MSVC Build Tools 預設裝 `C:\Program Files (x86)\Microsoft Visual Studio\`，
    安裝時可改到 D:，但 Windows SDK 部分元件仍會進 C:（約數百 MB，改不掉）。
  - WebView2 Runtime 在 `C:\Program Files (x86)\Microsoft\EdgeWebView\`，系統共用、不用管。
  - `%APPDATA%` 的 app data 在 C:（幾 MB 等級）；TEMP 已用上面指令改到 D:。

## 5. 免本機安裝：GitHub Actions vs Codespaces 交叉編譯

**結論：GitHub Actions 輕鬆很多，本機零安裝、不用交叉編譯。**

| | GitHub Actions（windows-latest） | Codespaces 交叉編譯 |
|---|---|---|
| 環境 | Windows 原生機器，MSVC + WebView2 都已裝好 | Linux 容器，要自己裝 cargo-xwin/mingw 交叉工具鏈 |
| 建置方式 | 原生 `cargo tauri build`，跟在本機 Windows 建一模一樣 | 交叉編譯：要處理 MSVC 函式庫下載、連結器、WebView2Loader 連結等一堆坑 |
| NSIS 安裝檔 | 直接 bundle | 交叉環境做 NSIS 更麻煩，常要額外工具 |
| 你要做的事 | push → 等它跑完 → 下載 Artifacts | 開 Codespace、裝工具鏈、除錯交叉編譯錯誤、再下載產物 |
| 費用 | 公開 repo 免費；私有 repo 有免費額度 | 有免費時數，超了要付費，且要開著瀏覽器等 |
| 產物可信度 | 原生建置，跟使用者電腦環境一致 | 交叉產物可能有連結/執行期差異，測起來更繞 |

原因很簡單：Tauri Windows 版最難搞的就是 MSVC + WebView2 這套原生工具鏈，
Actions 的 windows-latest 已經幫你裝好，你等於免費借一台 Windows 建置機；
Codespaces 是 Linux，硬要產 Windows exe 就得交叉編譯，等於把之前
「Linux VM 打包不出 Windows 版」的問題搬到雲端再踩一次。

### 你要做的步驟（已附好 workflow）

1. 開一個新 GitHub repo（或用既有 repo 的新分支），把本 Rust 專案整個推上去，
   repo 根目錄就是專案根目錄（看得到 `src-tauri/`、`ui/`、`.github/workflows/build.yml`）。
   注意：Rust 版跟 Electron 版分開，不要混進同一個資料夾/repo 目錄。
2. push 到 `main`，或到 repo 的 **Actions** 分頁選
   「Build Ah yoo~ Rust Browser v0.3.4-[bata]」按 **Run workflow**。
3. 等兩個 job 跑完（windows + linux），點進該次執行紀錄，
   在 **Artifacts** 下載：
   - `ah-yoo-rust-browser-windows`：免安裝 exe + NSIS 安裝檔
   - `ah-yoo-rust-browser-linux`：deb + tar.gz 免安裝
4. Windows 免安裝 exe 下載後直接雙擊就能跑（有 WebView2 的話），
   不用在本機裝 Rust、不用 cmd 改 D:。

workflow 檔案已放在專案 `.github/workflows/build.yml` 並通過 YAML 語法檢查；
尚未真的 push 到 GitHub，等你決定用哪個 repo。
