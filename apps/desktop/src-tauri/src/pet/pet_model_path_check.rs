// 桌崽模型目录路径规范化、Windows 大小写不敏感嵌套判定与目标目录可写校验。
use crate::protocol_utils::is_forbidden_ancestor_reparse;
use serde::{Deserialize, Serialize};
use std::{
    collections::HashSet,
    fs,
    path::{Component, Path, PathBuf},
    sync::{Mutex, OnceLock},
    time::{SystemTime, UNIX_EPOCH},
};

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PetModelDirConfig {
    pub(crate) custom_dir: Option<String>,
}

/// 从指定配置文件读取并严格复核自定义模型目录；缺失、为空或不满足安全边界时自动回退 `None`。
pub(crate) fn read_validated_custom_dir(config_path: &Path) -> Result<Option<PathBuf>, String> {
    if !config_path.exists() {
        return Ok(None);
    }
    let bytes = fs::read(config_path).map_err(|e| format!("无法读取模型存储目录配置：{e}"))?;
    let parsed: PetModelDirConfig =
        serde_json::from_slice(&bytes).map_err(|e| format!("模型存储目录配置无法解析：{e}"))?;
    let Some(raw) = parsed
        .custom_dir
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    else {
        return Ok(None);
    };
    let candidate = PathBuf::from(raw);
    if let Err(reason) = validate_custom_storage_dir_path(&candidate) {
        crate::diagnostics::backend_log::warn(
            "storage",
            &format!("已忽略不安全桌崽模型目录配置：{reason}"),
        );
        return Ok(None);
    }
    Ok(Some(candidate))
}

/// 会话级已授权原生目录集合（防止 WebView IPC 传入未经系统目录选择器确认的任意路径）。
pub(crate) struct ApprovedDirSet(OnceLock<Mutex<HashSet<String>>>);

impl ApprovedDirSet {
    /// 构造常量初始化的空已授权目录集合。
    pub(crate) const fn new() -> Self {
        Self(OnceLock::new())
    }
    /// 登记经原生对话框选择的目录键。
    pub(crate) fn approve(&self, path: &Path) {
        if let Ok(mut set) = self.0.get_or_init(|| Mutex::new(HashSet::new())).lock() {
            set.insert(path_key(path));
        }
    }

    /// 校验目标路径是否命中当前/默认目录，或已在本会话经原生对话框显式授权。
    pub(crate) fn is_allowed(&self, target: &Path, known: &[&Path]) -> bool {
        let key = path_key(target);
        known.iter().any(|base| key == path_key(base))
            || self
                .0
                .get_or_init(|| Mutex::new(HashSet::new()))
                .lock()
                .is_ok_and(|set| set.contains(&key))
    }
}

/// 两个目录路径的合法关系：相同（无需迁移）或互不相交（可执行迁移）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum PathRelation {
    Same,
    Disjoint,
}

/// 去除 Windows `\\?\` 扩展路径前缀，便于展示与一致比对。
fn strip_verbatim_prefix(path: PathBuf) -> PathBuf {
    let raw = path.to_string_lossy();
    if let Some(stripped) = raw.strip_prefix(r"\\?\") {
        return PathBuf::from(stripped);
    }
    path
}

/// 规范化路径用于 Windows 大小写不敏感与子/父目录包含关系比对。
fn normalize_path_for_compare(path: &Path) -> PathBuf {
    if let Ok(canonical) = fs::canonicalize(path) {
        return strip_verbatim_prefix(canonical);
    }
    let mut missing = Vec::new();
    let mut cursor = path;
    while !cursor.exists() {
        let Some(name) = cursor.file_name() else {
            break;
        };
        missing.push(name.to_os_string());
        let Some(parent) = cursor.parent() else {
            break;
        };
        cursor = parent;
    }
    let mut base = fs::canonicalize(cursor)
        .map(strip_verbatim_prefix)
        .unwrap_or_else(|_| cursor.to_path_buf());
    for part in missing.into_iter().rev() {
        base.push(part);
    }
    base
}

/// 生成用于 Windows 路径等价及嵌套判断的小写规范键。
pub(crate) fn path_key(path: &Path) -> String {
    let normalized = normalize_path_for_compare(path);
    let mut text = normalized
        .to_string_lossy()
        .replace('/', "\\")
        .to_ascii_lowercase();
    while text.len() > 3 && text.ends_with('\\') {
        text.pop();
    }
    text
}

/// 判断 `parent` 是否为 `child` 的严格父目录（防止 `C:\a` 误判 `C:\ab`）。
fn is_strict_parent(parent: &str, child: &str) -> bool {
    if parent.ends_with('\\') {
        child.len() > parent.len() && child.starts_with(parent)
    } else {
        child.starts_with(parent) && child.as_bytes().get(parent.len()) == Some(&b'\\')
    }
}

/// 校验自定义桌崽模型存储目录边界（读配置与写迁移共用：拒绝盘符根、UNC、相对跳转、系统受保护目录与禁止重解析点）。
pub(crate) fn validate_custom_storage_dir_path(target: &Path) -> Result<(), String> {
    let raw = target.to_string_lossy();
    let trimmed = raw.trim();
    if trimmed.is_empty() || raw.chars().any(char::is_control) {
        return Err("目标目录路径包含非法字符。".into());
    }
    if trimmed.starts_with(r"\\") || trimmed.starts_with("//") {
        return Err("目标目录不支持网络 UNC 或设备路径。".into());
    }
    if !target.is_absolute()
        || target
            .components()
            .any(|part| matches!(part, Component::ParentDir | Component::CurDir))
    {
        return Err("目标目录必须是规范的绝对路径。".into());
    }
    if trimmed.trim_end_matches(['\\', '/']).len() <= 3 {
        return Err("安全限制：不能直接选择磁盘根目录作为桌崽模型存储目录。".into());
    }
    for ancestor in target.ancestors() {
        let s = ancestor.to_string_lossy();
        if s.trim_end_matches(['\\', '/']).len() <= 3 {
            break;
        }
        if let Ok(meta) = fs::symlink_metadata(ancestor) {
            if is_forbidden_ancestor_reparse(ancestor, &meta) {
                return Err("安全限制：目标目录及其祖先路径不能包含符号链接或目录联接。".into());
            }
            if !meta.is_dir() {
                return Err("目标路径已存在同名文件，请选择文件夹。".into());
            }
        }
    }
    let key = path_key(target);
    for sys in crate::win_security::known_protected_system_prefixes() {
        if key == sys || is_strict_parent(&sys, &key) {
            return Err("安全限制：禁止将桌崽模型存储在系统受保护目录内。".into());
        }
    }
    Ok(())
}

/// 校验目标路径合法性、禁止符号链接与子/父目录嵌套，并探测目标目录可创建可写。
pub(crate) fn validate_and_prepare_target(
    current: &Path,
    target: &Path,
) -> Result<PathRelation, String> {
    validate_custom_storage_dir_path(target)?;
    let current_key = path_key(current);
    let target_key = path_key(target);
    if current_key == target_key {
        return Ok(PathRelation::Same);
    }
    if is_strict_parent(&current_key, &target_key) || is_strict_parent(&target_key, &current_key) {
        return Err("目标目录不能是当前模型目录的子目录或父目录，请选择其他位置。".into());
    }
    let existed = target.exists();
    fs::create_dir_all(target).map_err(|error| format!("无法创建目标目录：{error}"))?;
    // 通过写入并删除临时探针文件验证当前进程对目标目录具备真实写权限。
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let probe = target.join(format!(".zaiji-write-probe-{}-{stamp}", std::process::id()));
    if let Err(error) = fs::write(&probe, b"ok") {
        if !existed {
            let _ = fs::remove_dir(target);
        }
        return Err(format!("目标目录不可写或无权限：{error}"));
    }
    let _ = fs::remove_file(&probe);
    Ok(PathRelation::Disjoint)
}
