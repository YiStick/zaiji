// 账号快照 JSON 导出的防覆盖原子写盘、已导出目录登记与资源管理器定位安全校验。
use super::codec::{sanitize_json_file_name, validate_json_content};
use crate::{
    lineup_export_fs::{display_path, read_custom_export_dir, validate_export_dir},
    pet_model_path_check::path_key,
    protocol_utils::{is_forbidden_ancestor_reparse, is_forbidden_file_reparse},
};
use std::{
    collections::HashSet,
    fs, io,
    path::{Component, Path, PathBuf},
    sync::{
        Mutex, OnceLock,
        atomic::{AtomicU64, Ordering},
    },
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Manager};

const EXPORT_DIR_CONFIG_REL: &str = "settings/snapshot-export-dir.json";
const DEFAULT_EXPORT_SUBDIR: &str = "崽记快照导出";

/// 解析默认快照导出目录：优先下载目录，其次文档/桌面目录，最后回退应用本地数据目录。
pub(super) fn default_export_dir<R: tauri::Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    let p = app.path();
    if let Ok(dir) = p
        .download_dir()
        .or_else(|_| p.document_dir())
        .or_else(|_| p.desktop_dir())
    {
        return Ok(dir.join(DEFAULT_EXPORT_SUBDIR));
    }
    p.app_local_data_dir()
        .map(|root| root.join("snapshot-exports"))
        .map_err(|error| format!("无法定位默认快照导出目录：{error}"))
}

/// 获取快照导出目录配置文件路径 `app_data_dir()/settings/snapshot-export-dir.json`。
pub(super) fn export_dir_config_path<R: tauri::Runtime>(
    app: &AppHandle<R>,
) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|root| root.join(EXPORT_DIR_CONFIG_REL))
        .map_err(|error| format!("无法定位快照导出目录配置文件：{error}"))
}

/// 解析当前生效的快照导出目录、默认目录与自定义标记（配置缺失或无效时回退默认目录）。
pub(super) fn resolve_current_export_dir<R: tauri::Runtime>(
    app: &AppHandle<R>,
) -> Result<(PathBuf, PathBuf, bool), String> {
    let default_dir = default_export_dir(app)?;
    let config_path = export_dir_config_path(app)?;
    match read_custom_export_dir(&config_path).unwrap_or(None) {
        Some(custom) if path_key(&custom) != path_key(&default_dir) => {
            Ok((custom, default_dir, true))
        }
        _ => Ok((default_dir.clone(), default_dir, false)),
    }
}

// 同毫秒并发写入时的临时文件自增序号，避免临时文件名冲突。
static TMP_SEQ: AtomicU64 = AtomicU64::new(0);
// 记录本会话成功写入过快照 JSON 的导出目录规范键，供资源管理器定位校验复用。
static EXPORTED_DIR_KEYS: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();

/// 获取目录选择弹框的初始定位目录：优先当前目录，其次回退其已存在的父目录。
pub(super) fn resolve_dialog_initial_dir(current_dir: &Path) -> Option<PathBuf> {
    if current_dir.is_dir() {
        return Some(current_dir.to_path_buf());
    }
    current_dir
        .parent()
        .filter(|parent| parent.is_dir())
        .map(Path::to_path_buf)
}

/// 记录已成功写入快照的目录规范键，兼容指定临时目录导出后的定位打开。
pub(super) fn record_exported_dir(dir: &Path) {
    let key = path_key(dir);
    let store = EXPORTED_DIR_KEYS.get_or_init(|| Mutex::new(HashSet::new()));
    if let Ok(mut guard) = store.lock() {
        guard.insert(key);
    }
}

/// 获取本会话记录过的已导出目录规范键快照。
pub(super) fn recorded_exported_dir_keys() -> HashSet<String> {
    let Some(store) = EXPORTED_DIR_KEYS.get() else {
        return HashSet::new();
    };
    store.lock().map(|guard| guard.clone()).unwrap_or_default()
}

/// 将快照 JSON 原子写入目标目录；遇重名自动递增 `name (1).json`，绝不静默覆盖。
pub(super) fn write_unique_json_atomic(
    dir: &Path,
    sanitized_name: &str,
    json_bytes: &[u8],
) -> Result<(PathBuf, String), String> {
    validate_export_dir(dir)?;
    fs::create_dir_all(dir).map_err(|error| format!("无法创建快照导出目录：{error}"))?;
    let dir_meta =
        fs::symlink_metadata(dir).map_err(|error| format!("无法核验快照导出目录状态：{error}"))?;
    if is_forbidden_ancestor_reparse(dir, &dir_meta) || !dir_meta.is_dir() {
        return Err("安全限制：导出目录不能是符号链接、目录联接或普通文件。".into());
    }
    let stem = sanitized_name
        .strip_suffix(".json")
        .unwrap_or("zaiji-snapshot");
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let tmp_id = TMP_SEQ.fetch_add(1, Ordering::Relaxed);
    let tmp = dir.join(format!(
        ".zaiji-snapshot-{}-{stamp}-{tmp_id}.tmp",
        std::process::id()
    ));
    fs::write(&tmp, json_bytes).map_err(|error| format!("写入快照 JSON 文件失败：{error}"))?;
    for seq in 0u32..10_000 {
        let candidate_name = if seq == 0 {
            format!("{stem}.json")
        } else {
            format!("{stem} ({seq}).json")
        };
        let target = dir.join(&candidate_name);
        match fs::hard_link(&tmp, &target) {
            Ok(()) => {
                let _ = fs::remove_file(&tmp);
                return Ok((target, candidate_name));
            }
            Err(err) if err.kind() == io::ErrorKind::AlreadyExists => continue,
            Err(_) => {
                if fs::symlink_metadata(&target).is_ok() {
                    continue;
                }
                if fs::rename(&tmp, &target).is_ok() {
                    return Ok((target, candidate_name));
                }
            }
        }
    }
    let _ = fs::remove_file(&tmp);
    Err("导出目录中同名快照文件数量过多，请整理目录或修改文件名后重试。".into())
}

/// 校验并原子落盘快照 JSON，同步登记已导出目录，返回 `(完整路径, 实际文件名, 字节数)`。
pub(super) fn persist_snapshot_json(
    export_dir: &Path,
    file_name: &str,
    content: &str,
) -> Result<(String, String, usize), String> {
    let json_bytes = validate_json_content(content)?;
    let clean_name = sanitize_json_file_name(file_name);
    let (saved_path, actual_name) = write_unique_json_atomic(export_dir, &clean_name, json_bytes)?;
    let final_path = fs::canonicalize(&saved_path).unwrap_or(saved_path);
    record_exported_dir(export_dir);
    if let Some(parent) = final_path.parent() {
        record_exported_dir(parent);
    }
    Ok((display_path(&final_path), actual_name, json_bytes.len()))
}

/// 校验待定位的快照文件路径：必须位于允许目录内且为真实本地 `.json` 文件。
pub(super) fn validate_reveal_json_path(
    target: &Path,
    allowed_dirs: &[PathBuf],
    recorded_dir_keys: &HashSet<String>,
) -> Result<String, String> {
    let raw = target.to_string_lossy();
    if raw.trim().is_empty()
        || raw.chars().any(char::is_control)
        || raw.contains('"')
        || !target.is_absolute()
        || target
            .components()
            .any(|part| matches!(part, Component::ParentDir))
    {
        return Err("待定位的快照文件路径无效。".into());
    }
    if !target
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("json"))
    {
        return Err("仅支持定位已导出的 JSON 快照文件。".into());
    }
    let meta = fs::symlink_metadata(target).map_err(|_| "导出的快照文件不存在或已被移动。")?;
    if is_forbidden_file_reparse(target, &meta) || !meta.is_file() {
        return Err("目标路径不是有效的本地快照文件。".into());
    }
    let parent = target.parent().ok_or("无法确认快照文件所在目录。")?;
    let parent_key = path_key(parent);
    let in_allowed = allowed_dirs.iter().any(|dir| path_key(dir) == parent_key)
        || recorded_dir_keys.contains(&parent_key);
    if !in_allowed {
        return Err("安全限制：仅允许定位已配置或本次导出目录中的快照文件。".into());
    }
    let canonical = fs::canonicalize(target).unwrap_or_else(|_| target.to_path_buf());
    Ok(display_path(&canonical))
}
