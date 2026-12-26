//! NTFS 重解析标签鉴别（放行 OneDrive 按需云同步标签、阻断联接与符号链接）及逐层防穿透建目录辅助。

use std::{
    ffi::OsStr,
    fs,
    io::ErrorKind,
    os::windows::{ffi::OsStrExt, fs::MetadataExt},
    path::{Component, Path, PathBuf},
};
use windows_sys::Win32::{
    Foundation::INVALID_HANDLE_VALUE,
    Storage::FileSystem::{FindClose, FindFirstFileW, WIN32_FIND_DATAW},
};

/// Windows 重解析点文件属性位（`FILE_ATTRIBUTE_REPARSE_POINT`）。
pub(crate) const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;

/// 判断 NTFS 重解析标签是否属于 Windows Cloud Files / OneDrive 按需同步节点。
pub(crate) fn is_cloud_reparse_tag(tag: u32) -> bool {
    // Microsoft 公开标签：IO_REPARSE_TAG_CLOUD_ROOT (0x8000001A)、IO_REPARSE_TAG_ONEDRIVE (0x80000021)、
    // IO_REPARSE_TAG_CLOUD / CLOUD_1..F (0x9000001A..0x9000F01A)。
    tag == 0x8000_001A || tag == 0x8000_0021 || (tag & 0xFFFF_0FFF) == 0x9000_001A
}

/// 通过 Win32 `FindFirstFileW` 读取重解析点的 `dwReserved0` 标签；读取失败返回 `None`（按拒绝处理）。
pub(crate) fn read_reparse_tag(path: &Path) -> Option<u32> {
    let raw = path.to_string_lossy();
    let trimmed = raw.trim_end_matches(['\\', '/']);
    if trimmed.len() <= 3 {
        return None;
    }
    let wide: Vec<u16> = OsStr::new(trimmed).encode_wide().chain(Some(0)).collect();
    // SAFETY: `WIN32_FIND_DATAW` 为纯 POD 结构，全零初始化合法。
    let mut data: WIN32_FIND_DATAW = unsafe { std::mem::zeroed() };
    // SAFETY: `wide` 以 NUL 结尾且在本调用内有效，`data` 为栈上可写缓冲；成功后立即 `FindClose`。
    let handle = unsafe { FindFirstFileW(wide.as_ptr(), &mut data) };
    if handle == INVALID_HANDLE_VALUE {
        return None;
    }
    // SAFETY: `handle` 为有效查找句柄且仅关闭一次。
    unsafe {
        FindClose(handle);
    }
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

/// 逐级校验并创建纯实体目录（兼容 OneDrive 云同步祖先目录，严禁穿过任何 NTFS 联接或符号链接）。
pub(crate) fn ensure_plain_dir_all(target: &Path) -> Result<(), String> {
    let mut cur = PathBuf::new();
    for comp in target.components() {
        match comp {
            Component::Prefix(p) => cur.push(p.as_os_str()),
            Component::RootDir => cur.push(comp.as_os_str()),
            Component::CurDir => {}
            Component::ParentDir => {
                return Err("目录路径包含非法父级跳转（..），已拒绝创建。".into());
            }
            Component::Normal(seg) => {
                cur.push(seg);
                match fs::symlink_metadata(&cur) {
                    Ok(meta) => {
                        if !meta.is_dir() || is_forbidden_reparse(&cur, &meta) {
                            return Err("目录路径包含非独立实体目录或联接，已停止操作。".into());
                        }
                    }
                    Err(err) if err.kind() == ErrorKind::NotFound => {
                        match fs::create_dir(&cur) {
                            Ok(()) => {}
                            Err(e) if e.kind() == ErrorKind::AlreadyExists => {}
                            Err(e) => return Err(format!("无法创建目录 {}：{e}", cur.display())),
                        }
                        let meta = fs::symlink_metadata(&cur)
                            .map_err(|e| format!("无法核验目录 {}：{e}", cur.display()))?;
                        if !meta.is_dir() || is_forbidden_reparse(&cur, &meta) {
                            return Err("新建目录校验未通过（疑似并发联接抢占）。".into());
                        }
                    }
                    Err(err) => return Err(format!("无法检查目录 {}：{err}", cur.display())),
                }
            }
        }
    }
    let meta = fs::symlink_metadata(target).map_err(|e| format!("无法核验目标目录：{e}"))?;
    if !meta.is_dir() || is_forbidden_reparse(target, &meta) {
        return Err("目标目录不是独立实体目录，已停止操作。".into());
    }
    Ok(())
}

/// 从已存在的根开始逐段校验并创建子目录链（每段禁止分隔符、`.`、`..` 与任何联接/符号链接）。
pub(crate) fn ensure_plain_subdir_chain(base: &Path, segments: &[&str]) -> Result<PathBuf, String> {
    ensure_plain_dir_all(base)?;
    let mut cur = base.to_path_buf();
    for &seg in segments {
        let mut comps = Path::new(seg).components();
        match (comps.next(), comps.next()) {
            (Some(Component::Normal(_)), None) if !seg.contains(':') => {}
            _ => return Err(format!("子目录段非法：{seg}")),
        }
        cur.push(seg);
        ensure_plain_dir_all(&cur)?;
    }
    Ok(cur)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage::safe_remove::safe_remove_tree;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn recognizes_cloud_reparse_tags_and_blocks_intermediate_junction_traversal() {
        assert!(is_cloud_reparse_tag(0x8000_001A));
        assert!(is_cloud_reparse_tag(0x8000_0021));
        assert!(is_cloud_reparse_tag(0x9000_001A));
        assert!(is_cloud_reparse_tag(0x9000_301A));
        assert!(!is_cloud_reparse_tag(0xA000_0003));
        assert!(!is_cloud_reparse_tag(0xA000_000C));
        assert!(!is_cloud_reparse_tag(0));

        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root =
            std::env::temp_dir().join(format!("zaiji-repguard-{}-{stamp}", std::process::id()));
        let base = root.join("base");
        let outside = root.join("outside");
        fs::create_dir_all(&base).unwrap();
        fs::create_dir_all(&outside).unwrap();
        junction::create(&outside, base.join("mid")).unwrap();

        assert!(ensure_plain_subdir_chain(&base, &["mid", "leaf"]).is_err());
        assert!(!outside.join("leaf").exists());
        assert!(ensure_plain_subdir_chain(&base, &[".."]).is_err());

        let ok_path = ensure_plain_subdir_chain(&base, &["plain", "leaf"]).unwrap();
        assert!(ok_path.is_dir());
        let _ = safe_remove_tree(&root, &std::env::temp_dir());
    }
}
