//! 诊断日志与导出压缩包的目标路径防联接校验、ADS/UNC/网络盘拦截、跨用户/系统目录黑名单与会话级保存授权集。

#[rustfmt::skip]
use crate::{
    pet_model_path_check::path_key, protocol_utils::{is_forbidden_ancestor_reparse, is_forbidden_file_reparse},
    win_security::{current_user_profile_prefix, ensure_safe_local_dir, has_ntfs_ads_colon, known_protected_system_prefixes},
};
#[rustfmt::skip]
use std::{collections::HashSet, fs, io::ErrorKind, path::{Component, Path, PathBuf}, sync::{Mutex, OnceLock}};
use windows_sys::Win32::Storage::FileSystem::GetDriveTypeW;

static APPROVED_DIAG_PATHS: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();
#[rustfmt::skip]
const RESERVED_DOS: [&str; 24] = [
    "CON", "PRN", "AUX", "NUL", "CONIN$", "CONOUT$", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6",
    "COM7", "COM8", "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];

/// 判断单个路径段是否命中 Windows DOS 保留设备名（含扩展名前空格、`CONIN$`/`CONOUT$` 与 Latin-1 上标数字变体）。
#[rustfmt::skip]
pub(crate) fn is_reserved_dos_segment(segment: &str) -> bool {
    let stem = segment.split('.').next().unwrap_or("").trim_end_matches(' ');
    let norm: String = stem.chars().map(|c| match c {
        '\u{00b9}' => '1', '\u{00b2}' => '2', '\u{00b3}' => '3', other => other.to_ascii_uppercase(),
    }).collect();
    RESERVED_DOS.contains(&norm.as_str())
}

/// 校验目标目录及其到盘符根之间所有已存在的祖先节点均为受信任本地磁盘上的非联接实体目录（阻断 UNC/网络盘/SUBST 隐藏联接）。
#[rustfmt::skip]
pub(crate) fn ensure_existing_ancestors_safe(dir: &Path, label: &str) -> Result<(), String> {
    let Some(raw) = dir.to_str() else { return Err(format!("{label}路径编码无效。")); };
    let clean = raw.strip_prefix(r"\\?\").or_else(|| raw.strip_prefix("//?/")).unwrap_or(raw);
    if clean.is_empty() || clean.chars().any(char::is_control) || has_ntfs_ads_colon(clean) || matches!(clean.as_bytes(), [b'\\' | b'/', b'\\' | b'/', ..]) {
        return Err(format!("安全限制：{label}不支持网络 UNC、设备路径或备用数据流。"));
    }
    let &[drive @ (b'A'..=b'Z' | b'a'..=b'z'), b':', b'\\' | b'/', ..] = clean.as_bytes() else {
        return Err(format!("{label}必须为本地磁盘绝对路径。"));
    };
    let body = clean[3..].trim_end_matches(['\\', '/']);
    if !body.is_empty() && body.split(['\\', '/']).any(|s| s.is_empty() || s == "." || s == ".." || s.ends_with(['.', ' ']) || is_reserved_dos_segment(s)) {
        return Err(format!("{label}路径包含非法跳转段、保留设备名或段尾空格/句点。"));
    }
    ensure_trusted_local_drive(drive, label)?;
    let ancs: Vec<&Path> = Path::new(clean).ancestors().take_while(|a| a.to_string_lossy().trim_end_matches(['\\', '/']).len() > 3).collect();
    for anc in ancs.into_iter().rev() {
        match fs::symlink_metadata(anc) {
            Ok(m) if !m.is_dir() || is_forbidden_ancestor_reparse(anc, &m) => return Err(format!("安全限制：{label}祖先路径包含受禁重解析点或非目录。")),
            Ok(_) => {}
            Err(e) if e.kind() == ErrorKind::NotFound => break,
            Err(e) => return Err(format!("无法核验{label}祖先路径状态：{e}")),
        }
    }
    Ok(())
}

/// 登记经原生保存对话框由用户亲手确认的 `.zip` 导出路径。
#[rustfmt::skip]
pub(crate) fn approve_diagnostic_path(path: &Path) {
    if let Ok(mut set) = APPROVED_DIAG_PATHS.get_or_init(|| Mutex::new(HashSet::new())).lock() { set.insert(path_key(path)); }
}

/// 检查目标 `.zip` 路径是否已在本会话经系统保存对话框显式授权。
#[rustfmt::skip]
pub(crate) fn is_diagnostic_path_approved(path: &Path) -> bool {
    APPROVED_DIAG_PATHS.get_or_init(|| Mutex::new(HashSet::new())).lock().is_ok_and(|set| set.contains(&path_key(path)))
}

/// 校验日志目录全祖先链无符号链接或目录联接后创建实体目录，防止管理员权限日志落盘穿透。
pub(crate) fn ensure_safe_logs_dir(logs_dir: &Path) -> Result<(), String> {
    ensure_safe_local_dir(logs_dir)
}

/// 校验待追加打开的滚动日志文件不是符号链接、联接或目录。
#[rustfmt::skip]
pub(crate) fn ensure_safe_append_target(path: &Path) -> Result<(), String> {
    match fs::symlink_metadata(path) {
        Ok(meta) if is_forbidden_file_reparse(path, &meta) || !meta.is_file() => Err("安全限制：拒绝向符号链接、联接或目录追加日志。".into()),
        Ok(_) => Ok(()),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(()),
        Err(e) => Err(format!("无法核验目标日志文件状态：{e}")),
    }
}

/// 校验本地盘符卷为真实本地磁盘且非 `SUBST` 虚拟盘别名（在访问路径元数据前阻断远端 SMB 请求）。
#[rustfmt::skip]
pub(crate) fn ensure_trusted_local_drive(drive_ascii: u8, label: &str) -> Result<(), String> {
    let up = drive_ascii.to_ascii_uppercase();
    let root_w = [u16::from(up), u16::from(b':'), u16::from(b'\\'), 0];
    // SAFETY: `root_w` 为 NUL 结尾 `X:\` 宽串，`GetDriveTypeW` 仅查询本地卷管理器设备类型不发起远端 I/O。
    if !matches!(unsafe { GetDriveTypeW(root_w.as_ptr()) }, 2 | 3 | 6) {
        return Err(format!("安全限制：{label}所在驱动器不是受信任的本地磁盘卷。"));
    }
    let exp_root = format!("{}:\\", up as char);
    let ok = fs::canonicalize(&exp_root).is_ok_and(|p| {
        let s = p.to_string_lossy();
        s.strip_prefix(r"\\?\").unwrap_or(&s).eq_ignore_ascii_case(&exp_root)
    });
    ok.then_some(()).ok_or_else(|| format!("安全限制：{label}所在盘符为 SUBST 虚拟别名或不可用卷。"))
}

/// 校验已解析的本地目标路径不属于系统受保护目录（Windows/Program Files/ProgramData）或跨用户账户目录。
#[rustfmt::skip]
pub(crate) fn ensure_not_system_or_other_user_path(check_path: &Path, label: &str) -> Result<(), String> {
    let mut lower = check_path.to_string_lossy().trim_start_matches(r"\\?\").replace('/', r"\").to_ascii_lowercase();
    while lower.len() > 3 && lower.ends_with('\\') { lower.pop(); }
    for prefix in known_protected_system_prefixes() {
        if !prefix.is_empty() && (lower == prefix || lower.starts_with(&format!("{prefix}\\"))) {
            return Err(format!("安全限制：禁止将{label}保存到系统受保护目录。"));
        }
    }
    if let Some(my_profile) = current_user_profile_prefix()
        && let Some((users_parent, _)) = my_profile.rsplit_once('\\')
        && users_parent.ends_with(r":\users")
        && (lower == users_parent || (lower.starts_with(&format!("{users_parent}\\")) && lower != my_profile && !lower.starts_with(&format!("{my_profile}\\"))))
    {
        return Err(format!("安全限制：禁止跨用户账户目录保存{label}。"));
    }
    Ok(())
}

/// 校验已导出待定位的本地文件：阻断 ADS、UNC/混合斜杠/设备路径、网络盘、保留设备名、祖先联接与扩展名伪装，返回规范路径。
#[rustfmt::skip]
pub(crate) fn canonicalize_safe_reveal_file(target: &Path, expected_ext: &str, label: &str) -> Result<PathBuf, String> {
    let Some(raw) = target.to_str() else { return Err(format!("待定位的{label}路径编码无效。")); };
    if raw.is_empty() || raw.chars().any(char::is_control) || raw.contains('"') || has_ntfs_ads_colon(raw)
        || matches!(raw.as_bytes(), [b'\\' | b'/', b'\\' | b'/', ..])
    {
        return Err(format!("待定位的{label}路径无效。"));
    }
    let &[drive @ (b'A'..=b'Z' | b'a'..=b'z'), b':', b'\\' | b'/', ..] = raw.as_bytes() else {
        return Err(format!("待定位的{label}路径必须为本地磁盘绝对路径。"));
    };
    if raw[3..].split(['\\', '/']).any(|s| s.is_empty() || s == "." || s == ".." || s.ends_with(['.', ' ']) || is_reserved_dos_segment(s))
        || target.components().any(|part| matches!(part, Component::ParentDir | Component::CurDir))
    {
        return Err(format!("待定位的{label}路径无效。"));
    }
    if !target.extension().is_some_and(|ext| ext.eq_ignore_ascii_case(expected_ext)) {
        return Err(format!("仅支持定位已导出的 {} {label}。", expected_ext.to_ascii_uppercase()));
    }
    ensure_trusted_local_drive(drive, label)?;
    let parent = target.parent().ok_or_else(|| format!("无法确认{label}所在目录。"))?;
    ensure_existing_ancestors_safe(parent, label)?;
    let meta = fs::symlink_metadata(target).map_err(|_| format!("导出的{label}不存在或已被移动。"))?;
    if is_forbidden_file_reparse(target, &meta) || !meta.is_file() { return Err(format!("目标路径不是有效的本地{label}。")); }
    fs::canonicalize(target).map_err(|_| format!("无法解析待定位{label}规范路径。"))
}

/// 校验诊断包自定义导出目标：拒绝 ADS、UNC/混合斜杠/设备路径、网络盘/SUBST、重解析点、系统目录及跨用户目录。
#[rustfmt::skip]
pub(crate) fn validate_diagnostic_destination(raw: &str) -> Result<PathBuf, String> {
    if raw.is_empty() || raw.chars().any(char::is_control) || has_ntfs_ads_colon(raw) {
        return Err("诊断包目标路径包含非法字符或备用数据流。".into());
    }
    if matches!(raw.as_bytes(), [b'\\' | b'/', b'\\' | b'/', ..]) {
        return Err("诊断包目标路径不支持网络 UNC 或设备前缀路径。".into());
    }
    let &[drive @ (b'A'..=b'Z' | b'a'..=b'z'), b':', b'\\' | b'/', ..] = raw.as_bytes() else {
        return Err("诊断包目标路径必须为规范的本地磁盘绝对路径。".into());
    };
    if raw.ends_with(['\\', '/']) { return Err("诊断包目标路径不能以目录分隔符结尾。".into()); }
    if !raw[3..].contains(['\\', '/']) { return Err("安全限制：不能直接将诊断包保存到磁盘根目录，请选择子文件夹。".into()); }
    for seg in raw[3..].split(['\\', '/']) {
        if seg.is_empty() || seg == "." || seg == ".." || seg.ends_with(['.', ' ']) || is_reserved_dos_segment(seg) {
            return Err("诊断包目标路径包含非法跳转段、保留设备名或段尾空格/句点。".into());
        }
    }
    ensure_trusted_local_drive(drive, "诊断包目标路径")?;
    let path = PathBuf::from(raw.replace('/', r"\"));
    let has_stem = path.file_stem().and_then(|s| s.to_str()).is_some_and(|s| !s.is_empty());
    let is_zip = path.extension().and_then(|e| e.to_str()).is_some_and(|e| e.eq_ignore_ascii_case("zip"));
    if !has_stem || !is_zip { return Err("诊断包目标文件必须以有效文件名加 .zip 结尾。".into()); }
    let parent = path.parent().filter(|p| !p.as_os_str().is_empty()).ok_or("诊断包目标路径缺少父目录。")?;
    ensure_existing_ancestors_safe(parent, "诊断包目标路径")?;
    let mut nearest_existing: Option<&Path> = None;
    let ancs: Vec<&Path> = parent.ancestors().take_while(|a| a.to_string_lossy().trim_end_matches(['\\', '/']).len() > 3).collect();
    for anc in ancs.into_iter().rev() {
        if fs::symlink_metadata(anc).is_ok() { nearest_existing = Some(anc); } else { break; }
    }
    if nearest_existing == Some(parent) {
        match fs::symlink_metadata(&path) {
            Ok(meta) if is_forbidden_file_reparse(&path, &meta) || !meta.is_file() => return Err("诊断包目标路径不能是目录、设备或链接。".into()),
            Ok(_) => {}
            Err(e) if e.kind() == ErrorKind::NotFound => {}
            Err(e) => return Err(format!("无法核验诊断包目标路径状态：{e}")),
        }
    }
    let check_path = if let Some(existing) = nearest_existing {
        let canon = fs::canonicalize(existing).map_err(|_| "诊断包目标父目录不可访问。")?;
        canon.join(path.strip_prefix(existing).unwrap_or(Path::new("")))
    } else {
        path.clone()
    };
    ensure_not_system_or_other_user_path(&check_path, "诊断包")?;
    Ok(path)
}
