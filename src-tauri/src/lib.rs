use serde::Serialize;
use std::collections::hash_map::RandomState;
use std::env;
use std::fs::{self, File, OpenOptions};
use std::hash::{BuildHasher, Hasher};
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager, RunEvent, State, WindowEvent};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopRuntimeInfo {
    pub is_desktop: bool,
    pub runtime_mode: String,
    pub app_version: String,
    pub backend_url: Option<String>,
    pub backend_port: Option<u16>,
    pub backend_token: Option<String>,
    pub backend_status: String,
    pub backend_error: Option<String>,
    pub data_dir: Option<String>,
    pub logs_dir: Option<String>,
    pub backups_dir: Option<String>,
    pub env_file_path: Option<String>,
    pub webview2_version: Option<String>,
    pub is_minimized: bool,
    pub is_focused: bool,
    pub is_fullscreen: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopBackupFileEntry {
    pub name: String,
    pub size_bytes: u64,
    pub modified_ms: u64,
}

struct RuntimePaths {
    is_portable: bool,
    exe_dir: PathBuf,
    data_dir: PathBuf,
    logs_dir: PathBuf,
    backups_dir: PathBuf,
    webview2_dir: PathBuf,
    env_file_path: PathBuf,
    lock_file_path: PathBuf,
}

struct SidecarInner {
    child: Option<Child>,
    backend_port: Option<u16>,
    backend_token: String,
    backend_status: String,
    backend_error: Option<String>,
    has_pending_work: bool,
    close_reason: String,
    force_close: bool,
}

struct DesktopState {
    paths: RuntimePaths,
    webview2_version: Option<String>,
    inner: Mutex<SidecarInner>,
}

impl Drop for DesktopState {
    fn drop(&mut self) {
        if let Ok(mut guard) = self.inner.lock() {
            terminate_child(&mut guard.child);
        }
        let _ = fs::remove_file(&self.paths.lock_file_path);
    }
}

fn terminate_child(child_opt: &mut Option<Child>) {
    if let Some(mut child) = child_opt.take() {
        #[cfg(windows)]
        {
            let pid = child.id();
            let _ = Command::new("taskkill")
                .args(["/PID", &pid.to_string(), "/T", "/F"])
                .creation_flags(CREATE_NO_WINDOW)
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .status();
        }
        let _ = child.kill();
        let _ = child.wait();
    }
}

fn generate_ephemeral_token() -> String {
    let mut out = String::with_capacity(48);
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let pid = std::process::id() as u128;
    for round in 0..3u64 {
        let mut h = RandomState::new().build_hasher();
        h.write_u128(nanos ^ ((round as u128) << 40) ^ pid);
        out.push_str(&format!("{:016x}", h.finish()));
    }
    out
}

fn resolve_runtime_paths() -> RuntimePaths {
    let exe_path = env::current_exe().unwrap_or_else(|_| PathBuf::from("."));
    let exe_dir = exe_path
        .parent()
        .map(Path::to_path_buf)
        .unwrap_or_else(|| PathBuf::from("."));

    let portable_flag_exists = exe_dir.join("portable.flag").exists();
    let is_portable = cfg!(feature = "portable") || portable_flag_exists;

    let base_root = if is_portable {
        exe_dir.clone()
    } else {
        resolve_standard_app_data_root().unwrap_or_else(|| exe_dir.clone())
    };

    let data_dir = base_root.join("data");
    let logs_dir = if is_portable {
        exe_dir.join("logs")
    } else {
        base_root.join("logs")
    };
    let backups_dir = data_dir.join("backups");
    let webview2_dir = data_dir.join("webview2");
    let env_file_path = data_dir.join(".env");
    let lock_file_path = data_dir.join("instance.lock");

    RuntimePaths {
        is_portable,
        exe_dir,
        data_dir,
        logs_dir,
        backups_dir,
        webview2_dir,
        env_file_path,
        lock_file_path,
    }
}

fn resolve_standard_app_data_root() -> Option<PathBuf> {
    #[cfg(windows)]
    {
        if let Ok(local_app_data) = env::var("LOCALAPPDATA") {
            let trimmed = local_app_data.trim();
            if !trimmed.is_empty() {
                return Some(PathBuf::from(trimmed).join("VirtualOfficeAI"));
            }
        }
    }
    if let Ok(home) = env::var("HOME") {
        let trimmed = home.trim();
        if !trimmed.is_empty() {
            return Some(PathBuf::from(trimmed).join(".virtual-office-ai"));
        }
    }
    None
}

fn ensure_runtime_directories_and_env(paths: &RuntimePaths) {
    let _ = fs::create_dir_all(&paths.data_dir);
    let _ = fs::create_dir_all(&paths.logs_dir);
    let _ = fs::create_dir_all(&paths.backups_dir);
    let _ = fs::create_dir_all(&paths.webview2_dir);

    if !paths.env_file_path.exists() {
        let starter_env = concat!(
            "# Virtual Office AI — Konfigurasi Environment Lokal\n",
            "# File ini hanya dibaca oleh backend Node.js lokal (127.0.0.1) dan tidak pernah dikirim ke browser.\n",
            "#\n",
            "# Opsional: Isi API Key Gemini Free Tier (Google AI Studio) untuk AI Live.\n",
            "# Biarkan kosong untuk berjalan 100% gratis dengan Offline Mock AI.\n",
            "GEMINI_API_KEY=\n",
        );
        let _ = fs::write(&paths.env_file_path, starter_env);
    }
}

fn is_pid_alive(pid: u32) -> bool {
    if pid == 0 || pid == std::process::id() {
        return false;
    }
    #[cfg(windows)]
    {
        let output = Command::new("tasklist")
            .args(["/FI", &format!("PID eq {}", pid), "/NH"])
            .creation_flags(CREATE_NO_WINDOW)
            .output();
        if let Ok(res) = output {
            let text = String::from_utf8_lossy(&res.stdout);
            return text.contains(&pid.to_string());
        }
        return false;
    }
    #[cfg(not(windows))]
    {
        Path::new(&format!("/proc/{}", pid)).exists()
    }
}

fn acquire_single_instance_lock(lock_path: &Path) -> Result<(), String> {
    for _ in 0..2 {
        match OpenOptions::new().write(true).create_new(true).open(lock_path) {
            Ok(mut file) => {
                let _ = write!(file, "{}", std::process::id());
                return Ok(());
            }
            Err(_) => {
                let existing = fs::read_to_string(lock_path).unwrap_or_default();
                let pid = existing.trim().parse::<u32>().unwrap_or(0);
                if is_pid_alive(pid) {
                    return Err(format!(
                        "Virtual Office AI sudah berjalan (PID {}). Tutup jendela sebelumnya terlebih dahulu.",
                        pid
                    ));
                }
                let _ = fs::remove_file(lock_path);
            }
        }
    }
    Ok(())
}

fn detect_webview2_version() -> Option<String> {
    #[cfg(windows)]
    {
        let reg_keys = [
            r"HKLM\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}",
            r"HKLM\SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}",
            r"HKCU\SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}",
        ];
        for key in reg_keys {
            if let Ok(output) = Command::new("reg")
                .args(["query", key, "/v", "pv"])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
            {
                if output.status.success() {
                    let stdout = String::from_utf8_lossy(&output.stdout);
                    for line in stdout.lines() {
                        if line.contains("pv") && line.contains("REG_SZ") {
                            if let Some(ver) = line.split("REG_SZ").nth(1) {
                                let trimmed = ver.trim();
                                if !trimmed.is_empty() && trimmed != "0.0.0.0" {
                                    return Some(trimmed.to_string());
                                }
                            }
                        }
                    }
                }
            }
        }
        return None;
    }
    #[cfg(not(windows))]
    {
        Some("dev-host".to_string())
    }
}

#[cfg(windows)]
fn show_native_error_dialog(title: &str, message: &str) {
    #[link(name = "user32")]
    extern "system" {
        fn MessageBoxW(hwnd: isize, text: *const u16, caption: *const u16, u_type: u32) -> i32;
    }
    let mut text_wide: Vec<u16> = message.encode_utf16().collect();
    text_wide.push(0);
    let mut title_wide: Vec<u16> = title.encode_utf16().collect();
    title_wide.push(0);
    unsafe {
        MessageBoxW(0, text_wide.as_ptr(), title_wide.as_ptr(), 0x0000_0010);
    }
}

#[cfg(not(windows))]
fn show_native_error_dialog(title: &str, message: &str) {
    eprintln!("[{}] {}", title, message);
}

fn find_free_loopback_port() -> Result<u16, String> {
    let listener = TcpListener::bind("127.0.0.1:0")
        .map_err(|e| format!("Gagal mencari port localhost bebas: {}", e))?;
    let port = listener
        .local_addr()
        .map_err(|e| format!("Gagal membaca port lokal: {}", e))?
        .port();
    drop(listener);
    Ok(port)
}

fn resolve_node_executable(exe_dir: &Path) -> PathBuf {
    let candidates = [
        exe_dir.join("runtime").join("node.exe"),
        exe_dir.join("resources").join("runtime").join("node.exe"),
        exe_dir.join("runtime").join("node"),
        exe_dir.join("resources").join("runtime").join("node"),
    ];
    for candidate in candidates {
        if candidate.exists() {
            return candidate;
        }
    }
    #[cfg(windows)]
    {
        PathBuf::from("node.exe")
    }
    #[cfg(not(windows))]
    {
        PathBuf::from("node")
    }
}

fn resolve_sidecar_script(exe_dir: &Path) -> Option<PathBuf> {
    let candidates = [
        exe_dir.join("backend").join("server.cjs"),
        exe_dir.join("resources").join("backend").join("server.cjs"),
        exe_dir.join("resources").join("resources").join("backend").join("server.cjs"),
        exe_dir.join("..").join("resources").join("backend").join("server.cjs"),
        PathBuf::from("src-tauri/resources/backend/server.cjs"),
    ];
    for candidate in candidates {
        if candidate.exists() {
            return Some(candidate);
        }
    }
    None
}

fn probe_loopback_health(port: u16) -> bool {
    let addr: SocketAddr = match format!("127.0.0.1:{}", port).parse() {
        Ok(a) => a,
        Err(_) => return false,
    };
    let mut stream = match TcpStream::connect_timeout(&addr, Duration::from_millis(250)) {
        Ok(s) => s,
        Err(_) => return false,
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(500)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(500)));
    let req = format!(
        "GET /api/ai/health HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nConnection: close\r\n\r\n",
        port
    );
    if stream.write_all(req.as_bytes()).is_err() {
        return false;
    }
    let mut buf = [0u8; 512];
    match stream.read(&mut buf) {
        Ok(n) if n > 0 => {
            let head = String::from_utf8_lossy(&buf[..n]);
            head.starts_with("HTTP/1.1 200") || head.starts_with("HTTP/1.0 200")
        }
        _ => false,
    }
}

fn spawn_and_wait_sidecar(paths: &RuntimePaths, token: &str) -> Result<(Child, u16), String> {
    let port = find_free_loopback_port()?;
    let node_bin = resolve_node_executable(&paths.exe_dir);
    let script_path = resolve_sidecar_script(&paths.exe_dir).ok_or_else(|| {
        "Bundle backend server.cjs tidak ditemukan di folder aplikasi (backend/ atau resources/backend/)."
            .to_string()
    })?;

    let log_file_path = paths.logs_dir.join("backend.log");
    let stdout_file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(&log_file_path)
        .map_err(|e| format!("Gagal membuka file log backend: {}", e))?;
    let stderr_file = stdout_file
        .try_clone()
        .map_err(|e| format!("Gagal menduplikasi handle log backend: {}", e))?;

    let mut cmd = Command::new(&node_bin);
    cmd.arg(&script_path)
        .current_dir(&paths.data_dir)
        .env("NODE_ENV", "production")
        .env("PORT", port.to_string())
        .env("VO_LOCAL_ONLY", "1")
        .env("VO_DESKTOP_MODE", "1")
        .env("VO_DISABLE_STATIC", "1")
        .env("VO_DISABLE_VITE", "1")
        .env("VO_SIDECAR_AUTOSTART", "1")
        .env(
            "VO_PORTABLE_MODE",
            if paths.is_portable { "1" } else { "0" },
        )
        .env("VO_DATA_DIR", paths.data_dir.to_string_lossy().as_ref())
        .env("VO_DESKTOP_TOKEN", token)
        .stdout(Stdio::from(stdout_file))
        .stderr(Stdio::from(stderr_file));

    #[cfg(windows)]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let mut child = cmd.spawn().map_err(|e| {
        format!(
            "Gagal menjalankan runtime Node.js ({}): {}",
            node_bin.display(),
            e
        )
    })?;

    let deadline = Instant::now() + Duration::from_secs(8);
    while Instant::now() < deadline {
        if let Ok(Some(exit_status)) = child.try_wait() {
            return Err(format!(
                "Sidecar backend berhenti mendadak (exit code: {:?}). Periksa {}.",
                exit_status.code(),
                log_file_path.display()
            ));
        }
        if probe_loopback_health(port) {
            return Ok((child, port));
        }
        std::thread::sleep(Duration::from_millis(120));
    }

    let _ = child.kill();
    let _ = child.wait();
    Err(format!(
        "Backend AI lokal tidak merespons pada 127.0.0.1:{} dalam 8 detik. Periksa {}.",
        port,
        log_file_path.display()
    ))
}

fn build_runtime_info(
    state: &DesktopState,
    window: Option<&tauri::WebviewWindow>,
) -> DesktopRuntimeInfo {
    let guard = state.inner.lock().expect("desktop state poisoned");
    let (is_minimized, is_focused, is_fullscreen) = if let Some(win) = window {
        (
            win.is_minimized().unwrap_or(false),
            win.is_focused().unwrap_or(true),
            win.is_fullscreen().unwrap_or(false),
        )
    } else {
        (false, true, false)
    };

    let backend_url = guard
        .backend_port
        .map(|p| format!("http://127.0.0.1:{}", p));

    DesktopRuntimeInfo {
        is_desktop: true,
        runtime_mode: if state.paths.is_portable {
            "portable".to_string()
        } else {
            "installer".to_string()
        },
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        backend_url,
        backend_port: guard.backend_port,
        backend_token: Some(guard.backend_token.clone()),
        backend_status: guard.backend_status.clone(),
        backend_error: guard.backend_error.clone(),
        data_dir: Some(state.paths.data_dir.to_string_lossy().to_string()),
        logs_dir: Some(state.paths.logs_dir.to_string_lossy().to_string()),
        backups_dir: Some(state.paths.backups_dir.to_string_lossy().to_string()),
        env_file_path: Some(state.paths.env_file_path.to_string_lossy().to_string()),
        webview2_version: state.webview2_version.clone(),
        is_minimized,
        is_focused,
        is_fullscreen,
    }
}

fn sanitize_backup_filename(name: &str) -> Result<String, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() || trimmed.len() > 120 {
        return Err("Nama file backup tidak valid.".to_string());
    }
    if trimmed.contains("..") || trimmed.contains('/') || trimmed.contains('\\') {
        return Err("Nama file backup tidak boleh mengandung path traversal.".to_string());
    }
    if !trimmed
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_')
    {
        return Err("Nama file backup hanya boleh berisi huruf, angka, titik, -, atau _.".to_string());
    }
    if !trimmed.ends_with(".json") {
        return Err("File backup harus berekstensi .json.".to_string());
    }
    Ok(trimmed.to_string())
}

#[tauri::command]
fn get_desktop_runtime_info(
    app: AppHandle,
    state: State<DesktopState>,
) -> DesktopRuntimeInfo {
    let win = app.get_webview_window("main");
    build_runtime_info(&state, win.as_ref())
}

#[tauri::command]
fn restart_backend_sidecar(
    app: AppHandle,
    state: State<DesktopState>,
) -> DesktopRuntimeInfo {
    {
        let mut guard = state.inner.lock().expect("desktop state poisoned");
        terminate_child(&mut guard.child);
        guard.backend_token = generate_ephemeral_token();
        guard.backend_status = "starting".to_string();
        guard.backend_error = None;
        guard.backend_port = None;

        let token = guard.backend_token.clone();
        match spawn_and_wait_sidecar(&state.paths, &token) {
            Ok((child, port)) => {
                guard.child = Some(child);
                guard.backend_port = Some(port);
                guard.backend_status = "ready".to_string();
                guard.backend_error = None;
            }
            Err(err) => {
                guard.backend_status = "error".to_string();
                guard.backend_error = Some(err);
            }
        }
    }
    let win = app.get_webview_window("main");
    build_runtime_info(&state, win.as_ref())
}

#[tauri::command]
fn set_close_guard(state: State<DesktopState>, has_pending_work: bool, reason: String) {
    let mut guard = state.inner.lock().expect("desktop state poisoned");
    guard.has_pending_work = has_pending_work;
    guard.close_reason = reason;
}

#[tauri::command]
fn confirm_app_close(app: AppHandle, state: State<DesktopState>) {
    {
        let mut guard = state.inner.lock().expect("desktop state poisoned");
        guard.force_close = true;
        guard.has_pending_work = false;
    }
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.close();
    } else {
        app.exit(0);
    }
}

#[tauri::command]
fn toggle_fullscreen(app: AppHandle, fullscreen: Option<bool>) -> Result<bool, String> {
    let win = app
        .get_webview_window("main")
        .ok_or_else(|| "Jendela utama tidak ditemukan.".to_string())?;
    let current = win.is_fullscreen().map_err(|e| e.to_string())?;
    let desired = fullscreen.unwrap_or(!current);
    win.set_fullscreen(desired).map_err(|e| e.to_string())?;
    let js = format!(
        "window.dispatchEvent(new CustomEvent('vo-desktop:window-state', {{ detail: {{ isFullscreen: {} }} }}));",
        if desired { "true" } else { "false" }
    );
    let _ = win.eval(&js);
    Ok(desired)
}

#[tauri::command]
fn open_data_dir(state: State<DesktopState>) -> Result<(), String> {
    let dir = &state.paths.data_dir;
    #[cfg(windows)]
    {
        Command::new("explorer")
            .arg(dir)
            .spawn()
            .map_err(|e| format!("Gagal membuka folder data: {}", e))?;
        return Ok(());
    }
    #[cfg(not(windows))]
    {
        Command::new("xdg-open")
            .arg(dir)
            .spawn()
            .map_err(|e| format!("Gagal membuka folder data: {}", e))?;
        Ok(())
    }
}

#[tauri::command]
fn write_desktop_backup(
    state: State<DesktopState>,
    file_name: String,
    json_content: String,
) -> Result<String, String> {
    let safe_name = sanitize_backup_filename(&file_name)?;
    let _ = fs::create_dir_all(&state.paths.backups_dir);
    let target = state.paths.backups_dir.join(&safe_name);
    fs::write(&target, json_content.as_bytes())
        .map_err(|e| format!("Gagal menyimpan file backup: {}", e))?;
    Ok(target.to_string_lossy().to_string())
}

#[tauri::command]
fn list_desktop_backups(
    state: State<DesktopState>,
) -> Result<Vec<DesktopBackupFileEntry>, String> {
    let mut entries = Vec::new();
    let rd = match fs::read_dir(&state.paths.backups_dir) {
        Ok(r) => r,
        Err(_) => return Ok(entries),
    };

    for item in rd.flatten() {
        let path = item.path();
        if !path.is_file() {
            continue;
        }
        let name = item.file_name().to_string_lossy().to_string();
        if !name.ends_with(".json") {
            continue;
        }
        if let Ok(meta) = item.metadata() {
            let modified_ms = meta
                .modified()
                .ok()
                .and_then(|m| m.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);
            entries.push(DesktopBackupFileEntry {
                name,
                size_bytes: meta.len(),
                modified_ms,
            });
        }
    }
    entries.sort_by(|a, b| b.modified_ms.cmp(&a.modified_ms));
    Ok(entries)
}

#[tauri::command]
fn read_desktop_backup(
    state: State<DesktopState>,
    file_name: String,
) -> Result<String, String> {
    let safe_name = sanitize_backup_filename(&file_name)?;
    let target = state.paths.backups_dir.join(&safe_name);
    fs::read_to_string(&target)
        .map_err(|e| format!("Gagal membaca file backup {}: {}", safe_name, e))
}

pub fn run() {
    let paths = resolve_runtime_paths();
    ensure_runtime_directories_and_env(&paths);

    // Isolate WebView2 browser profile & IndexedDB per mode (Portable vs Installed)
    env::set_var(
        "WEBVIEW2_USER_DATA_FOLDER",
        paths.webview2_dir.to_string_lossy().as_ref(),
    );

    if let Err(err) = acquire_single_instance_lock(&paths.lock_file_path) {
        show_native_error_dialog("Virtual Office AI sudah berjalan", &err);
        return;
    }

    let webview2_version = detect_webview2_version();
    #[cfg(windows)]
    if webview2_version.is_none() {
        let _ = fs::remove_file(&paths.lock_file_path);
        let msg = if paths.is_portable {
            "Microsoft Edge WebView2 Runtime tidak ditemukan di komputer ini.\n\nMode Portable tidak mengubah registry atau menginstal komponen sistem secara otomatis.\nSilakan pasang WebView2 Runtime (Evergreen) resmi dari Microsoft terlebih dahulu lalu jalankan kembali VirtualOfficeAI.exe."
        } else {
            "Microsoft Edge WebView2 Runtime tidak ditemukan.\nSilakan pasang WebView2 Runtime resmi Microsoft atau jalankan ulang VirtualOfficeAI-Setup.exe."
        };
        show_native_error_dialog("WebView2 Runtime Diperlukan", msg);
        return;
    }

    let token = generate_ephemeral_token();
    let (child_opt, port_opt, status, error_opt) = match spawn_and_wait_sidecar(&paths, &token) {
        Ok((child, port)) => (Some(child), Some(port), "ready".to_string(), None),
        Err(err) => (None, None, "error".to_string(), Some(err)),
    };

    let state = DesktopState {
        paths,
        webview2_version,
        inner: Mutex::new(SidecarInner {
            child: child_opt,
            backend_port: port_opt,
            backend_token: token,
            backend_status: status,
            backend_error: error_opt,
            has_pending_work: false,
            close_reason: String::new(),
            force_close: false,
        }),
    };

    let app = tauri::Builder::default()
        .manage(state)
        .invoke_handler(tauri::generate_handler![
            get_desktop_runtime_info,
            restart_backend_sidecar,
            set_close_guard,
            confirm_app_close,
            toggle_fullscreen,
            open_data_dir,
            write_desktop_backup,
            list_desktop_backups,
            read_desktop_backup
        ])
        .on_window_event(|window, event| match event {
            WindowEvent::CloseRequested { api, .. } => {
                let state = window.state::<DesktopState>();
                let should_block = {
                    let guard = state.inner.lock().expect("desktop state poisoned");
                    guard.has_pending_work && !guard.force_close
                };
                if should_block {
                    api.prevent_close();
                    if let Some(wv) = window.app_handle().get_webview_window(window.label()) {
                        let _ = wv.eval(
                            "window.dispatchEvent(new CustomEvent('vo-desktop:close-requested'));",
                        );
                    }
                }
            }
            WindowEvent::Focused(focused) => {
                let minimized = window.is_minimized().unwrap_or(false);
                let fullscreen = window.is_fullscreen().unwrap_or(false);
                if let Some(wv) = window.app_handle().get_webview_window(window.label()) {
                    let js = format!(
                        "window.dispatchEvent(new CustomEvent('vo-desktop:window-state', {{ detail: {{ isFocused: {}, isMinimized: {}, isFullscreen: {} }} }}));",
                        focused, minimized, fullscreen
                    );
                    let _ = wv.eval(&js);
                }
            }
            WindowEvent::Resized(_) => {
                let minimized = window.is_minimized().unwrap_or(false);
                let focused = window.is_focused().unwrap_or(true);
                let fullscreen = window.is_fullscreen().unwrap_or(false);
                if let Some(wv) = window.app_handle().get_webview_window(window.label()) {
                    let js = format!(
                        "window.dispatchEvent(new CustomEvent('vo-desktop:window-state', {{ detail: {{ isFocused: {}, isMinimized: {}, isFullscreen: {} }} }}));",
                        focused, minimized, fullscreen
                    );
                    let _ = wv.eval(&js);
                }
            }
            _ => {}
        })
        .build(tauri::generate_context!())
        .expect("Failed to build Virtual Office AI Tauri application");

    app.run(|app_handle, event| match event {
        RunEvent::ExitRequested { .. } | RunEvent::Exit => {
            let state = app_handle.state::<DesktopState>();
            if let Ok(mut guard) = state.inner.lock() {
                terminate_child(&mut guard.child);
            }
            let _ = fs::remove_file(&state.paths.lock_file_path);
        }
        _ => {}
    });
}
