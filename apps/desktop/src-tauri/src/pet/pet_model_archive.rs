// 安全解包桌崽 ZIP 模型包与流式 SHA-256 校验，防御 Zip Slip、符号链接与解压炸弹。
use crate::{
    pet_model_protocol::ALLOWED_EXTENSIONS, protocol_utils::is_forbidden_ancestor_reparse,
};
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File},
    io::{self, Read, Write},
    path::{Component, Path, PathBuf},
};

// 单包最大允许解压文件数、默认解压上限及硬上限（防压缩炸弹）。
const MAX_ARCHIVE_FILES: usize = 256;
const DEFAULT_MAX_EXTRACT_BYTES: u64 = 256 * 1024 * 1024;
const HARD_MAX_EXTRACT_BYTES: u64 = 512 * 1024 * 1024;

/// 计算单个文件的流式 SHA-256 小写十六进制哈希，避免将数十 MB 压缩包一次读入内存。
pub(crate) fn sha256_file(path: &Path) -> Result<String, String> {
    let mut file = File::open(path).map_err(|error| format!("无法打开待校验文件：{error}"))?;
    let mut hasher = Sha256::new();
    let mut buffer = [0_u8; 64 * 1024];
    loop {
        let count = file
            .read(&mut buffer)
            .map_err(|error| format!("读取校验文件失败：{error}"))?;
        if count == 0 {
            break;
        }
        hasher.update(&buffer[..count]);
    }
    Ok(hex_lower(&hasher.finalize()))
}

/// 将任意字节摘要转为小写十六进制字符串。
pub(crate) fn hex_lower(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        use std::fmt::Write as _;
        let _ = write!(&mut out, "{byte:02x}");
    }
    out
}

/// 校验预期 64 位十六进制 SHA-256，返回规范化小写值。
pub(crate) fn normalize_sha256(value: &str) -> Result<String, String> {
    let trimmed = value.trim();
    if trimmed.len() != 64 || !trimmed.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("模型校验哈希（SHA-256）格式无效。".into());
    }
    Ok(trimmed.to_ascii_lowercase())
}

/// 校验归档内条目相对路径：拒绝绝对路径、`..`、反斜杠盘符、控制字符及白名单外扩展名。
pub(crate) fn validate_entry_path(raw: &str, is_dir: bool) -> Result<PathBuf, String> {
    if raw.is_empty() || raw.contains('\0') || raw.contains('\\') || raw.contains(':') {
        return Err(format!("压缩包包含非法路径：{raw}"));
    }
    let normalized = raw.trim_end_matches('/');
    if normalized.is_empty() {
        return Err("压缩包包含空路径条目。".into());
    }
    let mut rel = PathBuf::new();
    const RESERVED: [&str; 22] = [
        "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
        "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
    ];
    for segment in normalized.split('/') {
        let base_upper = segment.split('.').next().unwrap_or("").to_ascii_uppercase();
        if segment.is_empty()
            || segment == "."
            || segment == ".."
            || RESERVED.contains(&base_upper.as_str())
            || segment.chars().any(char::is_control)
        {
            return Err(format!("压缩包路径存在越界或保留名风险：{raw}"));
        }
        rel.push(segment);
    }
    if !rel
        .components()
        .all(|part| matches!(part, Component::Normal(_)))
    {
        return Err(format!("压缩包路径不安全：{raw}"));
    }
    if !is_dir {
        let ext = rel
            .extension()
            .and_then(|e| e.to_str())
            .map(str::to_ascii_lowercase)
            .unwrap_or_default();
        if !ALLOWED_EXTENSIONS.contains(&ext.as_str()) {
            return Err(format!("压缩包包含不允许的文件类型：{raw}"));
        }
    }
    Ok(rel)
}

/// 将已校验哈希的 ZIP 包安全解压到空白目标目录，返回解压后所有文件的总字节数。
pub(crate) fn extract_zip_safe(
    zip_path: &Path,
    dest_dir: &Path,
    max_extract_bytes: Option<u64>,
) -> Result<u64, String> {
    let limit = max_extract_bytes
        .unwrap_or(DEFAULT_MAX_EXTRACT_BYTES)
        .min(HARD_MAX_EXTRACT_BYTES);
    let file = File::open(zip_path).map_err(|error| format!("无法打开模型压缩包：{error}"))?;
    let mut archive =
        zip::ZipArchive::new(file).map_err(|error| format!("模型压缩包损坏：{error}"))?;
    if archive.is_empty() || archive.len() > MAX_ARCHIVE_FILES {
        return Err("模型压缩包文件数量超出安全限制。".into());
    }
    fs::create_dir_all(dest_dir).map_err(|error| format!("无法创建解压目录：{error}"))?;
    let mut total_written = 0_u64;
    let mut file_count = 0_usize;
    for index in 0..archive.len() {
        let mut entry = archive
            .by_index(index)
            .map_err(|error| format!("读取压缩包条目失败：{error}"))?;
        // 拒绝符号链接条目（含 Unix S_IFLNK = 0o120000），防止解压出指向外部的链接。
        if entry.is_symlink()
            || entry
                .unix_mode()
                .is_some_and(|mode| (mode & 0o170000) == 0o120000)
        {
            return Err("压缩包包含不允许的符号链接。".into());
        }
        let raw_name = entry
            .name()
            .map_err(|error| format!("压缩包包含非法文件名编码：{error}"))?
            .into_owned();
        let is_dir = entry.is_dir();
        let rel = validate_entry_path(&raw_name, is_dir)?;
        let out_path = dest_dir.join(&rel);
        if is_dir {
            fs::create_dir_all(&out_path)
                .map_err(|error| format!("创建模型子目录失败：{error}"))?;
            continue;
        }
        if let Some(parent) = out_path.parent() {
            fs::create_dir_all(parent).map_err(|error| format!("创建模型子目录失败：{error}"))?;
        }
        let mut out_file =
            File::create(&out_path).map_err(|error| format!("写入模型文件失败：{error}"))?;
        let mut buffer = [0_u8; 64 * 1024];
        loop {
            let n = entry
                .read(&mut buffer)
                .map_err(|error| format!("解压模型文件失败：{error}"))?;
            if n == 0 {
                break;
            }
            total_written = total_written
                .checked_add(n as u64)
                .ok_or("解压文件体积溢出。")?;
            if total_written > limit {
                return Err("模型包解压后体积超出安全上限。".into());
            }
            out_file
                .write_all(&buffer[..n])
                .map_err(|error| format!("写入模型文件失败：{error}"))?;
        }
        out_file
            .flush()
            .map_err(|error| format!("刷新模型文件失败：{error}"))?;
        file_count += 1;
    }
    if file_count == 0 {
        return Err("模型压缩包中不包含有效模型文件。".into());
    }
    Ok(total_written)
}

/// 递归统计目录内所有普通文件的总字节数。
pub(crate) fn directory_size_bytes(path: &Path) -> io::Result<u64> {
    let mut total = 0_u64;
    if !path.exists() {
        return Ok(0);
    }
    for entry in fs::read_dir(path)? {
        let entry = entry?;
        let entry_path = entry.path();
        let meta = fs::symlink_metadata(&entry_path)?;
        if is_forbidden_ancestor_reparse(&entry_path, &meta) {
            continue;
        }
        if meta.is_dir() {
            total = total.saturating_add(directory_size_bytes(&entry_path)?);
        } else if meta.is_file() {
            total = total.saturating_add(meta.len());
        }
    }
    Ok(total)
}

#[cfg(test)]
#[path = "pet_model_archive_tests.rs"]
mod tests;
