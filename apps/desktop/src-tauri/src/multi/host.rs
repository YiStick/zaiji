//! Tauri 宿主适配：组装 `MultiServices`、注入区服目录与事件出口，并管理冷启动恢复与安全退出。

use std::{
    path::PathBuf,
    sync::{Arc, OnceLock},
};
use tauri::{AppHandle, Emitter, Manager};
use zaiji_multi_launch::{
    BindingReaderLocator, BindingReaderPaths, MultiEventSink, MultiServices, StoragePaths,
    audio::multi_audio,
    game::multi_profile_desktop,
    process::multi_process_recovery,
    window::{
        multi_window_aspect_preference, multi_window_pure_preference, multi_window_size_lock,
    },
};

/// 宿主音频恢复监护目录（与正式应用标识 `com.zaiji.desktop` 保持一致）。
const AUDIO_GUARD_SUBDIR: &str = "com.zaiji.desktop/audio";

/// 供 Tauri 全局托管的多开服务容器包装，在 `setup` 阶段一次性注入运行路径后只读共享。
#[derive(Default)]
pub(crate) struct MultiHost(OnceLock<MultiServices>);

impl MultiHost {
    /// 获取已初始化的多开核心服务引用；未完成应用 setup 时返回明确错误。
    pub(crate) fn services(&self) -> Result<&MultiServices, String> {
        self.0
            .get()
            .ok_or_else(|| "多开核心服务尚未初始化。".to_string())
    }
}

/// 将纯 Rust 多开核心事件转发到 Tauri WebView 事件总线与主窗口。
struct TauriEventSink(AppHandle);

impl MultiEventSink for TauriEventSink {
    fn on_binding_changed(&self, account_id: &str) -> Result<(), String> {
        self.0
            .emit("multi-account-binding-changed", account_id)
            .map_err(|error| error.to_string())
    }

    fn on_open_binding_foreground(&self) {
        let _ = self.0.emit_to("main", "open-multi-binding", ());
        let handle = self.0.clone();
        let _ = self.0.run_on_main_thread(move || {
            if let Some(window) = handle.get_webview_window("main") {
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        });
    }

    fn on_workload_changed(&self, busy: bool) {
        let _ = self.0.emit("multi-launch-workload", busy);
    }
}

/// 桥接宿主 `ReaderPaths` 到纯 Rust 绑定监听读取组件定位器。
struct DesktopBindingReaderLocator;

type RuntimePinPair = Arc<(std::fs::File, std::fs::File)>;

impl BindingReaderLocator for DesktopBindingReaderLocator {
    fn resolve(&self) -> Result<BindingReaderPaths, String> {
        self.resolve_pinned().map(|(p, _)| p)
    }

    fn resolve_pinned(&self) -> Result<(BindingReaderPaths, Option<RuntimePinPair>), String> {
        let p = crate::reader_paths::ReaderPaths::current()?;
        #[rustfmt::skip]
        let out = BindingReaderPaths { root: p.root, launcher: p.launcher, identity_agent: p.identity_agent };
        Ok((out, p.runtime_pin))
    }

    fn lock_launcher(&self, launcher: &std::path::Path) -> Result<Option<std::fs::File>, String> {
        crate::reader_paths::ReaderPaths::lock_verified_launcher(launcher).map(Some)
    }
}

/// 计算音频恢复监护期望校验目录，与当前应用数据目录一致。
fn expected_audio_guard_dir() -> Result<PathBuf, String> {
    Ok(
        PathBuf::from(std::env::var_os("APPDATA").ok_or("应用数据目录不可用")?)
            .join(AUDIO_GUARD_SUBDIR),
    )
}

/// 在 Tauri 启动前识别后台音频恢复监护模式，避免创建第二套客户端窗口与音频线程。
pub fn audio_recovery_mode() -> bool {
    let is_watch_arg = std::env::args().nth(1).as_deref() == Some("--audio-recovery-watch");
    if is_watch_arg {
        crate::diagnostics::backend_log::install_early_sink();
    }
    match expected_audio_guard_dir() {
        Ok(dir) => zaiji_multi_launch::audio_recovery_mode(&dir),
        Err(error) => {
            if is_watch_arg {
                crate::diagnostics::backend_log::error("multi", &format!("声音退出恢复：{error}"));
                return true;
            }
            false
        }
    }
}

/// 辅助函数：从 Tauri `AppHandle` 取出克隆后的 `MultiServices`（内部均为 `Arc`）。
pub(crate) fn services_from(app: &AppHandle) -> Result<MultiServices, String> {
    Ok(app.state::<MultiHost>().services()?.clone())
}

/// 计算 L2 跨目录影子快照根目录：`%LOCALAPPDATA%\ZaijiRecoveryBackup\<bundleId>`，与安装器清理路径一致。
pub(crate) fn recovery_backup_dir(app: &AppHandle) -> Option<PathBuf> {
    let base = app
        .path()
        .local_data_dir()
        .ok()
        .or_else(|| std::env::var_os("LOCALAPPDATA").map(PathBuf::from))?;
    let bundle_id = app.config().identifier.trim();
    if bundle_id.is_empty() {
        return None;
    }
    Some(base.join("ZaijiRecoveryBackup").join(bundle_id))
}

/// 在 Tauri `setup` 阶段初始化区服目录、注入 `MultiServices` 并按原顺序执行 7 项冷启动恢复。
pub(crate) fn initialize_and_restore(app: &AppHandle) -> Result<(), String> {
    zaiji_multi_launch::init_server_catalog(include_str!(
        "../../../src/shared/catalog/data/servers/servers.json"
    ))?;
    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    let desktop_dir = app.path().desktop_dir().ok();
    let audio_guard_dir = expected_audio_guard_dir().unwrap_or_else(|_| app_data_dir.join("audio"));
    let backup_dir = recovery_backup_dir(app);
    let services = MultiServices::new(
        StoragePaths::new(app_data_dir, desktop_dir, audio_guard_dir).with_backup_dir(backup_dir),
        Arc::new(TauriEventSink(app.clone())),
        Arc::new(DesktopBindingReaderLocator),
    );
    let host = app.state::<MultiHost>();
    let _ = host.0.set(services.clone());

    multi_profile_desktop::restore(&services.paths);
    multi_window_size_lock::preference::restore(&services.paths);
    multi_window_pure_preference::restore(&services.paths);
    multi_window_aspect_preference::restore(&services.paths);
    multi_process_recovery::restore(&services);
    multi_audio::start(services.clone());
    zaiji_multi_launch::account::multi_binding_watch::resume(services);
    Ok(())
}

/// 退出前恢复所有纯享窗口原生标题栏并销毁自绘浮层。
pub(crate) fn shutdown_windows(app: &AppHandle) {
    if let Ok(services) = app.state::<MultiHost>().services() {
        services.binding_watch.shutdown();
        multi_window_pure_preference::shutdown_windows(&services.launch);
    }
}

/// 正常退出时停止音频后台线程并恢复托管游戏音量。
pub(crate) fn shutdown_audio(app: &AppHandle) {
    if let Ok(services) = app.state::<MultiHost>().services() {
        multi_audio::shutdown(&services.audio);
    }
}
