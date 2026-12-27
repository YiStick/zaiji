//! 官网首屏绘卷白名单拉取、图像魔数与体积核验、SHA-256 去重与断网静默回退。

use crate::diagnostics::log_writer::extract_date_key;
use crate::http_fetch::{fetch_bounded_bytes, shared_https_no_redirect_client};
use sha2::{Digest, Sha256};
use std::fmt::Write as _;
use std::fs;
use std::path::Path;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use super::manifest::{BannerItem, BannerManifest, load_banner_manifest, wednesday_0700_cst_slot};

/// 单张官网绘卷最大允许下载字节数（8 MB）。
pub(crate) const MAX_BANNER_BYTES: usize = 8 * 1024 * 1024;
const OFFICIAL_HOME_URL: &str = "https://yys.163.com/";
const PNG_MAGIC: [u8; 8] = [0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_MAGIC: [u8; 3] = [0xff, 0xd8, 0xff];

/// 严格校验绘卷下载地址仅属于 `yys.163.com` 或 `yys.res.netease.com` HTTPS 源。
pub(crate) fn validate_official_banner_url(url: &str) -> Result<(), String> {
    let Some(rest) = url.strip_prefix("https://") else {
        return Err("仅允许通过 HTTPS 拉取官方绘卷。".into());
    };
    if url.contains('@') || url.contains("..") || url.chars().any(char::is_control) {
        return Err("官方绘卷地址包含非法字符。".into());
    }
    let host = rest.split(['/', '?', '#']).next().unwrap_or("");
    if host != "yys.163.com" && host != "yys.res.netease.com" {
        return Err("绘卷地址不在官方域名白名单内。".into());
    }
    Ok(())
}

/// 核验图像二进制魔数与 8 MB 上限，返回对应标准扩展名。
pub(crate) fn detect_verified_image_ext(bytes: &[u8]) -> Result<&'static str, String> {
    if bytes.is_empty() {
        return Err("绘卷图像内容为空。".into());
    }
    if bytes.len() > MAX_BANNER_BYTES {
        return Err("绘卷图像超出 8MB 安全体积上限。".into());
    }
    if bytes.starts_with(&PNG_MAGIC) {
        return Ok("png");
    }
    if bytes.starts_with(&JPEG_MAGIC) {
        return Ok("jpg");
    }
    if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return Ok("webp");
    }
    Err("绘卷文件头魔数不是合法的 PNG / JPEG / WebP 图像。".into())
}

/// 计算二进制缓冲区的 64 位小写十六进制 SHA-256。
pub(crate) fn sha256_bytes_hex(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    let mut hex = String::with_capacity(64);
    for byte in digest {
        let _ = write!(&mut hex, "{byte:02x}");
    }
    hex
}

/// 从官网首页 HTML 提取白名单静态资源域下的首屏绘卷图片地址。
pub(crate) fn extract_banner_url_from_html(html: &str) -> Option<String> {
    const SINGLE_QUOTE: char = 39 as char;
    let mut candidates: Vec<String> = Vec::new();
    for token in html.split(['"', SINGLE_QUOTE, '(', ')', ' ', '<', '>']) {
        let normalized = if token.starts_with("//yys.res.netease.com/") {
            format!("https:{token}")
        } else {
            token.to_owned()
        };
        let lower = normalized.to_ascii_lowercase();
        let is_img = lower.ends_with(".jpg")
            || lower.ends_with(".jpeg")
            || lower.ends_with(".png")
            || lower.ends_with(".webp");
        if is_img && validate_official_banner_url(&normalized).is_ok() {
            candidates.push(normalized);
        }
    }
    candidates
        .iter()
        .find(|u| {
            let l = u.to_ascii_lowercase();
            l.contains("banner") || l.contains("kv") || l.contains("bg")
        })
        .cloned()
        .or_else(|| candidates.into_iter().next())
}

/// 校验并按 SHA-256 去重归档官网绘卷字节流，更新本地多版本清单。
pub(crate) fn ingest_verified_banner(
    banners_dir: &Path,
    source_url: &str,
    bytes: &[u8],
    fetched_date: &str,
    checked_slot: u64,
) -> Result<BannerManifest, String> {
    validate_official_banner_url(source_url)?;
    let ext = detect_verified_image_ext(bytes)?;
    let sha = sha256_bytes_hex(bytes);
    let _guard = super::manifest::lock_manifest();
    let mut manifest = load_banner_manifest(banners_dir);
    manifest.last_checked_slot = checked_slot;

    if let Some(existing) = manifest.items.iter().find(|item| item.sha256 == sha) {
        manifest.active_id = existing.id.clone();
        super::manifest::save_banner_manifest_locked(banners_dir, &manifest)?;
        return Ok(manifest);
    }

    fs::create_dir_all(banners_dir).map_err(|err| format!("创建绘卷目录失败：{err}"))?;
    let short_hash = &sha[0..12];
    let id = format!("official-{short_hash}");
    let file_name = format!("{id}.{ext}");
    let target = banners_dir.join(&file_name);
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or(Duration::ZERO)
        .as_nanos();
    let temp = banners_dir.join(format!("{file_name}.{}-{stamp}.tmp", std::process::id()));
    fs::write(&temp, bytes).map_err(|err| format!("写入绘卷临时文件失败：{err}"))?;
    if let Err(err) = fs::rename(&temp, &target) {
        let _ = fs::remove_file(&temp);
        return Err(format!("落盘绘卷文件失败：{err}"));
    }

    let item = BannerItem {
        id: id.clone(),
        title: format!("官网绘卷 · {fetched_date}"),
        file_name: file_name.clone(),
        sha256: sha,
        fetched_at: fetched_date.to_owned(),
        source_url: source_url.to_owned(),
        builtin: false,
        protocol_url: format!("http://zaiji-banner.localhost/{file_name}"),
    };
    manifest.items.insert(0, item);
    manifest.active_id = id;
    super::manifest::prune_excess_official_banners(
        banners_dir,
        &mut manifest,
        super::manifest::MAX_CACHED_OFFICIAL_BANNERS,
    );
    super::manifest::save_banner_manifest_locked(banners_dir, &manifest)?;
    Ok(manifest)
}

/// 按周三 `07:00` 周期或手动强制刷新拉取官网绘卷；断网或未发现新图时静默返回本地清单。
pub(crate) async fn sync_banner_with_fallback(
    banners_dir: &Path,
    force: bool,
) -> Result<BannerManifest, String> {
    let now_secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or(Duration::ZERO)
        .as_secs();
    let slot = wednesday_0700_cst_slot(now_secs);
    let manifest = load_banner_manifest(banners_dir);
    if !force && manifest.last_checked_slot >= slot {
        return Ok(manifest);
    }

    let Ok(client) = shared_https_no_redirect_client() else {
        return Ok(manifest);
    };
    let Ok(html_bytes) = fetch_bounded_bytes(
        client,
        OFFICIAL_HOME_URL,
        Duration::from_secs(8),
        512 * 1024,
        "官网首页",
    )
    .await
    else {
        return Ok(manifest);
    };
    let html = String::from_utf8_lossy(&html_bytes);
    let Some(img_url) = extract_banner_url_from_html(&html) else {
        let _guard = super::manifest::lock_manifest();
        let mut updated = load_banner_manifest(banners_dir);
        updated.last_checked_slot = slot;
        let _ = super::manifest::save_banner_manifest_locked(banners_dir, &updated);
        return Ok(updated);
    };
    let Ok(img_bytes) = fetch_bounded_bytes(
        client,
        &img_url,
        Duration::from_secs(12),
        MAX_BANNER_BYTES,
        "官网绘卷",
    )
    .await
    else {
        return Ok(manifest);
    };

    let date_key = extract_date_key("");
    Ok(
        ingest_verified_banner(banners_dir, &img_url, &img_bytes, &date_key, slot)
            .unwrap_or(manifest),
    )
}
