//! Windows 开机自动启动（HKCU Run 注册表项）路径核验与 Tauri IPC 命令，默认关闭。

use crate::autostart_registry::{read_hkcu_string, write_hkcu_string};
use std::path::{Path, PathBuf};

/// Windows 当前用户开机自启注册表子键，与安装包卸载清理路径保持严格一致。
const RUN_SUBKEY: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\Run";
/// 注册表值名，与 tauri.conf.json 中的 productName 及 NSIS 卸载键名严格一致。
const AUTOSTART_VALUE_NAME: &str = "崽记";

/// 生成写入 Run 键的带引号命令行字符串，避免安装目录含空格时被系统截断解析。
pub(crate) fn format_run_command(exe_path: &Path) -> Result<String, String> {
    let text = exe_path
        .to_str()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .ok_or_else(|| "当前程序路径编码无效，无法设置开机自启。".to_string())?;
    if text.chars().any(char::is_control) || text.contains('"') {
        return Err("当前程序路径包含非法字符，无法设置开机自启。".into());
    }
    Ok(format!("\"{text}\""))
}

/// 剥离注册表命令行值首尾引号并做大小写不敏感路径规范化，判断注册表值是否指向目标程序。
pub(crate) fn command_matches_executable(raw_value: &str, exe_path: &Path) -> bool {
    let trimmed = raw_value.trim();
    if trimmed.is_empty() {
        return false;
    }
    let extracted = if let Some(rest) = trimmed.strip_prefix('"') {
        rest.split('"').next().unwrap_or("")
    } else if trimmed.to_ascii_lowercase().ends_with(".exe") {
        trimmed
    } else {
        trimmed.split_whitespace().next().unwrap_or("")
    };
    let Some(expected) = exe_path.to_str() else {
        return false;
    };
    normalize_win_path(extracted) == normalize_win_path(expected)
}

/// 统一 Windows 路径分隔符、前缀与大小写，避免 `\\?\` 或 `/` 导致误判。
fn normalize_win_path(raw: &str) -> String {
    let replaced = raw.trim().replace('/', "\\");
    let stripped = replaced.strip_prefix(r"\\?\").unwrap_or(&replaced);
    stripped.to_ascii_lowercase()
}

/// 获取当前客户端可执行文件的真实磁盘路径。
fn current_executable() -> Result<PathBuf, String> {
    std::env::current_exe().map_err(|error| format!("无法获取当前程序路径：{error}"))
}

/// 查询当前崽记是否已真实启用 Windows 开机自动启动（默认未启用）。
#[tauri::command]
pub(crate) fn get_autostart_enabled() -> Result<bool, String> {
    let exe = current_executable()?;
    let current = read_hkcu_string(RUN_SUBKEY, AUTOSTART_VALUE_NAME)?;
    Ok(current
        .as_deref()
        .is_some_and(|raw| command_matches_executable(raw, &exe)))
}

/// 切换 Windows 开机自动启动状态，写入后以真实注册表回读结果作为最终返回值。
#[tauri::command]
pub(crate) fn set_autostart_enabled(
    window: tauri::WebviewWindow,
    enabled: bool,
) -> Result<bool, String> {
    crate::window_acl::require_main_window(&window)?;
    let exe = current_executable()?;
    if enabled {
        let command = format_run_command(&exe)?;
        write_hkcu_string(RUN_SUBKEY, AUTOSTART_VALUE_NAME, Some(&command))?;
    } else {
        write_hkcu_string(RUN_SUBKEY, AUTOSTART_VALUE_NAME, None)?;
    }
    get_autostart_enabled()
}

#[cfg(test)]
#[path = "autostart_tests.rs"]
mod tests;
