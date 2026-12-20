#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
// Ah yoo~ Rust Browser v0.3.4-[bata] — Rust + Tauri 2 backend.
// All Rust-version code/assets/artifacts live only under
// ~/workspace/ah-yoo-rust-browser/ (project + dist/), never mixed with
// the Electron version's folders or installers.
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream, ToSocketAddrs};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{LogicalPosition, LogicalSize, Manager, State, WebviewBuilder, WebviewUrl};

const VERSION: &str = "0.3.4-[bata]";

struct PageState {
    created: bool,
    bounds: (f64, f64, f64, f64),
    proxy: String, // "" = direct
    init_script: String,
}
type Shared = Mutex<PageState>;

fn app_data(app: &tauri::AppHandle) -> PathBuf {
    let d = app
        .path()
        .app_data_dir()
        .unwrap_or_else(|_| std::env::temp_dir().join("ahyoo-rust-browser"));
    let _ = std::fs::create_dir_all(&d);
    d
}

// ---------- page webview ----------
fn ensure_page(
    app: &tauri::AppHandle,
    state: &State<'_, Shared>,
    url: &str,
    proxy: &str,
) -> Result<(), String> {
    let win = app.get_window("main").ok_or("no window")?;
    let mut st = state.lock().unwrap();
    if st.created && st.proxy != proxy {
        if let Some(wv) = app.get_webview("page") {
            let _ = wv.close();
        }
        st.created = false;
        // give the runtime a tick to drop the old label
        std::thread::sleep(Duration::from_millis(60));
    }
    let parsed: tauri::Url = url.parse().map_err(|e| format!("{e}"))?;
    if !st.created {
        let (x, y, w, h) = st.bounds;
        let mut b = WebviewBuilder::new("page", WebviewUrl::External(parsed))
            .initialization_script(st.init_script.clone())
            .on_download(|wv, event| {
                if let tauri::webview::DownloadEvent::Requested { url, destination } = event {
                    let name = url
                        .path_segments()
                        .and_then(|mut s| s.next_back())
                        .filter(|s| !s.is_empty())
                        .unwrap_or("download")
                        .to_string();
                    let dir = wv
                        .app_handle()
                        .path()
                        .download_dir()
                        .unwrap_or_else(|_| std::env::temp_dir());
                    let _ = std::fs::create_dir_all(&dir);
                    *destination = dir.join(name);
                }
                true
            });
        if !proxy.is_empty() {
            if let Ok(pu) = proxy.parse::<tauri::Url>() {
                b = b.proxy_url(pu);
            }
        }
        win.add_child(b, LogicalPosition::new(x, y), LogicalSize::new(w, h))
            .map_err(|e| e.to_string())?;
        st.created = true;
        st.proxy = proxy.to_string();
    } else if let Some(wv) = app.get_webview("page") {
        wv.navigate(parsed).map_err(|e| e.to_string())?;
        let (x, y, w, h) = st.bounds;
        let _ = wv.set_position(LogicalPosition::new(x, y));
        let _ = wv.set_size(LogicalSize::new(w, h));
        let _ = wv.show();
    }
    Ok(())
}

#[tauri::command]
fn page_open(
    app: tauri::AppHandle,
    state: State<'_, Shared>,
    url: String,
    proxy: Option<String>,
) -> Result<(), String> {
    ensure_page(&app, &state, &url, proxy.as_deref().unwrap_or(""))
}
#[tauri::command]
fn page_hide(app: tauri::AppHandle) {
    if let Some(wv) = app.get_webview("page") {
        let _ = wv.hide();
    }
}
#[tauri::command]
fn page_show(app: tauri::AppHandle) {
    if let Some(wv) = app.get_webview("page") {
        let _ = wv.show();
    }
}
#[tauri::command]
fn page_bounds(app: tauri::AppHandle, state: State<'_, Shared>, x: f64, y: f64, w: f64, h: f64) {
    state.lock().unwrap().bounds = (x, y, w, h);
    if let Some(wv) = app.get_webview("page") {
        let _ = wv.set_position(LogicalPosition::new(x, y));
        let _ = wv.set_size(LogicalSize::new(w.max(10.0), h.max(10.0)));
    }
}
#[tauri::command]
fn page_nav(app: tauri::AppHandle, action: String) {
    if let Some(wv) = app.get_webview("page") {
        let js = match action.as_str() {
            "back" => "history.back()",
            "forward" => "history.forward()",
            _ => "location.reload()",
        };
        let _ = wv.eval(js);
    }
}
#[tauri::command]
fn page_url(app: tauri::AppHandle) -> String {
    app.get_webview("page")
        .and_then(|wv| wv.url().ok())
        .map(|u| u.to_string())
        .unwrap_or_default()
}
#[tauri::command]
fn page_eval(app: tauri::AppHandle, js: String) -> Result<(), String> {
    match app.get_webview("page") {
        Some(wv) => wv.eval(&js).map_err(|e| e.to_string()),
        None => Err("page webview not created yet".into()),
    }
}
#[tauri::command]
fn page_set_init_script(state: State<'_, Shared>, js: String) {
    state.lock().unwrap().init_script = js;
}
#[tauri::command]
fn initial_hash() -> String {
    std::env::var("AHYOO_HASH").unwrap_or_default()
}
#[tauri::command]
fn bench_ready() -> u128 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

// ---------- host fetch / download (no CORS, like Electron hostFetch) ----------
fn http_agent(timeout_secs: u64) -> ureq::Agent {
    let mut b = ureq::AgentBuilder::new()
        .timeout(Duration::from_secs(timeout_secs))
        .user_agent("Ah-yoo-Rust-Browser/0.3.4-bata");
    // respect system proxy env (corporate / VM egress proxies)
    for var in ["https_proxy", "HTTPS_PROXY", "all_proxy", "ALL_PROXY"] {
        if let Ok(url) = std::env::var(var) {
            if let Ok(proxy) = ureq::Proxy::new(&url) {
                b = b.proxy(proxy);
                break;
            }
        }
    }
    b.build()
}
#[derive(Serialize)]
struct FetchResult {
    status: u16,
    body: String,
}
#[tauri::command]
fn host_fetch(
    url: String,
    method: Option<String>,
    headers: Option<HashMap<String, String>>,
    body: Option<String>,
) -> Result<FetchResult, String> {
    let agent = http_agent(30);
    let mut req = agent.request(method.as_deref().unwrap_or("GET"), &url);
    if let Some(hs) = headers {
        for (k, v) in hs {
            req = req.set(&k, &v);
        }
    }
    let resp = match body {
        Some(b) => req.send_string(&b),
        None => req.call(),
    };
    match resp {
        Ok(r) => {
            let status = r.status();
            let mut text = String::new();
            r.into_reader()
                .take(8 * 1024 * 1024)
                .read_to_string(&mut text)
                .map_err(|e| e.to_string())?;
            Ok(FetchResult { status, body: text })
        }
        Err(ureq::Error::Status(status, r)) => {
            let text = r.into_string().unwrap_or_default();
            Ok(FetchResult { status, body: text })
        }
        Err(e) => Err(format!("{e}")),
    }
}

#[derive(Serialize)]
struct DownloadResult {
    path: String,
    size: u64,
}
#[tauri::command]
fn download_file(app: tauri::AppHandle, url: String, filename: String) -> Result<DownloadResult, String> {
    let dir = app
        .path()
        .download_dir()
        .unwrap_or_else(|_| std::env::temp_dir());
    let _ = std::fs::create_dir_all(&dir);
    let safe: String = filename
        .chars()
        .map(|c| if "/\\:*?\"<>|".contains(c) { '_' } else { c })
        .collect();
    let dest = dir.join(if safe.is_empty() { "download".into() } else { safe });
    let agent = http_agent(600);
    let resp = agent.get(&url).call().map_err(|e| format!("{e}"))?;
    let mut f = std::fs::File::create(&dest).map_err(|e| e.to_string())?;
    let size = std::io::copy(&mut resp.into_reader(), &mut f).map_err(|e| e.to_string())?;
    Ok(DownloadResult {
        path: dest.to_string_lossy().into_owned(),
        size,
    })
}

// ---------- filesystem (file viewer / extensions) ----------
#[derive(Serialize)]
struct FsInfo {
    path: String,
    name: String,
    size: u64,
    modified_ms: u64,
    is_dir: bool,
}
fn info_of(p: &Path) -> FsInfo {
    let md = std::fs::metadata(p).ok();
    FsInfo {
        path: p.to_string_lossy().into_owned(),
        name: p
            .file_name()
            .map(|s| s.to_string_lossy().into_owned())
            .unwrap_or_else(|| p.to_string_lossy().into_owned()),
        size: md.as_ref().map(|m| m.len()).unwrap_or(0),
        modified_ms: md
            .and_then(|m| m.modified().ok())
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0),
        is_dir: p.is_dir(),
    }
}
#[tauri::command]
fn fs_info(path: String) -> Result<FsInfo, String> {
    let p = Path::new(&path);
    if !p.exists() {
        return Err(format!("檔案不存在: {path}"));
    }
    Ok(info_of(p))
}
#[tauri::command]
fn fs_list(path: String) -> Result<Vec<FsInfo>, String> {
    let mut out = Vec::new();
    for e in std::fs::read_dir(&path).map_err(|e| e.to_string())? {
        if let Ok(e) = e {
            out.push(info_of(&e.path()));
        }
    }
    out.sort_by(|a, b| b.is_dir.cmp(&a.is_dir).then(a.name.cmp(&b.name)));
    Ok(out)
}
#[tauri::command]
fn fs_read_b64(path: String, max_bytes: Option<u64>) -> Result<String, String> {
    let max = max_bytes.unwrap_or(64 * 1024 * 1024);
    let md = std::fs::metadata(&path).map_err(|e| e.to_string())?;
    if md.len() > max {
        return Err(format!("檔案太大 ({} bytes > {} 上限)", md.len(), max));
    }
    let data = std::fs::read(&path).map_err(|e| e.to_string())?;
    Ok(B64.encode(data))
}
#[tauri::command]
fn app_file_write(app: tauri::AppHandle, name: String, text: String) -> Result<(), String> {
    let safe: String = name
        .chars()
        .map(|c| if "/\\".contains(c) { '_' } else { c })
        .collect();
    std::fs::write(app_data(&app).join(safe), text).map_err(|e| e.to_string())
}
#[tauri::command]
fn app_file_read(app: tauri::AppHandle, name: String) -> String {
    let safe: String = name
        .chars()
        .map(|c| if "/\\".contains(c) { '_' } else { c })
        .collect();
    std::fs::read_to_string(app_data(&app).join(safe)).unwrap_or_default()
}

// ---------- extensions: unzip .zip/.crx/folder into app-data ----------
fn crx_zip_offset(data: &[u8]) -> usize {
    // CRX3: "Cr24" + version(4) + header_len(4) + header; CRX2: + pubkey_len + sig_len
    if data.len() > 12 && &data[0..4] == b"Cr24" {
        let ver = u32::from_le_bytes(data[4..8].try_into().unwrap());
        if ver == 3 {
            let hlen = u32::from_le_bytes(data[8..12].try_into().unwrap()) as usize;
            return 12 + hlen;
        }
        if ver == 2 && data.len() > 16 {
            let pk = u32::from_le_bytes(data[8..12].try_into().unwrap()) as usize;
            let sg = u32::from_le_bytes(data[12..16].try_into().unwrap()) as usize;
            return 16 + pk + sg;
        }
    }
    0
}
fn ext_id_from_name(name: &str) -> String {
    let mut h = Sha256::new();
    h.update(name.as_bytes());
    let d = h.finalize();
    d[..16]
        .iter()
        .flat_map(|b| [b >> 4, b & 15])
        .map(|n| (b'a' + n) as char)
        .collect()
}
#[derive(Serialize)]
struct ExtInfo {
    id: String,
    dir: String,
    manifest: String,
}
fn finish_ext_install(app: &tauri::AppHandle, staging: &Path) -> Result<ExtInfo, String> {
    // find manifest.json at root or one level down
    let mut root = staging.to_path_buf();
    if !root.join("manifest.json").exists() {
        let mut found = None;
        if let Ok(rd) = std::fs::read_dir(staging) {
            for e in rd.flatten() {
                if e.path().join("manifest.json").exists() {
                    found = Some(e.path());
                    break;
                }
            }
        }
        root = found.ok_or("找不到 manifest.json，這不是有效的擴充功能（已取消匯入，沒有默默跳過）")?;
    }
    let manifest = std::fs::read_to_string(root.join("manifest.json"))
        .map_err(|e| format!("manifest.json 讀取失敗: {e}"))?;
    let v: serde_json::Value =
        serde_json::from_str(&manifest).map_err(|e| format!("manifest.json 解析失敗: {e}"))?;
    let name = v["name"].as_str().unwrap_or("extension").to_string();
    let id = ext_id_from_name(&format!("{name}-{}", v["version"].as_str().unwrap_or("")));
    let dest = app_data(app).join("extensions").join(&id);
    let _ = std::fs::remove_dir_all(&dest);
    std::fs::create_dir_all(dest.parent().unwrap()).map_err(|e| e.to_string())?;
    copy_dir(&root, &dest)?;
    Ok(ExtInfo {
        id,
        dir: dest.to_string_lossy().into_owned(),
        manifest,
    })
}
fn copy_dir(src: &Path, dst: &Path) -> Result<(), String> {
    std::fs::create_dir_all(dst).map_err(|e| e.to_string())?;
    for e in std::fs::read_dir(src).map_err(|e| e.to_string())?.flatten() {
        let to = dst.join(e.file_name());
        if e.path().is_dir() {
            copy_dir(&e.path(), &to)?;
        } else {
            std::fs::copy(e.path(), &to).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}
#[tauri::command]
fn ext_install_path(app: tauri::AppHandle, path: String) -> Result<ExtInfo, String> {
    let p = Path::new(&path);
    if p.is_dir() {
        return finish_ext_install(&app, p);
    }
    let data = std::fs::read(p).map_err(|e| format!("讀取失敗: {e}"))?;
    ext_install_bytes(&app, &data)
}
fn ext_install_bytes(app: &tauri::AppHandle, data: &[u8]) -> Result<ExtInfo, String> {
    let off = crx_zip_offset(data);
    let staging = app_data(app).join("ext-staging");
    let _ = std::fs::remove_dir_all(&staging);
    std::fs::create_dir_all(&staging).map_err(|e| e.to_string())?;
    let mut zip = zip::ZipArchive::new(std::io::Cursor::new(&data[off..]))
        .map_err(|e| format!("不是有效的 .zip/.crx（解壓失敗）: {e}"))?;
    for i in 0..zip.len() {
        let mut f = zip.by_index(i).map_err(|e| e.to_string())?;
        let Some(rel) = f.enclosed_name().map(|p| p.to_path_buf()) else {
            continue;
        };
        let out = staging.join(rel);
        if f.is_dir() {
            let _ = std::fs::create_dir_all(&out);
        } else {
            if let Some(parent) = out.parent() {
                let _ = std::fs::create_dir_all(parent);
            }
            let mut buf = Vec::new();
            f.read_to_end(&mut buf).map_err(|e| e.to_string())?;
            std::fs::write(&out, buf).map_err(|e| e.to_string())?;
        }
    }
    finish_ext_install(app, &staging)
}
#[tauri::command]
fn ext_install_b64(app: tauri::AppHandle, data_b64: String) -> Result<ExtInfo, String> {
    let data = B64
        .decode(data_b64.as_bytes())
        .map_err(|e| format!("base64 解碼失敗: {e}"))?;
    ext_install_bytes(&app, &data)
}
#[tauri::command]
fn ext_list(app: tauri::AppHandle) -> Vec<ExtInfo> {
    let base = app_data(&app).join("extensions");
    let mut out = Vec::new();
    if let Ok(rd) = std::fs::read_dir(&base) {
        for e in rd.flatten() {
            if let Ok(manifest) = std::fs::read_to_string(e.path().join("manifest.json")) {
                out.push(ExtInfo {
                    id: e.file_name().to_string_lossy().into_owned(),
                    dir: e.path().to_string_lossy().into_owned(),
                    manifest,
                });
            }
        }
    }
    out
}
#[tauri::command]
fn ext_remove(app: tauri::AppHandle, id: String) -> Result<(), String> {
    let safe: String = id.chars().filter(|c| c.is_ascii_alphanumeric()).collect();
    std::fs::remove_dir_all(app_data(&app).join("extensions").join(safe))
        .map_err(|e| e.to_string())
}
#[tauri::command]
fn ext_read_b64(app: tauri::AppHandle, id: String, rel: String) -> Result<String, String> {
    let safe_id: String = id.chars().filter(|c| c.is_ascii_alphanumeric()).collect();
    let base = app_data(&app).join("extensions").join(safe_id);
    let p = base.join(rel.trim_start_matches('/'));
    if !p.starts_with(&base) {
        return Err("路徑不合法".into());
    }
    let data = std::fs::read(&p).map_err(|e| e.to_string())?;
    if data.len() > 16 * 1024 * 1024 {
        return Err("檔案太大".into());
    }
    Ok(B64.encode(data))
}

// ---------- VPN: tcp ping, upstream tunnel, local SOCKS5 bridge ----------
#[tauri::command]
fn tcp_ping(host: String, port: u16, timeout_ms: Option<u64>) -> i64 {
    let t0 = Instant::now();
    let addrs: Vec<_> = match (host.as_str(), port).to_socket_addrs() {
        Ok(a) => a.collect(),
        Err(_) => return -1,
    };
    for a in addrs {
        if TcpStream::connect_timeout(&a, Duration::from_millis(timeout_ms.unwrap_or(4000))).is_ok() {
            return t0.elapsed().as_millis() as i64;
        }
    }
    -1
}
fn connect_upstream(
    kind: &str,
    host: &str,
    port: u16,
    user: &str,
    pass: &str,
    target_host: &str,
    target_port: u16,
) -> Result<TcpStream, String> {
    let addr = (host, port)
        .to_socket_addrs()
        .map_err(|e| e.to_string())?
        .next()
        .ok_or("DNS 解析失敗")?;
    let mut s = TcpStream::connect_timeout(&addr, Duration::from_secs(8))
        .map_err(|e| format!("連不上節點: {e}"))?;
    s.set_read_timeout(Some(Duration::from_secs(10))).ok();
    match kind {
        "socks" | "socks5" => {
            if user.is_empty() {
                s.write_all(&[5, 1, 0]).map_err(|e| e.to_string())?;
                let mut r = [0u8; 2];
                s.read_exact(&mut r).map_err(|e| e.to_string())?;
                if r[1] != 0 {
                    return Err("SOCKS5 伺服器要求帳密".into());
                }
            } else {
                s.write_all(&[5, 2, 0, 2]).map_err(|e| e.to_string())?;
                let mut r = [0u8; 2];
                s.read_exact(&mut r).map_err(|e| e.to_string())?;
                if r[1] == 2 {
                    let mut auth = vec![1u8, user.len() as u8];
                    auth.extend(user.as_bytes());
                    auth.push(pass.len() as u8);
                    auth.extend(pass.as_bytes());
                    s.write_all(&auth).map_err(|e| e.to_string())?;
                    let mut ar = [0u8; 2];
                    s.read_exact(&mut ar).map_err(|e| e.to_string())?;
                    if ar[1] != 0 {
                        return Err("SOCKS5 帳密錯誤".into());
                    }
                }
            }
            let mut req = vec![5, 1, 0, 3, target_host.len() as u8];
            req.extend(target_host.as_bytes());
            req.extend(target_port.to_be_bytes());
            s.write_all(&req).map_err(|e| e.to_string())?;
            let mut h = [0u8; 4];
            s.read_exact(&mut h).map_err(|e| e.to_string())?;
            if h[1] != 0 {
                return Err(format!("SOCKS5 連線被拒 (code {})", h[1]));
            }
            let skip = match h[3] {
                1 => 4 + 2,
                3 => {
                    let mut l = [0u8; 1];
                    s.read_exact(&mut l).map_err(|e| e.to_string())?;
                    l[0] as usize + 2
                }
                4 => 16 + 2,
                _ => return Err("SOCKS5 回應格式錯誤".into()),
            };
            let mut buf = vec![0u8; skip];
            s.read_exact(&mut buf).map_err(|e| e.to_string())?;
            Ok(s)
        }
        "http" | "https" => {
            let mut req = format!(
                "CONNECT {target_host}:{target_port} HTTP/1.1\r\nHost: {target_host}:{target_port}\r\n"
            );
            if !user.is_empty() {
                req += &format!(
                    "Proxy-Authorization: Basic {}\r\n",
                    B64.encode(format!("{user}:{pass}"))
                );
            }
            req += "\r\n";
            s.write_all(req.as_bytes()).map_err(|e| e.to_string())?;
            let mut buf = Vec::new();
            let mut byte = [0u8; 1];
            while !buf.ends_with(b"\r\n\r\n") && buf.len() < 8192 {
                if s.read(&mut byte).map_err(|e| e.to_string())? == 0 {
                    break;
                }
                buf.push(byte[0]);
            }
            let head = String::from_utf8_lossy(&buf);
            if head.contains(" 200") {
                Ok(s)
            } else {
                Err(format!("HTTP 代理拒絕: {}", head.lines().next().unwrap_or("")))
            }
        }
        other => Err(format!(
            "{other} 協議在 Rust bata 尚無內建核心（需外部核心），不假裝連線"
        )),
    }
}
#[tauri::command]
fn proxy_test(
    kind: String,
    host: String,
    port: u16,
    user: Option<String>,
    pass: Option<String>,
) -> Result<i64, String> {
    let t0 = Instant::now();
    let mut s = connect_upstream(
        &kind,
        &host,
        port,
        user.as_deref().unwrap_or(""),
        pass.as_deref().unwrap_or(""),
        "example.com",
        80,
    )?;
    s.write_all(b"GET / HTTP/1.0\r\nHost: example.com\r\n\r\n")
        .map_err(|e| e.to_string())?;
    let mut buf = [0u8; 64];
    let n = s.read(&mut buf).map_err(|e| e.to_string())?;
    if n == 0 {
        return Err("節點有連上但目標無回應".into());
    }
    Ok(t0.elapsed().as_millis() as i64)
}
// Local SOCKS5 bridge: WebView proxy_url -> 127.0.0.1:<port> -> upstream node.
static BRIDGE: Mutex<Option<u16>> = Mutex::new(None);
#[tauri::command]
fn vpn_bridge_start(
    kind: String,
    host: String,
    port: u16,
    user: Option<String>,
    pass: Option<String>,
) -> Result<u16, String> {
    // verify upstream first so failure is honest, not silent
    let _ = connect_upstream(
        &kind,
        &host,
        port,
        user.as_deref().unwrap_or(""),
        pass.as_deref().unwrap_or(""),
        "example.com",
        80,
    )?;
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    let local_port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let (user, pass) = (user.unwrap_or_default(), pass.unwrap_or_default());
    std::thread::spawn(move || {
        for conn in listener.incoming() {
            let Ok(mut client) = conn else { continue };
            let (kind, host, user, pass) = (kind.clone(), host.clone(), user.clone(), pass.clone());
            std::thread::spawn(move || {
                let _ = bridge_one(&mut client, &kind, &host, port, &user, &pass);
            });
        }
    });
    *BRIDGE.lock().unwrap() = Some(local_port);
    Ok(local_port)
}
fn bridge_one(
    client: &mut TcpStream,
    kind: &str,
    host: &str,
    port: u16,
    user: &str,
    pass: &str,
) -> Result<(), String> {
    let mut h = [0u8; 2];
    client.read_exact(&mut h).map_err(|e| e.to_string())?;
    if h[0] != 5 {
        return Err("not socks5".into());
    }
    let mut methods = vec![0u8; h[1] as usize];
    client.read_exact(&mut methods).map_err(|e| e.to_string())?;
    client.write_all(&[5, 0]).map_err(|e| e.to_string())?;
    let mut req = [0u8; 4];
    client.read_exact(&mut req).map_err(|e| e.to_string())?;
    let (thost, tport) = match req[3] {
        1 => {
            let mut ip = [0u8; 4];
            client.read_exact(&mut ip).map_err(|e| e.to_string())?;
            let mut pb = [0u8; 2];
            client.read_exact(&mut pb).map_err(|e| e.to_string())?;
            (
                format!("{}.{}.{}.{}", ip[0], ip[1], ip[2], ip[3]),
                u16::from_be_bytes(pb),
            )
        }
        3 => {
            let mut l = [0u8; 1];
            client.read_exact(&mut l).map_err(|e| e.to_string())?;
            let mut name = vec![0u8; l[0] as usize];
            client.read_exact(&mut name).map_err(|e| e.to_string())?;
            let mut pb = [0u8; 2];
            client.read_exact(&mut pb).map_err(|e| e.to_string())?;
            (
                String::from_utf8_lossy(&name).into_owned(),
                u16::from_be_bytes(pb),
            )
        }
        _ => return Err("unsupported atyp".into()),
    };
    let mut upstream = connect_upstream(kind, host, port, user, pass, &thost, tport)?;
    client
        .write_all(&[5, 0, 0, 1, 127, 0, 0, 1, 0, 0])
        .map_err(|e| e.to_string())?;
    let mut c2 = client.try_clone().map_err(|e| e.to_string())?;
    let mut u2 = upstream.try_clone().map_err(|e| e.to_string())?;
    let t = std::thread::spawn(move || {
        let _ = std::io::copy(&mut c2, &mut u2);
    });
    let _ = std::io::copy(&mut upstream, client);
    let _ = t.join();
    Ok(())
}

// ---------- secret store (API keys / vault ciphertext) ----------
// Honest scope: values are XOR-stream encrypted with a per-install key file
// in app-data (not an OS keyring). The password vault itself is AES-GCM in
// the frontend with the user's master password; only ciphertext lands here.
fn secret_key(app: &tauri::AppHandle) -> Vec<u8> {
    let p = app_data(app).join(".secret-key");
    if let Ok(k) = std::fs::read(&p) {
        if k.len() >= 32 {
            return k;
        }
    }
    let seed = format!(
        "{}-{}-{}",
        std::process::id(),
        bench_ready(),
        app_data(app).display()
    );
    let mut h = Sha256::new();
    h.update(seed.as_bytes());
    let k = h.finalize().to_vec();
    let _ = std::fs::write(&p, &k);
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&p, std::fs::Permissions::from_mode(0o600));
    }
    k
}
fn xor_stream(key: &[u8], nonce: &[u8], data: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(data.len());
    let mut counter = 0u32;
    while out.len() < data.len() {
        let mut h = Sha256::new();
        h.update(key);
        h.update(nonce);
        h.update(counter.to_be_bytes());
        let block = h.finalize();
        for b in block.iter() {
            if out.len() >= data.len() {
                break;
            }
            out.push(data[out.len()] ^ b);
        }
        counter += 1;
    }
    out
}
fn secrets_path(app: &tauri::AppHandle) -> PathBuf {
    app_data(app).join("secrets.json")
}
fn load_secrets(app: &tauri::AppHandle) -> HashMap<String, String> {
    std::fs::read_to_string(secrets_path(app))
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}
#[tauri::command]
fn secret_set(app: tauri::AppHandle, name: String, value: String) -> Result<(), String> {
    let key = secret_key(&app);
    let nonce = bench_ready().to_be_bytes();
    let enc = xor_stream(&key, &nonce, value.as_bytes());
    let mut map = load_secrets(&app);
    map.insert(
        name,
        format!("{}:{}", B64.encode(nonce), B64.encode(enc)),
    );
    std::fs::write(
        secrets_path(&app),
        serde_json::to_string(&map).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())
}
#[tauri::command]
fn secret_get(app: tauri::AppHandle, name: String) -> String {
    let map = load_secrets(&app);
    let Some(v) = map.get(&name) else { return String::new() };
    let Some((n, e)) = v.split_once(':') else { return String::new() };
    let (Ok(nonce), Ok(enc)) = (B64.decode(n), B64.decode(e)) else {
        return String::new();
    };
    String::from_utf8_lossy(&xor_stream(&secret_key(&app), &nonce, &enc)).into_owned()
}
#[tauri::command]
fn secret_delete(app: tauri::AppHandle, name: String) -> Result<bool, String> {
    let mut map = load_secrets(&app);
    let existed = map.remove(&name).is_some();
    std::fs::write(
        secrets_path(&app),
        serde_json::to_string(&map).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    Ok(existed)
}
#[tauri::command]
fn secret_list(app: tauri::AppHandle) -> Vec<String> {
    load_secrets(&app).into_keys().collect()
}

// ---------- perf / notify / misc ----------
#[derive(Serialize)]
struct PerfInfo {
    rss_kb: u64,
    processes: u32,
    version: String,
}
#[tauri::command]
fn perf_info() -> PerfInfo {
    // Linux: sum RSS of self + descendants via /proc. Other OS: self only (0 = unknown).
    let mut rss = 0u64;
    let mut procs = 0u32;
    #[cfg(target_os = "linux")]
    {
        let me = std::process::id();
        let mut family = vec![me];
        if let Ok(rd) = std::fs::read_dir("/proc") {
            let mut ppid: HashMap<u32, u32> = HashMap::new();
            for e in rd.flatten() {
                if let Ok(pid) = e.file_name().to_string_lossy().parse::<u32>() {
                    if let Ok(stat) = std::fs::read_to_string(e.path().join("stat")) {
                        let parts: Vec<&str> = stat.rsplit(") ").next().unwrap_or("").split(' ').collect();
                        if let Some(pp) = parts.get(1).and_then(|s| s.parse::<u32>().ok()) {
                            ppid.insert(pid, pp);
                        }
                    }
                }
            }
            let mut grew = true;
            while grew {
                grew = false;
                for (pid, pp) in &ppid {
                    if family.contains(pp) && !family.contains(pid) {
                        family.push(*pid);
                        grew = true;
                    }
                }
            }
            for pid in &family {
                if let Ok(status) = std::fs::read_to_string(format!("/proc/{pid}/status")) {
                    for line in status.lines() {
                        if let Some(v) = line.strip_prefix("VmRSS:") {
                            rss += v
                                .trim()
                                .trim_end_matches("kB")
                                .trim()
                                .parse::<u64>()
                                .unwrap_or(0);
                            procs += 1;
                        }
                    }
                }
            }
        }
    }
    PerfInfo {
        rss_kb: rss,
        processes: procs,
        version: VERSION.into(),
    }
}
#[tauri::command]
fn system_notify(title: String, body: String) -> bool {
    #[cfg(target_os = "linux")]
    {
        return std::process::Command::new("notify-send")
            .args([&title, &body])
            .spawn()
            .is_ok();
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = (title, body);
        false // Windows: frontend uses Web Notification API; honest false here
    }
}

fn main() {
    tauri::Builder::default()
        .manage(Mutex::new(PageState {
            created: false,
            bounds: (0.0, 92.0, 1280.0, 708.0),
            proxy: String::new(),
            init_script: String::new(),
        }))
        .setup(|app| {
            // system tray (best-effort; headless VM may have no tray host)
            use tauri::menu::{Menu, MenuItem};
            use tauri::tray::TrayIconBuilder;
            let show = MenuItem::with_id(app, "show", "顯示 Ah yoo~ Rust Browser", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "結束", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &quit])?;
            let _ = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("Ah yoo~ Rust Browser v0.3.4-[bata]")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(w) = app.get_window("main") {
                            let _ = w.show();
                            let _ = w.set_focus();
                        }
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .build(app);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            page_open,
            page_hide,
            page_show,
            page_bounds,
            page_nav,
            page_url,
            page_eval,
            page_set_init_script,
            bench_ready,
            initial_hash,
            host_fetch,
            download_file,
            fs_info,
            fs_list,
            fs_read_b64,
            app_file_write,
            app_file_read,
            ext_install_path,
            ext_install_b64,
            ext_list,
            ext_remove,
            ext_read_b64,
            tcp_ping,
            proxy_test,
            vpn_bridge_start,
            secret_set,
            secret_get,
            secret_delete,
            secret_list,
            perf_info,
            system_notify
        ])
        .run(tauri::generate_context!())
        .expect("error while running Ah yoo~ Rust Browser");
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn crx3_offset() {
        let mut d = b"Cr24".to_vec();
        d.extend(3u32.to_le_bytes());
        d.extend(5u32.to_le_bytes());
        d.extend(b"12345PK\x03\x04");
        assert_eq!(crx_zip_offset(&d), 17);
        assert_eq!(crx_zip_offset(b"PK\x03\x04"), 0);
    }
    #[test]
    fn xor_roundtrip() {
        let enc = xor_stream(b"key", b"nonce", b"hello ah yoo~");
        assert_ne!(enc, b"hello ah yoo~");
        assert_eq!(xor_stream(b"key", b"nonce", &enc), b"hello ah yoo~");
    }
    #[test]
    fn ext_id_shape() {
        let id = ext_id_from_name("test-1.0");
        assert_eq!(id.len(), 32);
        assert!(id.chars().all(|c| ('a'..='p').contains(&c)));
    }
    #[test]
    fn tcp_ping_closed_port_is_minus_one() {
        assert_eq!(tcp_ping("127.0.0.1".into(), 9, Some(300)), -1);
    }
}
