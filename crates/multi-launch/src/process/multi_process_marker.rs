//! 多开游戏进程确定性归属指纹：启动时仅向子进程环境块注入无凭据 UUID 标识与模式。

use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, fs, path::Path, process::Command};

/// 进程归属指纹格式版本环境变量键。
pub const ENV_VERSION: &str = "ZAIJI_MANAGED_VERSION";
/// 进程所属客户端数据目录环境变量键（隔离不同应用标识实例）。
pub const ENV_APP_DATA: &str = "ZAIJI_MANAGED_APP_DATA";
/// 进程所属多开窗口 UUID 环境变量键。
pub const ENV_WINDOW_ID: &str = "ZAIJI_MANAGED_WINDOW_ID";
/// 进程所属隔离账号 UUID 环境变量键（仅账号窗口注入）。
pub const ENV_ACCOUNT_ID: &str = "ZAIJI_MANAGED_ACCOUNT_ID";
/// 进程启动模式环境变量键（区分账号窗、常规窗与专用扫码绑定窗）。
pub const ENV_MODE: &str = "ZAIJI_MANAGED_MODE";

/// 多开进程启动模式，防止专用扫码绑定窗口被误当作常规多开窗口接管。
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LaunchMode {
    /// 绑定独立账号目录的多开游戏窗口。
    Account,
    /// 未绑定账号的常规隔离目录多开窗口。
    Standard,
    /// 专用扫码绑定流程拉起的隔离窗口。
    Binding,
}

impl LaunchMode {
    /// 返回写入环境变量的稳定小写字符串标识。
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Account => "account",
            Self::Standard => "standard",
            Self::Binding => "binding",
        }
    }

    /// 解析环境变量中的启动模式文本（ASCII 大小写无关），未知值直接拒绝。
    pub fn parse(raw: &str) -> Option<Self> {
        match raw.trim().to_ascii_lowercase().as_str() {
            "account" => Some(Self::Account),
            "standard" => Some(Self::Standard),
            "binding" => Some(Self::Binding),
            _ => None,
        }
    }
}

/// 从目标进程环境变量块中解析并校验通过的确定性归属指纹。
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ProcessMarker {
    /// 规范化前的宿主应用数据目录文本。
    pub app_data_dir: String,
    /// 通过 UUID 格式校验的窗口标识。
    pub window_id: String,
    /// 可选账号标识（仅账号窗与绑定窗存在）。
    pub account_id: Option<String>,
    /// 进程启动模式。
    pub mode: LaunchMode,
}

/// 将 Windows 路径统一去除 `\\?\` 前缀、剥离尾斜杠并转为 ASCII 小写，用于无歧义路径比较。
pub fn normalize_windows_path(raw: &str) -> String {
    let trimmed = raw
        .trim()
        .strip_prefix(r"\\?\")
        .unwrap_or_else(|| raw.trim())
        .replace('/', "\\");
    trimmed.trim_end_matches('\\').to_ascii_lowercase()
}

/// 优先规范化实体路径；若目标尚不存在则回溯最深已存在祖先展开 8.3 短路径后拼回普通子段。
pub fn canonical_text(path: &Path) -> String {
    if let Ok(canonical) = fs::canonicalize(path) {
        return canonical.to_string_lossy().into_owned();
    }
    let mut tail = Vec::new();
    let mut cursor = path;
    while !cursor.exists() {
        match cursor.components().next_back() {
            Some(std::path::Component::Normal(name)) => tail.push(name.to_os_string()),
            _ => return path.to_string_lossy().into_owned(),
        }
        let Some(parent) = cursor.parent() else {
            return path.to_string_lossy().into_owned();
        };
        cursor = parent;
    }
    let mut resolved = fs::canonicalize(cursor).unwrap_or_else(|_| cursor.to_path_buf());
    for part in tail.into_iter().rev() {
        resolved.push(part);
    }
    resolved.to_string_lossy().into_owned()
}

/// 生成展开 Windows 8.3 短路径、去除 `\\?\` 前缀且大小写无关的比较规范键。
pub fn canonical_windows_key(path: &Path) -> String {
    normalize_windows_path(&canonical_text(path))
}

/// 仅向即将启动的游戏子进程环境块注入只读归属指纹，父进程环境保持不变且不含凭据。
pub fn inject(
    command: &mut Command,
    app_data_dir: &Path,
    window_id: &str,
    account_id: Option<&str>,
    mode: LaunchMode,
) {
    let normalized_root = canonical_text(app_data_dir);
    let clean_root = normalized_root
        .strip_prefix(r"\\?\")
        .unwrap_or(&normalized_root);
    let clean_wid = window_id.trim().to_ascii_lowercase();
    command
        .env(ENV_VERSION, "1")
        .env(ENV_APP_DATA, clean_root)
        .env(ENV_WINDOW_ID, clean_wid)
        .env(ENV_MODE, mode.as_str());
    if let Some(account_id) = account_id {
        command.env(ENV_ACCOUNT_ID, account_id.trim().to_ascii_lowercase());
    } else {
        command.env_remove(ENV_ACCOUNT_ID);
    }
}

/// 从已过滤的环境变量映射（键已规范化为大写）中解析并校验归属指纹。
pub fn parse_env_pairs(env: &BTreeMap<String, String>) -> Option<ProcessMarker> {
    if env.get(ENV_VERSION).map(String::as_str) != Some("1") {
        return None;
    }
    let app_data_dir = env.get(ENV_APP_DATA)?.trim();
    if app_data_dir.is_empty() {
        return None;
    }
    let window_id = crate::multi_launch::normalize_id(env.get(ENV_WINDOW_ID)?).ok()?;
    let mode = LaunchMode::parse(env.get(ENV_MODE)?)?;
    let account_id = match env.get(ENV_ACCOUNT_ID) {
        Some(value) if !value.trim().is_empty() => {
            Some(crate::multi_launch::normalize_id(value).ok()?)
        }
        _ => None,
    };
    if matches!(mode, LaunchMode::Account | LaunchMode::Binding) && account_id.is_none() {
        return None;
    }
    if mode == LaunchMode::Standard && account_id.is_some() {
        return None;
    }
    Some(ProcessMarker {
        app_data_dir: app_data_dir.to_owned(),
        window_id,
        account_id,
        mode,
    })
}
