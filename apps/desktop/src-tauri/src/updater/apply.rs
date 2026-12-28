//! 增量补丁 ZIP 安全解压与多文件差分/替换产出准备（严格前置校验基准与目标 SHA-256）。

#[rustfmt::skip]
use super::{
    delta::apply_zaiji_delta, manifest::{DeltaOpKind, DeltaPackage}, manifest_validate::validate_install_rel_path,
};
#[rustfmt::skip]
use crate::{
    diagnostics::dest_guard::{ensure_existing_ancestors_safe, is_reserved_dos_segment},
    pet_model_archive::sha256_file, protocol_utils::is_symlink_or_reparse,
    win_security::ensure_safe_local_dir,
};
#[rustfmt::skip]
use std::{
    fs::{self, File, OpenOptions}, io::{Read, Write}, os::windows::fs::OpenOptionsExt,
    path::{Component, Path, PathBuf},
};
use windows_sys::Win32::Storage::FileSystem::FILE_FLAG_OPEN_REPARSE_POINT;

const MAX_DELTA_ZIP_ENTRIES: usize = 256;
const MAX_DELTA_EXTRACT_BYTES: u64 = 350 * 1024 * 1024;
#[rustfmt::skip]
const ALLOWED_DELTA_EXTENSIONS: [&str; 10] = ["zjp", "exe", "dll", "glb", "gltf", "png", "webp", "json", "bin", "tsv"];

/// 自顶向下校验安装目录全祖先链、中间子目录与基准叶文件均无任何重解析点/SUBST 且目标为普通实体文件。
#[rustfmt::skip]
fn is_plain_base_file_in_install(install_dir: &Path, target: &Path) -> bool {
    if ensure_existing_ancestors_safe(install_dir, "安装目录").is_err()
        || !fs::symlink_metadata(install_dir).is_ok_and(|m| m.is_dir() && !is_symlink_or_reparse(&m))
    {
        return false;
    }
    let Ok(rel) = target.strip_prefix(install_dir) else { return false; };
    let parts: Vec<_> = rel.components().collect();
    if parts.is_empty() { return false; }
    let mut cur = install_dir.to_path_buf();
    for (idx, part) in parts.iter().enumerate() {
        cur.push(part.as_os_str());
        let ok = fs::symlink_metadata(&cur).is_ok_and(|m| {
            !is_symlink_or_reparse(&m) && if idx + 1 == parts.len() { m.is_file() } else { m.is_dir() }
        });
        if !ok { return false; }
    }
    true
}

/// 校验增量 ZIP 内部条目相对路径（阻断 Zip Slip、符号链接、保留设备名、段尾空格句点与白名单外后缀）。
#[rustfmt::skip]
fn validate_delta_entry_path(raw: &str, is_dir: bool) -> Result<PathBuf, String> {
    if raw.is_empty() || raw.contains('\0') || raw.contains('\\') || raw.contains(':') {
        return Err(format!("增量包包含非法条目路径：{raw}"));
    }
    let trimmed = raw.trim_end_matches('/');
    if trimmed.is_empty() { return Err("增量包包含空路径条目。".into()); }
    let mut rel = PathBuf::new();
    for segment in trimmed.split('/') {
        if segment.is_empty() || segment == "." || segment == ".." || segment.ends_with(['.', ' '])
            || is_reserved_dos_segment(segment) || segment.chars().any(char::is_control)
        {
            return Err(format!("增量包条目路径越界或含保留名：{raw}"));
        }
        rel.push(segment);
    }
    if !rel.components().all(|c| matches!(c, Component::Normal(_))) {
        return Err(format!("增量包条目路径不安全：{raw}"));
    }
    if !is_dir {
        let ext = rel.extension().and_then(|e| e.to_str()).map(str::to_ascii_lowercase).unwrap_or_default();
        if !ALLOWED_DELTA_EXTENSIONS.contains(&ext.as_str()) {
            return Err(format!("增量包包含不允许的扩展名：{raw}"));
        }
    }
    Ok(rel)
}

/// 将已校验 SHA-256 的增量补丁 ZIP 安全解压到独占临时目录。
pub(crate) fn extract_delta_zip_safe(zip_path: &Path, dest_dir: &Path) -> Result<u64, String> {
    let file = File::open(zip_path).map_err(|e| format!("无法打开增量更新包：{e}"))?;
    let mut archive = zip::ZipArchive::new(file).map_err(|e| format!("增量更新包格式损坏：{e}"))?;
    if archive.is_empty() || archive.len() > MAX_DELTA_ZIP_ENTRIES {
        return Err("增量更新包条目数超出安全限制。".into());
    }
    ensure_safe_local_dir(dest_dir)?;
    let mut total_written = 0_u64;
    for idx in 0..archive.len() {
        let mut entry = archive
            .by_index(idx)
            .map_err(|e| format!("读取增量包条目失败：{e}"))?;
        if entry.is_symlink()
            || entry
                .unix_mode()
                .is_some_and(|m| (m & 0o170000) == 0o120000)
        {
            return Err("增量更新包包含受禁符号链接。".into());
        }
        let raw_name = entry
            .name()
            .map_err(|e| format!("增量包包含非法文件名编码：{e}"))?
            .into_owned();
        let is_dir = entry.is_dir();
        let rel = validate_delta_entry_path(&raw_name, is_dir)?;
        let out_path = dest_dir.join(&rel);
        if is_dir {
            ensure_safe_local_dir(&out_path)?;
            continue;
        }
        if let Some(parent) = out_path.parent() {
            ensure_safe_local_dir(parent)?;
        }
        #[rustfmt::skip]
        let mut out_file = OpenOptions::new().write(true).create_new(true).custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
            .open(&out_path).map_err(|e| format!("写入增量解压文件失败：{e}"))?;
        let mut buffer = [0_u8; 64 * 1024];
        loop {
            let n = entry
                .read(&mut buffer)
                .map_err(|e| format!("读取增量解压流失败：{e}"))?;
            if n == 0 {
                break;
            }
            total_written = total_written
                .checked_add(n as u64)
                .ok_or("增量解压总字节数溢出。")?;
            if total_written > MAX_DELTA_EXTRACT_BYTES {
                return Err("增量更新包解压体积超出安全上限。".into());
            }
            out_file
                .write_all(&buffer[..n])
                .map_err(|e| format!("写入增量解压文件失败：{e}"))?;
        }
        out_file
            .flush()
            .map_err(|e| format!("刷新增量解压文件失败：{e}"))?;
    }
    Ok(total_written)
}

/// 核验本机安装目录是否完全满足指定增量包的全部基准文件哈希要求。
#[rustfmt::skip]
pub(crate) fn verify_local_delta_bases(install_dir: &Path, delta: &DeltaPackage, current_exe_sha256: &str) -> Result<bool, String> {
    if delta.base_exe_sha256 != current_exe_sha256 { return Ok(false); }
    for op in &delta.files {
        if op.op != DeltaOpKind::Patch { continue; }
        let local_path = install_dir.join(validate_install_rel_path(&op.path)?);
        if !is_plain_base_file_in_install(install_dir, &local_path) { return Ok(false); }
        let expected = op.base_sha256.as_deref().ok_or("增量补丁缺少基准哈希。")?;
        if sha256_file(&local_path)? != expected { return Ok(false); }
    }
    Ok(true)
}

/// 在独立产出目录内还原并核验所有目标文件 SHA-256，全程不触碰任何线上安装文件。
#[rustfmt::skip]
pub(crate) fn prepare_delta_outputs(install_dir: &Path, delta: &DeltaPackage, extracted_dir: &Path, output_dir: &Path) -> Result<(), String> {
    ensure_safe_local_dir(output_dir)?;
    for op in &delta.files {
        let rel = validate_install_rel_path(&op.path)?;
        if op.op == DeltaOpKind::Delete { continue; }
        let entry_name = op.patch_entry.as_deref().ok_or_else(|| format!("增量操作缺少包内条目：{}", op.path))?;
        let staged_input = extracted_dir.join(validate_delta_entry_path(entry_name, false)?);
        if !staged_input.is_file() { return Err(format!("增量包缺少声明条目：{entry_name}")); }
        let out_file = output_dir.join(&rel);
        if let Some(parent) = out_file.parent() { ensure_safe_local_dir(parent)?; }
        match op.op {
            DeltaOpKind::Patch => {
                let base_path = install_dir.join(&rel);
                if !is_plain_base_file_in_install(install_dir, &base_path) {
                    return Err(format!("本地基准文件不存在或形态异常：{}", op.path));
                }
                let expected_base = op.base_sha256.as_deref().ok_or("补丁缺少基准哈希。")?;
                if sha256_file(&base_path)? != expected_base {
                    return Err(format!("本地基准文件哈希不匹配，无法应用增量补丁：{}", op.path));
                }
                apply_zaiji_delta(&base_path, &staged_input, &out_file)?;
            }
            DeltaOpKind::Replace => {
                fs::copy(&staged_input, &out_file).map_err(|e| format!("复制替换文件失败（{}）：{e}", op.path))?;
            }
            DeltaOpKind::Delete => {}
        }
        let expected_target = op.target_sha256.as_deref().ok_or("增量项缺少目标哈希。")?;
        if sha256_file(&out_file)? != expected_target {
            return Err(format!("还原文件 SHA-256 校验失败：{}", op.path));
        }
    }
    Ok(())
}
