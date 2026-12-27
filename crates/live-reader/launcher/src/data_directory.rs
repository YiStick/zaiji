// 读取结果与进度目录校验：祖先链放行 OneDrive/Cloud Files 标签并拦截联接/符号链接，叶目录严禁任何重解析点并钉死句柄。
use crate::pinned_dir::{
    final_path_by_handle, open_pinned_dir, random_u64, strip_extended_prefix,
    system_protected_prefixes, PinnedDir,
};
use std::{
    fs,
    io::Write,
    os::windows::{ffi::OsStrExt, fs::MetadataExt, io::AsRawHandle},
    path::{Component, Path, PathBuf},
};
use windows_sys::Win32::{
    Foundation::{HANDLE, INVALID_HANDLE_VALUE},
    Storage::FileSystem::{FindClose, FindFirstFileW, WIN32_FIND_DATAW},
};

/// Windows 重解析点属性位（`FILE_ATTRIBUTE_REPARSE_POINT`）。
const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;

/// 判断 NTFS 重解析点标签是否属于 Windows Cloud Files / OneDrive 按需同步节点（与桌面主进程一致）。
pub(crate) fn is_cloud_reparse_tag(tag: u32) -> bool {
    tag == 0x8000_001A || tag == 0x8000_0021 || (tag & 0xFFFF_0FFF) == 0x9000_001A
}

/// 通过 `FindFirstFileW` 读取目录或文件的 `dwReserved0` 重解析标签。
fn read_reparse_tag(path: &Path) -> Option<u32> {
    let mut wide: Vec<u16> = path.as_os_str().encode_wide().collect();
    while wide.len() > 3 && matches!(wide.last(), Some(0x5C | 0x2F)) {
        wide.pop();
    }
    wide.push(0);
    // SAFETY: WIN32_FIND_DATAW 为纯 POD 结构；wide 以 NUL 结尾，成功句柄立即由 FindClose 关闭一次。
    unsafe {
        let mut data: WIN32_FIND_DATAW = std::mem::zeroed();
        let handle = FindFirstFileW(wide.as_ptr(), &mut data);
        if handle == INVALID_HANDLE_VALUE {
            return None;
        }
        FindClose(handle);
        Some(data.dwReserved0)
    }
}

/// 目录节点的重解析点探测快照：`is_dir`、`is_symlink` 与 `file_attributes` 三元组。
pub(crate) type DirNodeAttrs = (bool, bool, u32);

fn read_dir_node_attrs(path: &Path) -> Result<DirNodeAttrs, String> {
    let m = fs::symlink_metadata(path).map_err(|_| "读取结果目录无效".to_string())?;
    Ok((m.is_dir(), m.file_type().is_symlink(), m.file_attributes()))
}

/// 判定祖先目录是否携带受禁符号链接或非云盘重解析标签（放行 OneDrive 云盘祖先，阻断目录联接）。
pub(crate) fn is_forbidden_ancestor_reparse_with(
    path: &Path,
    (is_dir, is_symlink, attrs): DirNodeAttrs,
    tag_reader: impl FnOnce(&Path) -> Option<u32>,
) -> bool {
    is_symlink
        || !is_dir
        || ((attrs & FILE_ATTRIBUTE_REPARSE_POINT) != 0
            && !tag_reader(path).is_some_and(is_cloud_reparse_tag))
}

/// 校验单段安全文件名，拒绝分隔符、父目录引用或盘符前缀。
fn verify_plain_file_name(file_name: &str) -> Result<(), String> {
    let mut comps = Path::new(file_name).components();
    match (comps.next(), comps.next()) {
        (Some(Component::Normal(_)), None) if !file_name.contains(':') => Ok(()),
        _ => Err(format!("非法输出文件名：{file_name}")),
    }
}

/// 校验已打开临时文件的真实父目录仍严格等于已钉死的实体目录。
fn verify_file_in_pinned_dir(file: &fs::File, dir: &PinnedDir) -> Result<(), String> {
    let actual = final_path_by_handle(file.as_raw_handle() as HANDLE)?;
    let parent_norm = Path::new(&actual)
        .parent()
        .map(|p| {
            p.to_string_lossy()
                .trim_end_matches(['\\', '/'])
                .to_ascii_lowercase()
        })
        .unwrap_or_default();
    (parent_norm == dir.final_norm())
        .then_some(())
        .ok_or_else(|| "临时输出文件句柄路径偏离受保护目录，已中止写入".into())
}

/// 校验叶目录为纯实体目录（零重解析点）、祖先链仅允许 OneDrive 云标签且不在系统目录内，返回 `PinnedDir`。
pub(crate) fn validate_and_pin_output_dir(dir: &Path) -> Result<PinnedDir, String> {
    validate_and_pin_output_dir_with(dir, read_dir_node_attrs, read_reparse_tag)
}

pub(crate) fn validate_and_pin_output_dir_with(
    dir: &Path,
    mut attr_reader: impl FnMut(&Path) -> Result<DirNodeAttrs, String>,
    mut tag_reader: impl FnMut(&Path) -> Option<u32>,
) -> Result<PinnedDir, String> {
    let raw = dir.to_string_lossy();
    let normalized_input = strip_extended_prefix(dir);
    let check_raw = normalized_input.to_string_lossy();
    if raw.to_ascii_lowercase().starts_with(r"\\?\unc\")
        || check_raw.starts_with(r"\\")
        || check_raw.starts_with("//")
    {
        return Err("读取结果目录不支持网络 UNC 路径".into());
    }
    if !normalized_input.is_absolute() || check_raw.trim_end_matches(['\\', '/']).len() <= 3 {
        return Err("读取结果目录无效".into());
    }
    let (leaf_dir, leaf_sym, leaf_attrs) = attr_reader(&normalized_input)?;
    if !leaf_dir || leaf_sym || (leaf_attrs & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
        return Err("读取结果目录必须是实体目录，拒绝符号链接或重解析点".into());
    }
    for ancestor in normalized_input.ancestors().skip(1) {
        if ancestor
            .to_string_lossy()
            .trim_end_matches(['\\', '/'])
            .len()
            <= 3
        {
            break;
        }
        let node = attr_reader(ancestor)?;
        if is_forbidden_ancestor_reparse_with(ancestor, node, &mut tag_reader) {
            return Err("读取结果目录及其祖先路径拒绝符号链接或重解析点".into());
        }
    }
    let canonical =
        fs::canonicalize(&normalized_input).map_err(|_| "读取结果目录无效".to_string())?;
    if canonical.to_string_lossy().starts_with(r"\\?\UNC\") {
        return Err("读取结果目录不支持网络 UNC 路径".into());
    }
    let pinned = open_pinned_dir(&canonical)?;
    for sys_norm in system_protected_prefixes() {
        if pinned.final_norm() == sys_norm
            || pinned.final_norm().starts_with(&format!("{sys_norm}\\"))
        {
            return Err("读取结果目录不能指向系统受保护目录".into());
        }
    }
    Ok(pinned)
}

/// 在已钉死句柄的目录内使用随机临时文件 + 句柄路径复核原子写入文件。
pub(crate) fn safe_write_in_pinned(
    dir: &PinnedDir,
    file_name: &str,
    bytes: &[u8],
) -> Result<(), String> {
    verify_plain_file_name(file_name)?;
    let target = dir.path().join(file_name);
    if fs::symlink_metadata(&target)
        .is_ok_and(|m| m.is_dir() || (m.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0)
    {
        return Err("拒绝覆盖符号链接或目录目标".into());
    }
    let tmp_name = format!(
        ".zaiji-tmp-{}-{:016x}.part",
        std::process::id(),
        random_u64()?
    );
    let tmp_path = dir.path().join(tmp_name);
    let mut file = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&tmp_path)
        .map_err(|e| format!("创建临时输出文件失败：{e}"))?;
    let write_res = (|| -> Result<(), String> {
        verify_file_in_pinned_dir(&file, dir)?;
        file.write_all(bytes)
            .and_then(|()| file.flush())
            .map_err(|e| format!("写入临时输出文件失败：{e}"))?;
        verify_file_in_pinned_dir(&file, dir)
    })();
    drop(file);
    write_res
        .and_then(|()| {
            fs::rename(&tmp_path, &target).map_err(|e| format!("原子提交输出文件失败：{e}"))
        })
        .inspect_err(|_| {
            let _ = fs::remove_file(&tmp_path);
        })
}

/// 按位置无关方式提取必选 `--data-dir <目录>`（禁止缺省回退 `current_dir`），校验并钉死目录句柄。
pub(crate) fn parse(args: &mut Vec<String>) -> Result<PinnedDir, String> {
    let idx = args
        .iter()
        .position(|arg| arg == "--data-dir")
        .ok_or("缺少必选参数 --data-dir <结果目录>")?;
    if idx + 1 >= args.len() {
        return Err("--data-dir 缺少目录参数".into());
    }
    let dir = PathBuf::from(args.remove(idx + 1));
    args.remove(idx);
    validate_and_pin_output_dir(&dir)
}

#[cfg(test)]
#[path = "data_directory_tests.rs"]
mod tests;
