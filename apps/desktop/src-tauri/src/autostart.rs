//! Windows 开机自动启动（Task Scheduler `LogonTrigger` + `HighestAvailable`）路径核验、串行迁移与 Tauri IPC 命令。

#[path = "autostart_task.rs"]
mod task;

#[rustfmt::skip]
pub(crate) use task::{
    build_autostart_task_xml, task_xml_is_stale_zaiji_for_user, task_xml_matches_active_autostart,
};

#[rustfmt::skip]
use crate::{
    autostart_registry::{current_token_user_identity, read_hkcu_string, write_hkcu_string},
    diagnostics::dest_guard::ensure_existing_ancestors_safe, protocol_utils::is_symlink_or_reparse,
};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
};
#[rustfmt::skip]
use task::{
    delete_scheduled_task, encode_utf16le_bom, query_scheduled_task_xml, register_scheduled_task_xml,
};
use tauri::{AppHandle, Manager, WebviewWindow};

const RUN_SUBKEY: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\Run";
const AUTOSTART_VALUE_NAME: &str = "崽记";
pub(crate) const AUTOSTART_TASK_NAME: &str = "ZaijiAutostart";
/// 进程级开机自启操作互斥锁，串行化冷启动后台迁移与设置页查询/切换命令，杜绝并发竞态与状态失真。
static AUTOSTART_LOCK: Mutex<()> = Mutex::new(());

/// 生成带引号的可执行文件命令行字符串（兼容旧版 `Run` 键解析单测与路径安全校验）。
#[rustfmt::skip]
pub(crate) fn format_run_command(exe_path: &Path) -> Result<String, String> {
    let text = exe_path.to_str().map(str::trim).filter(|v| !v.is_empty())
        .ok_or_else(|| "当前程序路径编码无效，无法设置开机自启。".to_string())?;
    if text.chars().any(char::is_control) || text.contains('"') {
        return Err("当前程序路径包含非法字符，无法设置开机自启。".into());
    }
    Ok(format!("\"{text}\""))
}

/// 剥离首尾引号并做大小写不敏感路径规范化，判断历史 `Run` 命令行的首段可执行文件是否匹配目标程序。
#[rustfmt::skip]
pub(crate) fn command_matches_executable(raw_value: &str, exe_path: &Path) -> bool {
    let trimmed = raw_value.trim();
    if trimmed.is_empty() { return false; }
    let extracted = if let Some(rest) = trimmed.strip_prefix('"') {
        rest.split('"').next().unwrap_or("")
    } else if trimmed.to_ascii_lowercase().ends_with(".exe") {
        trimmed
    } else {
        trimmed.split_whitespace().next().unwrap_or("")
    };
    exe_path.to_str().is_some_and(|exp| normalize_win_path(extracted) == normalize_win_path(exp))
}

/// 严格核验计划任务 `<Exec><Command>` 本体精确等于目标主程序路径（允许成对首尾引号，拒绝附带额外命令行参数）。
#[rustfmt::skip]
pub(super) fn exact_exe_path_matches(raw_cmd: &str, exe_path: &Path) -> bool {
    let trimmed = raw_cmd.trim();
    let unquoted = match trimmed.strip_prefix('"') {
        Some(rest) => match rest.strip_suffix('"') {
            Some(inner) if !inner.contains('"') => inner,
            _ => return false,
        },
        None if !trimmed.contains('"') => trimmed,
        None => return false,
    };
    !unquoted.is_empty() && exe_path.to_str().is_some_and(|exp| normalize_win_path(unquoted) == normalize_win_path(exp))
}

#[rustfmt::skip]
pub(super) fn normalize_win_path(raw: &str) -> String {
    let r = raw.trim().replace('/', "\\");
    r.strip_prefix(r"\\?\").unwrap_or(&r).to_ascii_lowercase()
}

#[rustfmt::skip]
fn is_dev_build_executable(exe_path: &Path) -> bool {
    cfg!(debug_assertions) || exe_path.to_str().is_some_and(|p| {
        let n = normalize_win_path(p);
        n.contains("\\target\\debug\\") || n.contains("\\target\\release\\")
    })
}

#[rustfmt::skip]
fn legacy_run_matches_zaiji(raw_value: &str, exe_path: &Path) -> bool {
    let norm = normalize_win_path(raw_value.trim().trim_matches('"'));
    command_matches_executable(raw_value, exe_path) || norm.ends_with("\\zaiji.exe") || norm.ends_with("\\崽记.exe")
}

#[rustfmt::skip]
fn verified_current_executable() -> Result<PathBuf, String> {
    let exe = std::env::current_exe().map_err(|e| format!("无法获取当前程序路径：{e}"))?;
    ensure_existing_ancestors_safe(exe.parent().ok_or("无法解析主程序所在目录。")?, "主程序目录")?;
    let meta = fs::symlink_metadata(&exe).map_err(|e| format!("无法核验主程序属性：{e}"))?;
    if !meta.is_file() || is_symlink_or_reparse(&meta) {
        return Err("主程序路径形态异常，已拒绝设置开机自启。".into());
    }
    Ok(exe)
}

fn autostart_temp_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_local_data_dir()
        .map(|root| root.join("autostart-tmp"))
        .map_err(|e| format!("无法解析本地应用数据目录：{e}"))
}

#[rustfmt::skip]
fn query_or_migrate_sync(temp_dir: &Path) -> Result<bool, String> {
    let _guard = AUTOSTART_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let (exe, identity) = (verified_current_executable()?, current_token_user_identity()?);
    let existing_xml = query_scheduled_task_xml(AUTOSTART_TASK_NAME)?;
    if let Some(ref xml) = existing_xml && task_xml_matches_active_autostart(xml, &exe, &identity) {
        let _ = write_hkcu_string(RUN_SUBKEY, AUTOSTART_VALUE_NAME, None);
        return Ok(true);
    }
    let needs_migrate = !is_dev_build_executable(&exe)
        && (existing_xml.as_deref().is_some_and(|xml| task_xml_is_stale_zaiji_for_user(xml, &exe, &identity))
            || read_hkcu_string(RUN_SUBKEY, AUTOSTART_VALUE_NAME).ok().flatten().is_some_and(|v| legacy_run_matches_zaiji(&v, &exe)));
    if needs_migrate
        && let Ok(xml) = build_autostart_task_xml(&exe, &identity.sid)
        && register_scheduled_task_xml(AUTOSTART_TASK_NAME, &encode_utf16le_bom(&xml), temp_dir).is_ok()
    {
        let active = query_scheduled_task_xml(AUTOSTART_TASK_NAME)?
            .is_some_and(|live| task_xml_matches_active_autostart(&live, &exe, &identity));
        if active {
            let _ = write_hkcu_string(RUN_SUBKEY, AUTOSTART_VALUE_NAME, None);
            return Ok(true);
        }
        let _ = delete_scheduled_task(AUTOSTART_TASK_NAME);
    }
    Ok(false)
}

/// 正式包客户端冷启动后台无感自愈：自动把存量 `HKCU\...\Run` 或滞后路径计划任务迁移至当前主程序（开发构建跳过防覆盖正式版）。
#[rustfmt::skip]
pub(crate) fn prewarm_autostart_migration(app: &AppHandle) {
    if cfg!(debug_assertions) { return; }
    let Ok(temp_dir) = autostart_temp_dir(app) else { return; };
    tauri::async_runtime::spawn_blocking(move || {
        if let Err(err) = query_or_migrate_sync(&temp_dir) {
            crate::diagnostics::backend_log::warn("system", &format!("冷启动开机自启迁移巡检跳过：{err}"));
        }
    });
}

/// 查询当前崽记是否已真实启用 Windows 计划任务开机自启（非开发态下若检出历史 `HKCU\...\Run` 项则串行执行无感迁移）。
#[tauri::command]
#[rustfmt::skip]
pub(crate) async fn get_autostart_enabled(window: WebviewWindow, app: AppHandle) -> Result<bool, String> {
    crate::window_acl::require_main_window(&window)?;
    let temp_dir = autostart_temp_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || query_or_migrate_sync(&temp_dir))
        .await.map_err(|e| format!("查询开机自启状态任务中止：{e}"))?
}

/// 切换 Windows 计划任务开机自动启动状态（`LogonTrigger` + `HighestAvailable`），进程锁串行执行并回读核验后清理历史 `Run` 键。
#[tauri::command]
#[rustfmt::skip]
pub(crate) async fn set_autostart_enabled(
    window: WebviewWindow, app: AppHandle, enabled: bool,
) -> Result<bool, String> {
    crate::window_acl::require_main_window(&window)?;
    let temp_dir = autostart_temp_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = AUTOSTART_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let (exe, identity) = (verified_current_executable()?, current_token_user_identity()?);
        if enabled {
            let xml = build_autostart_task_xml(&exe, &identity.sid)?;
            register_scheduled_task_xml(AUTOSTART_TASK_NAME, &encode_utf16le_bom(&xml), &temp_dir)?;
            let active = query_scheduled_task_xml(AUTOSTART_TASK_NAME)?
                .is_some_and(|live| task_xml_matches_active_autostart(&live, &exe, &identity));
            if !active {
                let _ = delete_scheduled_task(AUTOSTART_TASK_NAME);
                return Err("开机自启计划任务注册后回读核验未通过。".into());
            }
            let _ = write_hkcu_string(RUN_SUBKEY, AUTOSTART_VALUE_NAME, None);
            Ok(true)
        } else {
            delete_scheduled_task(AUTOSTART_TASK_NAME)?;
            let _ = write_hkcu_string(RUN_SUBKEY, AUTOSTART_VALUE_NAME, None);
            Ok(query_scheduled_task_xml(AUTOSTART_TASK_NAME)?
                .is_some_and(|live| task_xml_matches_active_autostart(&live, &exe, &identity)))
        }
    })
    .await
    .map_err(|e| format!("切换开机自启状态任务中止：{e}"))?
}

#[cfg(test)]
#[path = "autostart_tests.rs"]
mod tests;
