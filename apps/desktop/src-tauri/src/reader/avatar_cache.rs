// 下载并原子缓存网易游戏自定义角色头像至受管理员独占写保护目录，失败时降级为空值不阻断读号。
use crate::{
    http_fetch::{fetch_bounded_bytes, shared_no_redirect_client},
    protocol_utils::is_symlink_or_reparse,
};
use reqwest::Url;
use std::{
    fs::{self, OpenOptions},
    io::Write,
    os::windows::fs::OpenOptionsExt,
    path::Path,
    sync::atomic::{AtomicU64, Ordering},
    time::Duration,
};
use windows_sys::Win32::Storage::FileSystem::FILE_FLAG_OPEN_REPARSE_POINT;

#[path = "avatar_validate.rs"]
mod validate;

#[cfg(test)]
#[path = "avatar_cache_tests.rs"]
mod tests;

pub(crate) use validate::{
    cache_key_hex, detect_image_extension, is_safe_bundled_asset_path,
    parse_trusted_netease_avatar_url,
};

pub(crate) const AVATAR_PROTOCOL_PREFIX: &str = "http://avatar.localhost/";
const AVATAR_TIMEOUT: Duration = Duration::from_secs(6);
const MAX_AVATAR_BYTES: usize = 2 * 1024 * 1024;
static TEMP_SEQ: AtomicU64 = AtomicU64::new(0);

fn is_plain_regular_file(path: &Path) -> bool {
    fs::symlink_metadata(path).is_ok_and(|meta| meta.is_file() && !is_symlink_or_reparse(&meta))
}

/// 若受锁缓存目录已存在该哈希对应的普通实体图片文件，直接返回文件名以避免重复下载。
fn find_cached_filename(cache_dir: &Path, hash: &str) -> Option<String> {
    for ext in ["png", "jpg", "webp"] {
        let candidate = format!("{hash}.{ext}");
        if is_plain_regular_file(&cache_dir.join(&candidate)) {
            return Some(candidate);
        }
    }
    None
}

/// 在已锁定 `Owner(BA)+High MIC` 目录内以 `create_new(true)` 独占写临时文件并原子重命名。
fn write_cached_in_locked_dir(
    cache_dir: &Path,
    hash: &str,
    ext: &str,
    bytes: &[u8],
) -> Result<String, String> {
    let final_name = format!("{hash}.{ext}");
    let final_path = cache_dir.join(&final_name);
    if is_plain_regular_file(&final_path) {
        return Ok(final_name);
    }
    let seq = TEMP_SEQ.fetch_add(1, Ordering::Relaxed);
    let temp_path = cache_dir.join(format!("{hash}.{ext}.tmp-{}-{seq}", std::process::id()));
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
        .open(&temp_path)
        .map_err(|error| format!("创建头像临时文件失败：{error}"))?;
    if let Err(error) = file.write_all(bytes).and_then(|()| file.sync_all()) {
        drop(file);
        let _ = fs::remove_file(&temp_path);
        return Err(format!("写入头像临时文件失败：{error}"));
    }
    drop(file);
    match fs::rename(&temp_path, &final_path) {
        Ok(()) => Ok(final_name),
        Err(error) => {
            let _ = fs::remove_file(&temp_path);
            if is_plain_regular_file(&final_path) {
                Ok(final_name)
            } else {
                Err(format!("原子提交头像缓存失败：{error}"))
            }
        }
    }
}

/// 从网易白名单地址下载原始图片字节，复用共享禁跳转客户端并严格限制大小与超时。
async fn download_avatar_bytes(url: &Url) -> Result<Vec<u8>, String> {
    let client = shared_no_redirect_client()?;
    fetch_bounded_bytes(
        client,
        url.as_str(),
        AVATAR_TIMEOUT,
        MAX_AVATAR_BYTES,
        "角色头像",
    )
    .await
}

/// 将读取器给出的原始头像地址解析为受限本地地址；可通过 fetch 注入离线测试替身。
pub(crate) fn resolve_avatar_url_with_fetcher<F>(
    raw: Option<&str>,
    cache_dir: Option<&Path>,
    fetch: F,
) -> Option<String>
where
    F: FnOnce(&Url) -> Result<Vec<u8>, String>,
{
    let text = raw?.trim();
    if text.is_empty() {
        return None;
    }
    if is_safe_bundled_asset_path(text) {
        return Some(text.to_owned());
    }
    let url = parse_trusted_netease_avatar_url(text)?;
    let dir = cache_dir?;
    crate::win_security::ensure_admin_locked_dir(dir, true).ok()?;
    let hash = cache_key_hex(&url);
    if let Some(name) = find_cached_filename(dir, &hash) {
        return Some(format!("{AVATAR_PROTOCOL_PREFIX}{name}"));
    }
    let bytes = fetch(&url).ok()?;
    if bytes.is_empty() || bytes.len() > MAX_AVATAR_BYTES {
        return None;
    }
    let ext = detect_image_extension(&bytes)?;
    let name = write_cached_in_locked_dir(dir, &hash, ext, &bytes).ok()?;
    Some(format!("{AVATAR_PROTOCOL_PREFIX}{name}"))
}

/// 正式桌面端入口：在阻塞读取线程内按需下载并缓存角色头像，失败优雅降级为空值。
pub(crate) fn resolve_avatar_url(raw: Option<&str>, cache_dir: Option<&Path>) -> Option<String> {
    resolve_avatar_url_with_fetcher(raw, cache_dir, |url| {
        tauri::async_runtime::block_on(download_avatar_bytes(url))
    })
}
