//! NTFS 重解析标签鉴别（放行 OneDrive 按需云同步标签、阻断联接与符号链接）及信任锚点内逐层建目录辅助。

use std::{
    ffi::OsString,
    fs,
    io::{self, ErrorKind},
    os::windows::{
        ffi::{OsStrExt, OsStringExt},
        fs::MetadataExt,
    },
    path::{Component, Path, PathBuf},
};
use windows_sys::Win32::{
    Foundation::INVALID_HANDLE_VALUE,
    Storage::FileSystem::{FindClose, FindFirstFileW, WIN32_FIND_DATAW},
};

#[path = "reparse_volume.rs"]
mod volume;
pub(crate) use volume::{
    ensure_plain_marker_file, has_plain_file, is_plain_or_volume_mount_dir, is_volume_mount_point,
};
#[cfg(test)]
pub(crate) use volume::{is_volume_mount_substitute_name, read_mount_point_substitute_name};

/// Windows 重解析点文件属性位（`FILE_ATTRIBUTE_REPARSE_POINT`）。
pub(crate) const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
/// 受控业务根目录边界名：此边界及以上允许系统级用户目录分区挂载点，边界自身及内部严禁任何联接。
const MANAGED_ROOT_NAMES: &[&str] = &[
    "com.zaiji.desktop",
    "com.stick.yys-tauri-smoke",
    "ZaijiRecoveryBackup",
    ".pinganchong-instances",
    "multi-accounts",
];

/// 逐级目录准备失败的分类错误，区分重解析点安全拦截与真实磁盘/权限 I/O 错误。
#[derive(Debug)]
pub(crate) enum PlainDirError {
    /// 路径结构非法（如含 `..` 父级跳转）。
    InvalidPath(&'static str),
    /// 命中禁止信任的符号链接、NTFS 目录联接或非目录节点。
    ForbiddenReparse,
    /// 真实操作系统文件系统错误（如权限不足、磁盘已满、路径不存在）。
    Io(PathBuf, io::Error),
}

impl PlainDirError {
    /// 按调用方业务目录标签格式化面向用户的准确中文错误说明。
    pub(crate) fn format_labeled(&self, label: &str) -> String {
        match self {
            Self::InvalidPath(reason) => format!("{label}路径无效：{reason}"),
            Self::ForbiddenReparse => format!("{label}不是独立目录，已停止操作。"),
            Self::Io(path, err) => format!("无法准备{label}（{}）：{err}", path.display()),
        }
    }
}

/// 在宽字符层零损剥离路径末尾斜杠与反斜杠（盘符根如 `C:\` 保留根斜杠），返回规范路径与 UTF-16 单元数。
#[rustfmt::skip]
pub(crate) fn strip_trailing_separators_wide(path: &Path) -> (PathBuf, usize) {
    let mut wide: Vec<u16> = path.as_os_str().encode_wide().collect();
    let min_len = match wide.as_slice() {
        [_, colon, sep, ..] if *colon == u16::from(b':') && (*sep == u16::from(b'\\') || *sep == u16::from(b'/')) => 3,
        _ => 0,
    };
    while wide.len() > min_len && matches!(wide.last().copied(), Some(c) if c == u16::from(b'\\') || c == u16::from(b'/')) {
        wide.pop();
    }
    let len = wide.len();
    (PathBuf::from(OsString::from_wide(&wide)), len)
}

/// 判断 NTFS 重解析标签是否属于 Windows Cloud Files / OneDrive 按需同步节点。
pub(crate) fn is_cloud_reparse_tag(tag: u32) -> bool {
    tag == 0x8000_001A || tag == 0x8000_0021 || (tag & 0xFFFF_0FFF) == 0x9000_001A
}

/// 通过 Win32 `FindFirstFileW` 读取重解析点的 `dwReserved0` 标签；读取失败返回 `None`（按拒绝处理）。
pub(crate) fn read_reparse_tag(path: &Path) -> Option<u32> {
    let (clean, unit_len) = strip_trailing_separators_wide(path);
    if unit_len <= 3 {
        return None;
    }
    let wide: Vec<u16> = clean.as_os_str().encode_wide().chain(Some(0)).collect();
    // SAFETY: `WIN32_FIND_DATAW` 为纯 POD 结构，全零初始化合法。
    let mut data: WIN32_FIND_DATAW = unsafe { std::mem::zeroed() };
    // SAFETY: `wide` 以 NUL 结尾且在本调用内有效，`data` 为栈上可写缓冲；成功后立即 `FindClose`。
    let handle = unsafe { FindFirstFileW(wide.as_ptr(), &mut data) };
    if handle == INVALID_HANDLE_VALUE {
        return None;
    }
    // SAFETY: `handle` 为有效查找句柄且仅关闭一次。
    unsafe { FindClose(handle) };
    Some(data.dwReserved0)
}

/// 判断节点是否为禁止深入/禁止信任的重解析点（符号链接、NTFS 目录联接、挂载点或未知标签均返回 `true`）。
pub(crate) fn is_forbidden_reparse(path: &Path, meta: &fs::Metadata) -> bool {
    if meta.file_type().is_symlink() {
        return true;
    }
    if (meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) == 0 {
        return false;
    }
    !read_reparse_tag(path).is_some_and(is_cloud_reparse_tag)
}

/// 推导路径的默认系统祖先挂载信任锚点（首个受控业务根的父目录，或系统临时根目录）。
#[rustfmt::skip]
pub(crate) fn default_trust_anchor(target: &Path) -> Option<PathBuf> {
    let mut cur = PathBuf::new();
    for comp in target.components() {
        if let Component::Normal(seg) = comp
            && seg.to_str().is_some_and(|t| MANAGED_ROOT_NAMES.iter().any(|n| t.eq_ignore_ascii_case(n)))
        {
            return (!cur.as_os_str().is_empty()).then_some(cur);
        }
        cur.push(comp.as_os_str());
    }
    let temp = std::env::temp_dir();
    target.starts_with(&temp).then_some(temp)
}

/// 判断路径是否位于任一受控业务根目录边界（`MANAGED_ROOT_NAMES`）内。
#[rustfmt::skip]
fn has_managed_root_component(target: &Path) -> bool {
    target.components().any(|c| {
        matches!(c, Component::Normal(s) if s.to_str().is_some_and(|t| MANAGED_ROOT_NAMES.iter().any(|n| t.eq_ignore_ascii_case(n))))
    })
}

/// 在可选系统信任锚点之下逐级校验并创建纯实体目录（`allow_volume_mount` 为真时允许系统卷挂载点但仍阻断目录联接）。
#[rustfmt::skip]
fn ensure_plain_dir_under_ext(
    target: &Path, trusted_anchor: Option<&Path>, allow_volume_mount: bool,
) -> Result<(), PlainDirError> {
    let is_allowed_dir = |path: &Path, meta: &fs::Metadata| {
        (meta.is_dir() && !is_forbidden_reparse(path, meta))
            || (allow_volume_mount && is_volume_mount_point(path, meta))
    };
    let mut cur = PathBuf::new();
    for comp in target.components() {
        match comp {
            Component::Prefix(p) => cur.push(p.as_os_str()),
            Component::RootDir => cur.push(comp.as_os_str()),
            Component::CurDir => {}
            Component::ParentDir => return Err(PlainDirError::InvalidPath("包含非法父级跳转（..）")),
            Component::Normal(seg) => {
                cur.push(seg);
                let above_or_at_anchor = trusted_anchor.is_some_and(|a| a.starts_with(&cur));
                match fs::symlink_metadata(&cur) {
                    Ok(_) if above_or_at_anchor && cur.is_dir() => {}
                    Ok(meta) if is_allowed_dir(&cur, &meta) => {}
                    Ok(_) => return Err(PlainDirError::ForbiddenReparse),
                    Err(err) if err.kind() == ErrorKind::NotFound => {
                        match fs::create_dir(&cur) {
                            Ok(()) => {}
                            Err(e) if e.kind() == ErrorKind::AlreadyExists => {}
                            Err(e) => return Err(PlainDirError::Io(cur, e)),
                        }
                        let meta = fs::symlink_metadata(&cur).map_err(|e| PlainDirError::Io(cur.clone(), e))?;
                        if !(above_or_at_anchor && cur.is_dir()) && !is_allowed_dir(&cur, &meta) {
                            return Err(PlainDirError::ForbiddenReparse);
                        }
                    }
                    Err(err) => return Err(PlainDirError::Io(cur, err)),
                }
            }
        }
    }
    let meta = fs::symlink_metadata(target).map_err(|e| PlainDirError::Io(target.to_path_buf(), e))?;
    if !is_allowed_dir(target, &meta) { return Err(PlainDirError::ForbiddenReparse); }
    Ok(())
}

/// 在可选系统信任锚点之下逐级校验并创建纯实体目录（锚点自身及上方允许系统分区挂载，锚点下方严禁任何联接）。
pub(crate) fn ensure_plain_dir_under(
    target: &Path,
    anchor: Option<&Path>,
) -> Result<(), PlainDirError> {
    ensure_plain_dir_under_ext(target, anchor, false)
}

/// 按默认受控锚点校验并创建纯实体目录，保留详细错误分类供调用方生成准确业务提示。
pub(crate) fn ensure_plain_dir_all_detailed(target: &Path) -> Result<(), PlainDirError> {
    ensure_plain_dir_under(target, default_trust_anchor(target).as_deref())
}

/// 逐级校验并创建纯实体目录（兼容 OneDrive 云同步与系统级用户分区挂载，阻断受控树内一切联接）。
#[cfg(test)]
pub(crate) fn ensure_plain_dir_all(target: &Path) -> Result<(), String> {
    ensure_plain_dir_all_detailed(target).map_err(|err| err.format_labeled("目标目录"))
}

/// 从基目录开始逐段校验并创建子目录链（非受控根如游戏安装目录允许为系统卷挂载点，但阻断目录联接；各子目录段严禁任何重解析点）。
pub(crate) fn ensure_plain_subdir_chain(base: &Path, segments: &[&str]) -> Result<PathBuf, String> {
    let anchor = default_trust_anchor(base);
    let eff_anchor = anchor
        .as_deref()
        .filter(|anc| *anc != base)
        .or_else(|| base.parent());
    ensure_plain_dir_under_ext(base, eff_anchor, !has_managed_root_component(base))
        .map_err(|err| err.format_labeled("实例基目录"))?;
    let mut cur = base.to_path_buf();
    for &seg in segments {
        let mut comps = Path::new(seg).components();
        match (comps.next(), comps.next()) {
            (Some(Component::Normal(_)), None) if !seg.contains(':') => {}
            _ => return Err(format!("子目录段非法：{seg}")),
        }
        cur.push(seg);
        ensure_plain_dir_under_ext(&cur, Some(base), false)
            .map_err(|err| err.format_labeled("实例子目录"))?;
    }
    Ok(cur)
}

#[cfg(test)]
#[path = "reparse_guard_tests.rs"]
mod tests;
