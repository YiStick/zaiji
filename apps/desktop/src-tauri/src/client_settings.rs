// 将关键界面设置保存到独立文件，WebView 缓存重建后仍可恢复；不保存游戏登录资料。
#[rustfmt::skip]
use crate::{
    diagnostics::dest_guard::ensure_existing_ancestors_safe,
    protocol_utils::is_forbidden_file_reparse, win_security::ensure_safe_local_dir,
};
use serde::{Deserialize, Serialize};
#[rustfmt::skip]
use std::{
    collections::BTreeMap, fs::{self, OpenOptions}, io::{ErrorKind, Write},
    os::windows::fs::OpenOptionsExt, path::Path, sync::{Mutex, atomic::{AtomicU64, Ordering}},
};
use tauri::{AppHandle, Manager};
use windows_sys::Win32::Storage::FileSystem::FILE_FLAG_OPEN_REPARSE_POINT;

static SETTINGS_TMP_SEQ: AtomicU64 = AtomicU64::new(1);

// 与前端一致的固定设置白名单；不允许任意路径或存储键。
#[rustfmt::skip]
const KEYS: [&str; 14] = [
    "pinganchong-multi-v1", "pinganchong-multi-layout-v1", "pinganchong-window-frames-v1",
    "pinganchong-layout-monitor", "zaiji-binding-feedback-v1", "zaiji-soul-scoring-v1",
    "zaiji-soul-rule-presets-v1", "zaiji-multi-presets-v1", "zaiji-startup-page-v1",
    "zaiji-close-behavior-v1", "zaiji-primary-account-v1", "zaiji-pet-menu-config-v1",
    "zaiji-pet-download-source-v1", "zaiji-app-updater-v1",
];

// 串行处理读写，防止不同窗口或重试覆盖正在提交的设置。
#[derive(Default)]
pub(crate) struct SettingsControl(pub Mutex<()>);

// 明确文件版本；每个值沿用已有界面设置格式，不引入账号密码字段。
#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct ClientSettings {
    // 只有版本一可读写，未来版本不得作为空配置覆盖。
    pub version: u32,
    // 固定设置名称与原始字符串值。
    pub values: BTreeMap<String, String>,
}

// 检查设置键、长度和基本 JSON 结构；各功能继续验证业务字段。
#[rustfmt::skip]
fn validate(settings: &ClientSettings) -> Result<(), String> {
    if settings.version != 1 || settings.values.len() > KEYS.len() {
        return Err("本机设置文件版本或条目数量无效。".into());
    }
    for (key, value) in &settings.values {
        if !KEYS.contains(&key.as_str()) || value.len() > 262_144 { return Err("本机设置名称或长度无效。".into()); }
        let plain = matches!(key.as_str(), "pinganchong-layout-monitor" | "zaiji-startup-page-v1" | "zaiji-close-behavior-v1" | "zaiji-primary-account-v1");
        if plain {
            if key == "zaiji-close-behavior-v1" && !matches!(value.as_str(), "ask" | "minimize" | "quit") {
                return Err("窗口关闭行为设置无效。".into());
            }
            if matches!(key.as_str(), "zaiji-startup-page-v1" | "zaiji-primary-account-v1") && value.chars().any(char::is_control) {
                return Err("本机设置包含非法控制字符。".into());
            }
        } else {
            let parsed: serde_json::Value = serde_json::from_str(value).map_err(|_| "本机设置包含损坏的内容。".to_string())?;
            let array = matches!(key.as_str(), "pinganchong-window-frames-v1" | "zaiji-binding-feedback-v1");
            if (array && !parsed.is_array()) || (!array && !parsed.is_object()) { return Err("本机设置结构无效。".into()); }
        }
    }
    Ok(())
}

/// 解析并校验原始本机设置 JSON 字节，拒绝超限、损坏或未知版本。
fn parse_bytes(bytes: &[u8]) -> Result<ClientSettings, String> {
    if bytes.len() > 1_048_576 {
        return Err("本机设置文件过大，已保留原文件。".into());
    }
    let settings = serde_json::from_slice(bytes)
        .map_err(|error| format!("本机设置无法解析，已保留原文件：{error}"))?;
    validate(&settings)?;
    Ok(settings)
}

/// 读取本机设置：核验祖先目录与文件形态/体积上限，主文件损坏时直接失败并保留原件；仅 `NotFound` 时安全回查备份。
#[rustfmt::skip]
pub(crate) fn read_with_backup(path: &Path, backup_dir: Option<&Path>) -> Result<ClientSettings, String> {
    ensure_existing_ancestors_safe(path.parent().ok_or("本机设置目录无效。")?, "本机设置目录")?;
    match fs::symlink_metadata(path) {
        Ok(m) if !m.is_file() || is_forbidden_file_reparse(path, &m) => return Err("本机设置文件路径形态异常。".into()),
        Ok(m) if m.len() > 1_048_576 => return Err("本机设置文件过大，已保留原文件。".into()),
        Ok(_) => {}
        Err(e) if e.kind() == ErrorKind::NotFound => {
            let prev = path.with_extension("previous.json");
            match fs::symlink_metadata(&prev) {
                Ok(m) if !m.is_file() || is_forbidden_file_reparse(&prev, &m) || m.len() > 1_048_576 => {
                    return Err("本机设置备份文件形态或体积异常。".into());
                }
                Ok(_) => {}
                Err(pe) if pe.kind() == ErrorKind::NotFound => {}
                Err(pe) => return Err(format!("无法核验本机设置备份状态：{pe}")),
            }
            let safe_backup = backup_dir.filter(|d| ensure_existing_ancestors_safe(d, "设置影子备份目录").is_ok());
            return crate::client_settings_backup::recover_missing(
                path, safe_backup, || ClientSettings { version: 1, values: BTreeMap::new() }, parse_bytes,
            );
        }
        Err(e) => return Err(format!("无法读取本机设置：{e}")),
    }
    let bytes = fs::read(path).map_err(|error| format!("无法读取本机设置：{error}"))?;
    parse_bytes(&bytes)
}

/// 兼容单测读取入口：仅回查同目录 `.previous.json`，不触碰跨目录快照。
#[cfg(test)]
pub(crate) fn read(path: &Path) -> Result<ClientSettings, String> {
    read_with_backup(path, None)
}

// 提交前校验已有文件，先写带递增序号的独立临时槽位再原子替换备份与正式文件，绝不提前破坏旧备份且失败无残留。
#[rustfmt::skip]
pub(crate) fn save(path: &Path, settings: &ClientSettings) -> Result<(), String> {
    validate(settings)?;
    ensure_safe_local_dir(path.parent().ok_or("本机设置目录无效。")?)?;
    let previous = path.with_extension("previous.json");
    for slot in [&previous, path] {
        match fs::symlink_metadata(slot) {
            Ok(m) if !m.is_file() || is_forbidden_file_reparse(slot, &m) => return Err("本机设置文件路径形态异常。".into()),
            Ok(m) if slot == path && m.len() > 1_048_576 => return Err("本机设置文件过大，已保留原文件。".into()),
            Ok(_) => {}
            Err(e) if e.kind() == ErrorKind::NotFound => {}
            Err(e) => return Err(format!("无法核验本机设置文件状态：{e}")),
        }
    }
    let existing = match fs::read(path) {
        Ok(raw) => { parse_bytes(&raw)?; Some(raw) }
        Err(e) if e.kind() == ErrorKind::NotFound => None,
        Err(e) => return Err(format!("无法读取本机设置：{e}")),
    };
    let bytes = serde_json::to_vec_pretty(settings).map_err(|error| error.to_string())?;
    if bytes.len() > 1_048_576 { return Err("本机设置文件过大，未覆盖已有设置。".into()); }
    let (pid, seq) = (std::process::id(), SETTINGS_TMP_SEQ.fetch_add(1, Ordering::Relaxed));
    let next_tmp = path.with_extension(format!("next.{pid}.{seq}.tmp"));
    let write_excl = |dst: &Path, data: &[u8]| {
        OpenOptions::new().write(true).create_new(true).custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
            .open(dst).and_then(|mut f| f.write_all(data))
    };
    if let Err(e) = write_excl(&next_tmp, &bytes) {
        let _ = fs::remove_file(&next_tmp);
        return Err(format!("无法保存本机设置：{e}"));
    }
    if let Some(prev_bytes) = existing {
        let prev_tmp = path.with_extension(format!("prev.{pid}.{seq}.tmp"));
        if let Err(e) = write_excl(&prev_tmp, &prev_bytes).and_then(|()| fs::rename(&prev_tmp, &previous)) {
            let _ = fs::remove_file(&prev_tmp);
            let _ = fs::remove_file(&next_tmp);
            return Err(format!("无法备份已有设置：{e}"));
        }
    }
    fs::rename(&next_tmp, path).map_err(|e| { let _ = fs::remove_file(&next_tmp); format!("无法提交本机设置：{e}") })
}

// 配置与已有账号档案位于同一应用数据目录，安装位置或 WebView 缓存变化不改变此路径。
#[rustfmt::skip]
fn path(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    app.path().app_data_dir().map(|root| root.join("settings/multi-launch.json")).map_err(|e| e.to_string())
}

// 启动保护先恢复文件，再允许前端配置组件挂载（移入阻塞线程池串行执行锁等待与磁盘读取，绝不阻塞异步工作线程）。
#[rustfmt::skip]
#[tauri::command]
pub(crate) async fn get_client_settings(app: AppHandle) -> Result<ClientSettings, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let control = app.state::<SettingsControl>();
        let _guard = control.0.lock().map_err(|_| "本机设置暂不可用。")?;
        read_with_backup(&path(&app)?, crate::multi::host::recovery_backup_dir(&app).as_deref())
    }).await.map_err(|e| format!("读取本机设置任务中止：{e}"))?
}

// 接收已验证的固定白名单设置快照（仅主工作台窗口可写），在阻塞线程池串行落盘并同步更新 L2 影子快照。
#[rustfmt::skip]
#[tauri::command]
pub(crate) async fn save_client_settings(
    window: tauri::WebviewWindow, app: AppHandle, settings: ClientSettings,
) -> Result<(), String> {
    crate::window_acl::require_main_window(&window)?;
    tauri::async_runtime::spawn_blocking(move || {
        let control = app.state::<SettingsControl>();
        let _guard = control.0.lock().map_err(|_| "本机设置暂不可用。")?;
        let target = path(&app)?;
        save(&target, &settings)?;
        let (services, backup_dir) = (crate::multi::host::services_from(&app).ok(), crate::multi::host::recovery_backup_dir(&app));
        crate::client_settings_backup::sync_after_save(&target, services.as_ref().map(|i| i.paths.as_ref()), backup_dir.as_deref(), true);
        Ok(())
    }).await.map_err(|e| format!("保存本机设置任务中止：{e}"))?
}

#[cfg(test)]
#[path = "client_settings_tests.rs"]
mod tests;
