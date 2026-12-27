//! 诊断日志与导出压缩包的目标路径防联接校验、跨用户/系统目录黑名单与会话级保存授权集。

use crate::{
    pet_model_path_check::path_key,
    protocol_utils::{is_forbidden_ancestor_reparse, is_forbidden_file_reparse},
    win_security::{current_user_profile_prefix, known_protected_system_prefixes},
};
use std::{
    collections::HashSet,
    fs,
    path::{Component, Path, PathBuf},
    sync::{Mutex, OnceLock},
};

static APPROVED_DIAG_PATHS: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();

/// 登记经原生保存对话框由用户亲手确认的 `.zip` 导出路径。
pub(crate) fn approve_diagnostic_path(path: &Path) {
    if let Ok(mut set) = APPROVED_DIAG_PATHS
        .get_or_init(|| Mutex::new(HashSet::new()))
        .lock()
    {
        set.insert(path_key(path));
    }
}

/// 检查目标 `.zip` 路径是否已在本会话经系统保存对话框显式授权。
pub(crate) fn is_diagnostic_path_approved(path: &Path) -> bool {
    let key = path_key(path);
    APPROVED_DIAG_PATHS
        .get_or_init(|| Mutex::new(HashSet::new()))
        .lock()
        .is_ok_and(|set| set.contains(&key))
}

/// 校验日志目录全祖先链无符号链接或目录联接后创建实体目录，防止管理员权限日志落盘穿透。
pub(crate) fn ensure_safe_logs_dir(logs_dir: &Path) -> Result<(), String> {
    for ancestor in logs_dir.ancestors() {
        if ancestor
            .to_string_lossy()
            .trim_end_matches(['\\', '/'])
            .len()
            <= 3
        {
            break;
        }
        if let Ok(meta) = fs::symlink_metadata(ancestor)
            && (is_forbidden_ancestor_reparse(ancestor, &meta) || !meta.is_dir())
        {
            return Err("安全限制：日志目录或祖先路径包含符号链接、联接或非目录。".into());
        }
    }
    fs::create_dir_all(logs_dir).map_err(|err| format!("创建日志目录失败：{err}"))?;
    let meta = fs::symlink_metadata(logs_dir).map_err(|err| format!("核验日志目录失败：{err}"))?;
    if is_forbidden_ancestor_reparse(logs_dir, &meta) || !meta.is_dir() {
        return Err("安全限制：日志目录不能为符号链接或目录联接。".into());
    }
    Ok(())
}

/// 校验待追加打开的滚动日志文件不是符号链接、联接或目录。
pub(crate) fn ensure_safe_append_target(path: &Path) -> Result<(), String> {
    if let Ok(meta) = fs::symlink_metadata(path)
        && (is_forbidden_file_reparse(path, &meta) || !meta.is_file())
    {
        return Err("安全限制：拒绝向符号链接、联接或目录追加日志。".into());
    }
    Ok(())
}

/// 校验已解析的本地目标路径不属于系统受保护目录（Windows/Program Files/ProgramData）或跨用户账户目录。
pub(crate) fn ensure_not_system_or_other_user_path(
    check_path: &Path,
    label: &str,
) -> Result<(), String> {
    let lower = check_path
        .to_string_lossy()
        .trim_start_matches(r"\\?\")
        .replace('/', r"\")
        .to_ascii_lowercase();
    for prefix in known_protected_system_prefixes() {
        if !prefix.is_empty() && (lower == prefix || lower.starts_with(&format!("{prefix}\\"))) {
            return Err(format!("安全限制：禁止将{label}保存到系统受保护目录。"));
        }
    }
    if let Some(my_profile) = current_user_profile_prefix()
        && let Some((users_parent, _)) = my_profile.rsplit_once('\\')
        && users_parent.ends_with(r":\users")
        && lower.starts_with(&format!("{users_parent}\\"))
        && lower != my_profile
        && !lower.starts_with(&format!("{my_profile}\\"))
    {
        return Err(format!("安全限制：禁止跨用户账户目录保存{label}。"));
    }
    Ok(())
}

/// 校验诊断包自定义导出目标：拒绝 UNC、重解析点、系统目录（含 ProgramData）及跨用户 `Users\<other>` 目录。
pub(crate) fn validate_diagnostic_destination(raw: &str) -> Result<PathBuf, String> {
    if raw.chars().any(char::is_control) {
        return Err("诊断包目标路径包含非法控制字符。".into());
    }
    if raw.starts_with(r"\\") || raw.starts_with("//") {
        return Err("诊断包目标路径不支持网络 UNC 或设备前缀路径。".into());
    }
    let path = PathBuf::from(raw.replace('/', r"\"));
    if !path.is_absolute()
        || path
            .components()
            .any(|part| matches!(part, Component::ParentDir | Component::CurDir))
    {
        return Err("诊断包目标路径必须为无上级跳转的绝对路径。".into());
    }
    let is_zip = path
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("zip"));
    if !is_zip {
        return Err("诊断包目标文件必须以 .zip 结尾。".into());
    }
    if let Ok(meta) = fs::symlink_metadata(&path)
        && (is_forbidden_file_reparse(&path, &meta) || meta.is_dir())
    {
        return Err("诊断包目标路径不能是目录或链接。".into());
    }
    let parent = path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .ok_or("诊断包目标路径缺少父目录。")?;
    let mut nearest_existing: Option<PathBuf> = None;
    for ancestor in parent.ancestors() {
        let s = ancestor.to_string_lossy();
        if s.trim_end_matches(['\\', '/']).len() <= 3 {
            break;
        }
        if let Ok(meta) = fs::symlink_metadata(ancestor) {
            if is_forbidden_ancestor_reparse(ancestor, &meta) || !meta.is_dir() {
                return Err("诊断包目标祖先路径不能包含符号链接、联接或非目录。".into());
            }
            if nearest_existing.is_none() {
                nearest_existing = Some(ancestor.to_path_buf());
            }
        }
    }
    let check_path = if let Some(existing) = nearest_existing {
        let canon = fs::canonicalize(&existing).map_err(|_| "诊断包目标父目录不可访问。")?;
        canon.join(path.strip_prefix(&existing).unwrap_or(Path::new("")))
    } else {
        path.clone()
    };
    ensure_not_system_or_other_user_path(&check_path, "诊断包")?;
    Ok(path)
}
