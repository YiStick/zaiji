// 以编译期 SHA-256 白名单在 `Owner(BA)+High MIC` 受锁目录准备启动器、哈希桥接库与同级基准库。
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File, OpenOptions},
    io::{self, ErrorKind, Read, Write},
    os::windows::{
        ffi::OsStrExt,
        fs::{MetadataExt, OpenOptionsExt},
    },
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
    time::{SystemTime, UNIX_EPOCH},
};
use windows_sys::Win32::Storage::FileSystem::{
    FILE_ATTRIBUTE_DIRECTORY, FILE_ATTRIBUTE_REPARSE_POINT, FILE_FLAG_OPEN_REPARSE_POINT,
    FILE_SHARE_READ, MOVEFILE_REPLACE_EXISTING, MoveFileExW,
};
use zaiji_multi_launch::storage::safe_remove::safe_remove_tree;

static TEMPORARY_SEQUENCE: AtomicU64 = AtomicU64::new(0);
#[rustfmt::skip]
pub(super) const OFFICIAL_DLL_STEMS: [&str; 3] = ["zaiji_live_agent_v1", "zaiji_identity_agent_v1", "zaiji_location_agent_v1"];

fn invalid_data(msg: &str) -> io::Error {
    io::Error::new(ErrorKind::InvalidData, msg)
}

fn is_64_hex(s: &str) -> bool {
    s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit())
}

pub(super) fn build_runtime_keep_list(active_targets: &[&Path]) -> Vec<String> {
    let mut keep: Vec<String> = active_targets
        .iter()
        .filter_map(|p| p.file_name().and_then(|n| n.to_str()))
        .map(str::to_ascii_lowercase)
        .collect();
    for stem in OFFICIAL_DLL_STEMS {
        let prefix = format!("{stem}-");
        if keep
            .iter()
            .any(|n| n.starts_with(&prefix) && n.ends_with(".dll"))
        {
            keep.push(format!("{stem}.dll"));
        }
    }
    keep
}

/// 仅允许游戏进程已加载的历史旧版 `64` 位 SHA-256 命名官方组件在被占用时暂留至游戏退出，其余任何占用文件均视为异常侧载。
pub(super) fn is_tolerable_locked_stale(lower: &str, meta: &fs::Metadata) -> bool {
    if !is_plain_file(meta) {
        return false;
    }
    let strip_hex = |p: &str, s: &str| lower.strip_prefix(p).and_then(|v| v.strip_suffix(s));
    strip_hex("zaiji-live-launcher-", ".exe").is_some_and(is_64_hex)
        || OFFICIAL_DLL_STEMS
            .iter()
            .any(|stem| strip_hex(&format!("{stem}-"), ".dll").is_some_and(is_64_hex))
}

pub(super) fn is_plain_file(meta: &fs::Metadata) -> bool {
    meta.is_file() && (meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) == 0
}

fn open_and_read_locked(
    path: &Path,
    expected: Option<&str>,
    need_bytes: bool,
) -> io::Result<(File, Vec<u8>)> {
    if !is_plain_file(&fs::symlink_metadata(path)?) {
        return Err(invalid_data("读取组件不是普通实体文件"));
    }
    let mut opts = OpenOptions::new();
    let mut file = opts
        .read(true)
        .share_mode(FILE_SHARE_READ)
        .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
        .open(path)?;
    if !is_plain_file(&file.metadata()?) {
        return Err(invalid_data("读取组件句柄校验失败"));
    }
    let mut bytes = Vec::new();
    if need_bytes || expected.is_some() {
        file.read_to_end(&mut bytes)?;
    }
    if let Some(exp) = expected {
        let digest = format!("{:x}", Sha256::digest(&bytes));
        if !is_64_hex(exp) || !digest.eq_ignore_ascii_case(exp) {
            return Err(invalid_data("读取组件官方 SHA-256 校验未通过"));
        }
    }
    Ok((file, bytes))
}

/// 持 `FILE_SHARE_READ` 只读锁打开实体二进制并在同一内核句柄上强验编译期官方 SHA-256（零 TOCTOU）。
pub(crate) fn verify_locked_readonly(path: &Path, expected: Option<&str>) -> io::Result<File> {
    open_and_read_locked(path, expected, false).map(|(file, _)| file)
}

pub(super) fn remove_untrusted_runtime_node(directory: &Path, path: &Path, strip_file_only: bool) {
    let Ok(meta) = fs::symlink_metadata(path) else {
        return;
    };
    let attrs = meta.file_attributes();
    crate::win_security::clear_node_readonly_by_handle(path, attrs);
    match (
        (attrs & FILE_ATTRIBUTE_REPARSE_POINT) != 0,
        (attrs & FILE_ATTRIBUTE_DIRECTORY) != 0,
    ) {
        (true, true) => drop(fs::remove_dir(path)),
        (true, false) => drop(fs::remove_file(path)),
        (false, true) => drop(safe_remove_tree(path, directory)),
        (false, false) if !strip_file_only => drop(fs::remove_file(path)),
        _ => {}
    }
}

fn write_atomic_copy(dir: &Path, target: &Path, bytes: &[u8], replace: bool) -> io::Result<()> {
    remove_untrusted_runtime_node(dir, target, true);
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(io::Error::other)?;
    let seq = TEMPORARY_SEQUENCE.fetch_add(1, Ordering::Relaxed);
    let temp = dir.join(format!(
        ".reader-{}-{}-{seq}.tmp",
        std::process::id(),
        now.as_nanos()
    ));
    #[rustfmt::skip]
    let mut file = OpenOptions::new().write(true).create_new(true).custom_flags(FILE_FLAG_OPEN_REPARSE_POINT).open(&temp)?;
    let flags = u32::from(replace) * MOVEFILE_REPLACE_EXISTING;
    let res = file
        .write_all(bytes)
        .and_then(|()| file.sync_all())
        .and_then(|()| {
            drop(file);
            let [src_w, dst_w] = [temp.as_path(), target]
                .map(|p| p.as_os_str().encode_wide().chain([0]).collect::<Vec<_>>());
            // SAFETY: 两个宽路径缓冲区均以 NUL 结尾且在调用期间存活；flags 为 0 或同目录原子覆盖。
            (unsafe { MoveFileExW(src_w.as_ptr(), dst_w.as_ptr(), flags) } != 0)
                .then_some(())
                .ok_or_else(io::Error::last_os_error)
        });
    if let Err(err) = res {
        let _ = fs::remove_file(&temp);
        if !matches_source(target, bytes)? {
            return Err(err);
        }
    }
    Ok(())
}

/// 在已锁定的 `reader-runtime` 目录内暂存经 SHA-256 强验的运行副本（`.dll` 同步维护同级官方 `{stem}.dll` 基准）。
pub(super) fn stage_verified_in_locked_dir(
    directory: &Path,
    source: &Path,
    expected_sha256: Option<&str>,
) -> io::Result<PathBuf> {
    let meta = fs::symlink_metadata(directory)?;
    if !meta.is_dir() || (meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
        return Err(invalid_data("读取运行目录无效"));
    }
    let dir = directory.canonicalize()?;
    #[rustfmt::skip]
    let stem = source.file_stem().and_then(|n| n.to_str()).ok_or_else(|| invalid_data("组件文件名无效"))?;
    #[rustfmt::skip]
    let ext = if source.extension().is_some_and(|e| e.eq_ignore_ascii_case("exe")) { "exe" } else { "dll" };
    let (_, bytes) = open_and_read_locked(source, expected_sha256, true)?;
    if ext == "dll" {
        let sib = dir.join(format!("{stem}.dll"));
        if !open_and_read_locked(&sib, None, true).is_ok_and(|(_, cur)| cur == bytes) {
            write_atomic_copy(&dir, &sib, &bytes, true)?;
        }
    }
    let target = dir.join(format!("{stem}-{:x}.{ext}", Sha256::digest(&bytes)));
    remove_untrusted_runtime_node(&dir, &target, true);
    if !matches_source(&target, &bytes)? {
        write_atomic_copy(&dir, &target, &bytes, false)?;
    }
    Ok(target)
}

#[cfg(test)]
pub(crate) fn prune_stale_copies(directory: &Path, active_targets: &[&Path]) {
    let _ = super::scrub_runtime_dir(directory, active_targets);
}

fn matches_source(target: &Path, bytes: &[u8]) -> io::Result<bool> {
    match open_and_read_locked(target, None, true) {
        Ok((_, actual)) if actual == bytes => Ok(true),
        Ok(_) => Err(invalid_data("读取组件运行副本与安装内容不一致")),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(false),
        Err(error) => Err(error),
    }
}

#[cfg(test)]
#[path = "reader_runtime_tests.rs"]
mod tests;
