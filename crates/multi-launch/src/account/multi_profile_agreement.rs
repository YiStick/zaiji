// 为新建账号隔离目录预置宿主本机已同意的 UniCompactView 协议缓存（纯普通文件副本、零联接、零凭据）。
use crate::multi_account_environment::private_directory;
use std::{
    env, fs,
    io::ErrorKind,
    os::windows::fs::MetadataExt,
    path::{Path, PathBuf},
};

/// 经多账号哈希核对确认的本机级协议缓存白名单，不含任何账号 ID 或登录凭据。
/// 刻意排除按账号变化的 C1A6EEFB36E82C960A236C3C9B216F80 及全部 Mpay 目录，杜绝串号风险。
const HOST_AGREEMENT_FILES: &[&str] = &[
    "1591DCF8FC361C6C434A3B2652DF08C5",
    "B71B634E28A0491A0E5F89053E519CDC",
    "C54F0D22BCEBC5B5F04D00DDA322FDA6",
];

/// 单份协议缓存文件体积上限（实际文件约 48 B ~ 2 KiB），防止异常大文件被误复制。
const MAX_AGREEMENT_FILE_BYTES: u64 = 64 * 1024;

/// Windows 重解析点属性位（FILE_ATTRIBUTE_REPARSE_POINT），源与目标均禁止联接或符号链接。
const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;

/// 解析宿主进程当前的 UniCompactView 目录路径，不读取隔离环境变量。
fn host_compact_view_dir() -> Option<PathBuf> {
    let local_app_data = env::var_os("LOCALAPPDATA")?;
    if local_app_data.is_empty() {
        return None;
    }
    Some(PathBuf::from(local_app_data).join("UniCompactView"))
}

/// 校验路径是否为非重解析点的实体目录。
fn is_plain_directory(path: &Path) -> bool {
    matches!(
        fs::symlink_metadata(path),
        Ok(metadata)
            if metadata.is_dir() && (metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) == 0
    )
}

/// 校验路径是否为非重解析点且体积在安全上限内的普通文件。
fn is_safe_regular_file(path: &Path) -> bool {
    matches!(
        fs::symlink_metadata(path),
        Ok(metadata)
            if metadata.is_file()
                && (metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) == 0
                && metadata.len() <= MAX_AGREEMENT_FILE_BYTES
    )
}

/// 从指定源目录向隔离档案预置缺失的白名单协议缓存文件，已有文件绝不覆盖；返回实际复制文件数。
pub(crate) fn seed_from_dir(profile: &Path, source_dir: &Path) -> Result<usize, String> {
    if !is_plain_directory(source_dir) {
        return Ok(0);
    }
    let destination_dir = profile.join("AppData/Local/UniCompactView");
    private_directory(profile)?;
    private_directory(&profile.join("AppData"))?;
    private_directory(&profile.join("AppData/Local"))?;
    private_directory(&destination_dir)?;

    let canonical_source = fs::canonicalize(source_dir).map_err(|error| error.to_string())?;
    let canonical_dest = fs::canonicalize(&destination_dir).map_err(|error| error.to_string())?;
    if canonical_source == canonical_dest || canonical_source.starts_with(&canonical_dest) {
        return Ok(0);
    }

    let mut copied = 0;
    for name in HOST_AGREEMENT_FILES {
        let target = destination_dir.join(name);
        match fs::symlink_metadata(&target) {
            Ok(_) => continue,
            Err(error) if error.kind() == ErrorKind::NotFound => {}
            Err(error) => return Err(format!("无法检查账号协议缓存 {name}：{error}")),
        }
        let source = source_dir.join(name);
        if !is_safe_regular_file(&source) {
            continue;
        }
        fs::copy(&source, &target)
            .map_err(|error| format!("无法预置账号协议缓存 {name}：{error}"))?;
        copied += 1;
    }
    Ok(copied)
}

/// 在初始化隔离账号环境时尽力继承宿主本机已同意的协议缓存；宿主尚未同意或复制失败时静默跳过，不阻断启动。
pub(crate) fn seed_from_host(profile: &Path) {
    let Some(source_dir) = host_compact_view_dir() else {
        return;
    };
    if let Err(error) = seed_from_dir(profile, &source_dir) {
        crate::logging::warn(
            "multi",
            &format!("账号协议缓存预置未完成，将由游戏正常弹出协议确认：{error}"),
        );
    }
}

#[cfg(test)]
#[path = "multi_profile_agreement_tests.rs"]
mod tests;
