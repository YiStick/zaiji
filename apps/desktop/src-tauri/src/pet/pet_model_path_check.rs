// 桌崽模型目录路径规范化、跨用户/系统/个人顶层目录黑名单、本地卷/ADS/重解析点拦截与可写校验。
#[rustfmt::skip]
use crate::{
    diagnostics::dest_guard::ensure_not_system_or_other_user_path, protocol_utils::is_forbidden_ancestor_reparse,
    win_security::{current_user_profile_prefix, ensure_safe_local_dir, has_ntfs_ads_colon},
};
use serde::{Deserialize, Serialize};
#[rustfmt::skip]
use std::{
    collections::HashSet, env, fs::{self, OpenOptions}, io::{ErrorKind, Write}, os::windows::fs::OpenOptionsExt,
    path::{Path, PathBuf}, ptr, sync::{Mutex, OnceLock}, time::{SystemTime, UNIX_EPOCH},
};
#[rustfmt::skip]
use windows_sys::Win32::{
    Storage::FileSystem::{FILE_FLAG_OPEN_REPARSE_POINT, GetDriveTypeW}, System::Com::CoTaskMemFree,
    UI::Shell::{FOLDERID_Desktop, FOLDERID_Documents, FOLDERID_Downloads, FOLDERID_Music, FOLDERID_Pictures, FOLDERID_Videos, SHGetKnownFolderPath},
};

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[rustfmt::skip]
pub(crate) struct PetModelDirConfig { pub(crate) custom_dir: Option<String> }

/// 从指定配置文件读取并严格复核自定义模型目录；缺失、为空或不满足安全边界时自动回退 `None`。
#[rustfmt::skip]
pub(crate) fn read_validated_custom_dir(config_path: &Path) -> Result<Option<PathBuf>, String> {
    if !config_path.exists() { return Ok(None); }
    let bytes = fs::read(config_path).map_err(|e| format!("无法读取模型存储目录配置：{e}"))?;
    let parsed: PetModelDirConfig = serde_json::from_slice(&bytes).map_err(|e| format!("模型存储目录配置无法解析：{e}"))?;
    let Some(raw) = parsed.custom_dir.as_deref().map(str::trim).filter(|s| !s.is_empty()) else { return Ok(None); };
    let candidate = PathBuf::from(raw);
    if let Err(reason) = validate_custom_storage_dir_path(&candidate) {
        crate::diagnostics::backend_log::warn("storage", &format!("已忽略不安全桌崽模型目录配置：{reason}"));
        return Ok(None);
    }
    Ok(Some(candidate))
}

/// 会话级已授权原生目录集合（防止 WebView IPC 传入未经系统目录选择器确认的任意路径）。
pub(crate) struct ApprovedDirSet(OnceLock<Mutex<HashSet<String>>>);

impl ApprovedDirSet {
    #[rustfmt::skip]
    pub(crate) const fn new() -> Self { Self(OnceLock::new()) }

    pub(crate) fn approve(&self, path: &Path) {
        if let Ok(mut set) = self.0.get_or_init(|| Mutex::new(HashSet::new())).lock() {
            set.insert(path_key(path));
        }
    }

    pub(crate) fn is_allowed(&self, target: &Path, known: &[&Path]) -> bool {
        let key = path_key(target);
        #[rustfmt::skip]
        let in_set = self.0.get_or_init(|| Mutex::new(HashSet::new())).lock().is_ok_and(|s| s.contains(&key));
        known.iter().any(|base| key == path_key(base)) || in_set
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[rustfmt::skip]
pub(crate) enum PathRelation { Same, Disjoint }

#[rustfmt::skip]
fn strip_verbatim_prefix(path: PathBuf) -> PathBuf { path.to_string_lossy().strip_prefix(r"\\?\").map(PathBuf::from).unwrap_or(path) }

#[rustfmt::skip]
fn normalize_path_for_compare(path: &Path) -> PathBuf {
    if let Ok(canonical) = fs::canonicalize(path) { return strip_verbatim_prefix(canonical); }
    let (mut missing, mut cursor) = (Vec::new(), path);
    while !cursor.exists() {
        let (Some(name), Some(parent)) = (cursor.file_name(), cursor.parent()) else { break };
        missing.push(name.to_os_string());
        cursor = parent;
    }
    let mut base = fs::canonicalize(cursor).map(strip_verbatim_prefix).unwrap_or_else(|_| cursor.to_path_buf());
    for part in missing.into_iter().rev() { base.push(part); }
    base
}

/// 生成用于 Windows 路径等价及嵌套判断的小写规范键。
pub(crate) fn path_key(path: &Path) -> String {
    #[rustfmt::skip]
    let mut text = normalize_path_for_compare(path).to_string_lossy().replace('/', "\\").to_ascii_lowercase();
    while text.len() > 3 && text.ends_with('\\') {
        text.pop();
    }
    text
}

/// 判断 `parent` 是否为 `child` 的严格父目录（防止 `C:\a` 误判 `C:\ab`）。
#[rustfmt::skip]
pub(crate) fn is_strict_parent(parent: &str, child: &str) -> bool {
    if parent.ends_with('\\') { child.len() > parent.len() && child.starts_with(parent) }
    else { child.starts_with(parent) && child.as_bytes().get(parent.len()) == Some(&b'\\') }
}

/// 判断目标规范键是否直接命中用户主目录或桌面/文档/下载/云盘等个人顶层目录本身（仅允许其下的专属子文件夹）。
#[rustfmt::skip]
fn is_personal_top_level_dir(key: &str) -> bool {
    if let Some(profile) = current_user_profile_prefix() {
        if key == profile || profile.rsplit_once('\\').is_some_and(|(up, _)| key == up) { return true; }
        const SUBS: [&str; 12] = ["desktop", "documents", "downloads", "pictures", "music", "videos", "onedrive", "appdata", "appdata\\local", "appdata\\roaming", "appdata\\locallow", "saved games"];
        if SUBS.iter().any(|sub| key == format!("{profile}\\{sub}")) { return true; }
    }
    const ENVS: [&str; 5] = ["APPDATA", "LOCALAPPDATA", "OneDrive", "OneDriveConsumer", "OneDriveCommercial"];
    if ENVS.iter().any(|k| env::var_os(k).is_some_and(|v| !v.is_empty() && path_key(Path::new(&v)) == key)) {
        return true;
    }
    let folders = [&FOLDERID_Desktop, &FOLDERID_Documents, &FOLDERID_Downloads, &FOLDERID_Pictures, &FOLDERID_Music, &FOLDERID_Videos];
    folders.into_iter().any(|id| {
        let mut raw: *mut u16 = ptr::null_mut();
        // SAFETY: `id` 为标准 KnownFolder GUID，无论返回成功与否均按 COM 契约释放非空 `raw` 缓冲区。
        unsafe {
            let hr = SHGetKnownFolderPath(id, 0, ptr::null_mut(), &mut raw);
            if hr != 0 || raw.is_null() {
                if !raw.is_null() { CoTaskMemFree(raw.cast()); }
                return false;
            }
            let mut len = 0_usize;
            while *raw.add(len) != 0 { len += 1; }
            let s = String::from_utf16_lossy(std::slice::from_raw_parts(raw, len));
            CoTaskMemFree(raw.cast());
            !s.is_empty() && path_key(Path::new(&s)) == key
        }
    })
}

/// 校验自定义桌崽模型存储目录边界（拒绝 UNC/混合斜杠/网络盘/SUBST、盘符根、ADS、空段/尾空格句点、系统/跨用户/个人顶层目录及重解析点）。
#[rustfmt::skip]
pub(crate) fn validate_custom_storage_dir_path(target: &Path) -> Result<(), String> {
    let Some(raw) = target.to_str() else { return Err("目标目录路径编码无效。".into()); };
    if raw.is_empty() || raw.chars().any(char::is_control) || has_ntfs_ads_colon(raw) {
        return Err("目标目录路径包含非法字符或备用数据流。".into());
    }
    if matches!(raw.as_bytes(), [b'\\' | b'/', b'\\' | b'/', ..]) {
        return Err("目标目录不支持网络 UNC 或设备路径。".into());
    }
    let &[drive @ (b'A'..=b'Z' | b'a'..=b'z'), b':', b'\\' | b'/', ..] = raw.as_bytes() else {
        return Err("目标目录必须是规范的本地磁盘绝对路径。".into());
    };
    let body = raw[3..].trim_end_matches(['\\', '/']);
    if body.is_empty() { return Err("安全限制：不能直接选择磁盘根目录作为桌崽模型存储目录。".into()); }
    if body.split(['\\', '/']).any(|s| s.is_empty() || s == "." || s == ".." || s.ends_with(['.', ' '])) {
        return Err("目标目录路径包含非法跳转段、空段或段尾空格/句点。".into());
    }
    let up = drive.to_ascii_uppercase();
    let root_w = [u16::from(up), u16::from(b':'), u16::from(b'\\'), 0];
    // SAFETY: `root_w` 为 NUL 结尾 `X:\` 宽串，`GetDriveTypeW` 仅查询本地卷设备类型不发起远端 SMB 请求。
    if !matches!(unsafe { GetDriveTypeW(root_w.as_ptr()) }, 2 | 3 | 6) {
        return Err("目标目录所在驱动器不是受信任的本地磁盘卷。".into());
    }
    let exp_root = format!("{}:\\", up as char);
    if !fs::canonicalize(&exp_root).map(strip_verbatim_prefix).is_ok_and(|p| p.to_string_lossy().eq_ignore_ascii_case(&exp_root)) {
        return Err("目标目录所在盘符为 SUBST 虚拟别名或不可用卷。".into());
    }
    for ancestor in target.ancestors() {
        if ancestor.to_string_lossy().trim_end_matches(['\\', '/']).len() <= 3 { break; }
        match fs::symlink_metadata(ancestor) {
            Ok(m) if is_forbidden_ancestor_reparse(ancestor, &m) => return Err("安全限制：目标目录及其祖先路径不能包含符号链接或目录联接。".into()),
            Ok(m) if !m.is_dir() => return Err("目标路径已存在同名文件，请选择文件夹。".into()),
            Ok(_) => {}
            Err(e) if e.kind() == ErrorKind::NotFound => {}
            Err(e) => return Err(format!("无法核验目标目录状态：{e}")),
        }
    }
    ensure_not_system_or_other_user_path(&normalize_path_for_compare(target), "桌崽模型")?;
    if is_personal_top_level_dir(&path_key(target)) {
        return Err("安全限制：不能直接选择个人主目录或桌面/文档/下载等顶层目录本身，请新建专属子文件夹。".into());
    }
    Ok(())
}

/// 校验目标路径合法性、禁止符号链接与子/父目录嵌套，并经安全本地目录原语创建后探测可写性。
#[rustfmt::skip]
pub(crate) fn validate_and_prepare_target(current: &Path, target: &Path) -> Result<PathRelation, String> {
    validate_custom_storage_dir_path(target)?;
    let (current_key, target_key) = (path_key(current), path_key(target));
    if current_key == target_key { return Ok(PathRelation::Same); }
    if is_strict_parent(&current_key, &target_key) || is_strict_parent(&target_key, &current_key) {
        return Err("目标目录不能是当前模型目录的子目录或父目录，请选择其他位置。".into());
    }
    let existed = target.exists();
    ensure_safe_local_dir(target)?;
    let stamp = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_nanos();
    let probe = target.join(format!(".zaiji-write-probe-{}-{stamp}", std::process::id()));
    let probe_res = OpenOptions::new().write(true).create_new(true).custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
        .open(&probe).and_then(|mut f| f.write_all(b"ok"));
    let _ = fs::remove_file(&probe);
    if let Err(error) = probe_res {
        if !existed { let _ = fs::remove_dir(target); }
        return Err(format!("目标目录不可写或无权限：{error}"));
    }
    Ok(PathRelation::Disjoint)
}
