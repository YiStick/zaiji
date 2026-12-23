// 下载并原子缓存网易游戏自定义角色头像至本机目录，失败时降级为空值不阻断读号。
use crate::http_fetch::{fetch_bounded_bytes, shared_no_redirect_client};
use reqwest::Url;
use std::{
    fs,
    path::Path,
    sync::atomic::{AtomicU64, Ordering},
    time::Duration,
};

#[path = "avatar_validate.rs"]
mod validate;

#[cfg(test)]
#[path = "avatar_cache_tests.rs"]
mod tests;

pub(crate) use validate::{
    cache_key_hex, detect_image_extension, is_safe_bundled_asset_path,
    parse_trusted_netease_avatar_url,
};

// 桌面端受限只读协议前缀，对应 Windows WebView2 自定义协议映射。
pub(crate) const AVATAR_PROTOCOL_PREFIX: &str = "http://avatar.localhost/";
// 头像下载超时与最大体积限制，防止慢连接或超大文件拖慢读号。
const AVATAR_TIMEOUT: Duration = Duration::from_secs(6);
const MAX_AVATAR_BYTES: usize = 2 * 1024 * 1024;
// 原子落盘临时文件序号，避免并发读号写同一临时路径。
static TEMP_SEQ: AtomicU64 = AtomicU64::new(0);

/// 若缓存目录已存在该哈希对应的合法图片文件，直接返回文件名以避免重复下载。
fn find_cached_filename(cache_dir: &Path, hash: &str) -> Option<String> {
    for ext in ["png", "jpg", "webp"] {
        let candidate = format!("{hash}.{ext}");
        if cache_dir.join(&candidate).is_file() {
            return Some(candidate);
        }
    }
    None
}

/// 原子写入缓存图片：先写独立临时文件再重命名，防止读到半截图片或并发写冲突。
fn write_cached_atomic(
    cache_dir: &Path,
    hash: &str,
    ext: &str,
    bytes: &[u8],
) -> Result<String, String> {
    fs::create_dir_all(cache_dir).map_err(|error| format!("无法创建头像缓存目录：{error}"))?;
    let final_name = format!("{hash}.{ext}");
    let final_path = cache_dir.join(&final_name);
    if final_path.is_file() {
        return Ok(final_name);
    }
    // temp_path 使用进程编号与原子序号隔离并发写入。
    let seq = TEMP_SEQ.fetch_add(1, Ordering::Relaxed);
    let temp_path = cache_dir.join(format!("{hash}.{ext}.tmp-{}-{seq}", std::process::id()));
    fs::write(&temp_path, bytes).map_err(|error| format!("写入头像临时文件失败：{error}"))?;
    match fs::rename(&temp_path, &final_path) {
        Ok(()) => Ok(final_name),
        Err(error) => {
            let _ = fs::remove_file(&temp_path);
            if final_path.is_file() {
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
    let hash = cache_key_hex(&url);
    if let Some(name) = find_cached_filename(dir, &hash) {
        return Some(format!("{AVATAR_PROTOCOL_PREFIX}{name}"));
    }
    let bytes = fetch(&url).ok()?;
    if bytes.is_empty() || bytes.len() > MAX_AVATAR_BYTES {
        return None;
    }
    let ext = detect_image_extension(&bytes)?;
    let name = write_cached_atomic(dir, &hash, ext, &bytes).ok()?;
    Some(format!("{AVATAR_PROTOCOL_PREFIX}{name}"))
}

/// 正式桌面端入口：在阻塞读取线程内按需下载并缓存角色头像，失败优雅降级为空值。
pub(crate) fn resolve_avatar_url(raw: Option<&str>, cache_dir: Option<&Path>) -> Option<String> {
    resolve_avatar_url_with_fetcher(raw, cache_dir, |url| {
        tauri::async_runtime::block_on(download_avatar_bytes(url))
    })
}
