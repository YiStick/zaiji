// 读取结果与进度目录校验：拒绝重解析点（含全祖先链）、UNC、盘符根及系统受保护目录，并钉死目录句柄防 TOCTOU。
use crate::pinned_dir::{
    final_path_by_handle, open_pinned_dir, random_u64, strip_extended_prefix,
    system_protected_prefixes, PinnedDir,
};
use std::{
    fs,
    io::Write,
    os::windows::{fs::MetadataExt, io::AsRawHandle},
    path::{Component, Path, PathBuf},
};
use windows_sys::Win32::Foundation::HANDLE;

/// Windows 重解析点属性位（`FILE_ATTRIBUTE_REPARSE_POINT`）。
const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;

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
    if parent_norm != dir.final_norm() {
        return Err("临时输出文件句柄路径偏离受保护目录，已中止写入".into());
    }
    Ok(())
}

/// 校验目录为已存在的绝对本地实体目录，全祖先链无重解析点且不在系统目录内，返回钉死句柄的 `PinnedDir`。
pub(crate) fn validate_and_pin_output_dir(dir: &Path) -> Result<PinnedDir, String> {
    let raw = dir.to_string_lossy();
    if raw.to_ascii_lowercase().starts_with(r"\\?\unc\") {
        return Err("读取结果目录不支持网络 UNC 路径".into());
    }
    let normalized_input = strip_extended_prefix(dir);
    let check_raw = normalized_input.to_string_lossy();
    if check_raw.starts_with(r"\\") || check_raw.starts_with("//") {
        return Err("读取结果目录不支持网络 UNC 路径".into());
    }
    let trimmed = check_raw.trim_end_matches(['\\', '/']);
    if !normalized_input.is_absolute() || trimmed.len() <= 3 {
        return Err("读取结果目录无效".into());
    }
    for ancestor in normalized_input.ancestors() {
        if ancestor
            .to_string_lossy()
            .trim_end_matches(['\\', '/'])
            .len()
            <= 3
        {
            break;
        }
        let meta = fs::symlink_metadata(ancestor).map_err(|_| "读取结果目录无效".to_string())?;
        if (meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
            return Err("读取结果目录及其祖先路径拒绝符号链接或重解析点".into());
        }
    }
    let meta =
        fs::symlink_metadata(&normalized_input).map_err(|_| "读取结果目录无效".to_string())?;
    if !meta.is_dir() || (meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
        return Err("读取结果目录必须是实体目录，拒绝符号链接或重解析点".into());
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
    if let Ok(meta) = fs::symlink_metadata(&target) {
        if meta.is_dir() || (meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
            return Err("拒绝覆盖符号链接或目录目标".into());
        }
    }
    let entropy = random_u64()?;
    let tmp_path = dir.path().join(format!(
        ".zaiji-tmp-{}-{entropy:016x}.part",
        std::process::id()
    ));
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
    if let Err(err) = write_res {
        let _ = fs::remove_file(&tmp_path);
        return Err(err);
    }
    if let Err(e) = fs::rename(&tmp_path, &target) {
        let _ = fs::remove_file(&tmp_path);
        return Err(format!("原子提交输出文件失败：{e}"));
    }
    Ok(())
}

/// 按位置无关方式提取必选 `--data-dir <目录>`（禁止缺省回退 `current_dir`），校验并钉死目录句柄。
pub(crate) fn parse(args: &mut Vec<String>) -> Result<PinnedDir, String> {
    let Some(index) = args.iter().position(|arg| arg == "--data-dir") else {
        return Err("缺少必选参数 --data-dir <结果目录>".into());
    };
    if index + 1 >= args.len() {
        return Err("--data-dir 缺少目录参数".into());
    }
    let directory = PathBuf::from(args.remove(index + 1));
    args.remove(index);
    validate_and_pin_output_dir(&directory)
}

#[cfg(test)]
#[path = "data_directory_tests.rs"]
mod tests;
