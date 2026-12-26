// 以 DLL 内容哈希准备受管理员独占写 DACL 保护的独立运行副本，并安全淘汰未被运行中游戏占用的历史旧副本。
use sha2::{Digest, Sha256};
use std::{
    ffi::OsStr,
    fs::{self, OpenOptions},
    io::{self, ErrorKind, Write},
    os::windows::{ffi::OsStrExt, fs::MetadataExt},
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
    time::{SystemTime, UNIX_EPOCH},
};
use windows_sys::Win32::Storage::FileSystem::{FILE_ATTRIBUTE_REPARSE_POINT, MoveFileExW};

static TEMPORARY_SEQUENCE: AtomicU64 = AtomicU64::new(0);
const ALLOWED_AGENT_STEMS: [&str; 3] = [
    "zaiji_live_agent_v1",
    "zaiji_identity_agent_v1",
    "zaiji_location_agent_v1",
];

/// 在受管理员独占写（普通进程仅只读/执行 `GRGX`）保护的运行目录准备并逐字节复核当前 DLL 副本。
pub(super) fn stage(directory: &Path, source: &Path) -> io::Result<PathBuf> {
    crate::win_security::ensure_admin_locked_dir(directory, true)
        .map_err(|err| io::Error::new(ErrorKind::PermissionDenied, err))?;
    let metadata = fs::symlink_metadata(directory)?;
    if !metadata.is_dir() || metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
        return Err(io::Error::new(ErrorKind::InvalidData, "读取运行目录无效"));
    }
    let directory = directory.canonicalize()?;

    let stem = source
        .file_stem()
        .and_then(|name| name.to_str())
        .ok_or_else(|| io::Error::new(ErrorKind::InvalidInput, "读取组件文件名无效"))?;
    let bytes = fs::read(source)?;
    let digest = Sha256::digest(&bytes);
    let target = directory.join(format!("{stem}-{digest:x}.dll"));
    if matches_source(&target, &bytes)? {
        return Ok(target);
    }

    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(io::Error::other)?
        .as_nanos();
    let sequence = TEMPORARY_SEQUENCE.fetch_add(1, Ordering::Relaxed);
    let temporary = directory.join(format!(
        ".reader-{}-{timestamp}-{sequence}.tmp",
        std::process::id()
    ));
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&temporary)?;
    let result = (|| {
        file.write_all(&bytes)?;
        file.sync_all()?;
        drop(file);
        publish(&temporary, &target)
    })();
    if let Err(error) = result {
        let _ = fs::remove_file(&temporary);
        if !matches_source(&target, &bytes)? {
            return Err(error);
        }
    }
    Ok(target)
}

/// 淘汰 `reader-runtime/` 下非当前版本的历史 `<stem>-*.dll` 与孤儿 `.tmp`；若旧游戏仍映射该 DLL（`os error 5/32`），静默跳过。
pub(crate) fn prune_stale_copies(directory: &Path, active_targets: &[&Path]) {
    let active_names: Vec<&OsStr> = active_targets
        .iter()
        .filter_map(|p| p.file_name())
        .collect();
    let Ok(entries) = fs::read_dir(directory) else {
        return;
    };
    for entry in entries.flatten() {
        let file_name = entry.file_name();
        if active_names.contains(&file_name.as_os_str()) {
            continue;
        }
        let Some(text) = file_name.to_str() else {
            continue;
        };
        let lower = text.to_ascii_lowercase();
        let is_stale_dll = lower.ends_with(".dll")
            && ALLOWED_AGENT_STEMS
                .iter()
                .any(|stem| lower.starts_with(&format!("{stem}-")));
        let is_stale_tmp = text.starts_with(".reader-") && lower.ends_with(".tmp");
        if !(is_stale_dll || is_stale_tmp) {
            continue;
        }
        let path = entry.path();
        if let Ok(meta) = fs::symlink_metadata(&path)
            && meta.is_file()
            && (meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) == 0
        {
            // 若未重启的旧游戏进程仍持有上一版本 DLL 映射句柄，Windows 返回 os error 5/32，此处静默保留待下次启动清理。
            let _ = fs::remove_file(&path);
        }
    }
}

fn matches_source(target: &Path, bytes: &[u8]) -> io::Result<bool> {
    let metadata = match fs::symlink_metadata(target) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(false),
        Err(error) => return Err(error),
    };
    if !metadata.is_file()
        || metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0
        || metadata.len() != bytes.len() as u64
        || fs::read(target)? != bytes
    {
        return Err(io::Error::new(
            ErrorKind::InvalidData,
            format!("读取组件运行副本与安装内容不一致：{}", target.display()),
        ));
    }
    Ok(true)
}

fn publish(temporary: &Path, target: &Path) -> io::Result<()> {
    let [existing, new_name] = [temporary, target].map(|path| {
        path.as_os_str()
            .encode_wide()
            .chain([0])
            .collect::<Vec<_>>()
    });
    // SAFETY: 两个缓冲区都已终止且在调用期间存活。标志 0 允许同目录重命名，不覆盖目标。
    if unsafe { MoveFileExW(existing.as_ptr(), new_name.as_ptr(), 0) } == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}

#[cfg(test)]
#[path = "reader_runtime_tests.rs"]
mod tests;
