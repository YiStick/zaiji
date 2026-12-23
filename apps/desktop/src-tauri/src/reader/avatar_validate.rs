// 校验角色头像路径、网易白名单外链、位图魔数及规范化哈希键，不执行磁盘或网络 I/O。
use reqwest::Url;
use sha2::{Digest, Sha256};

// 仅放行已实机核实的网易阴阳师头像托管域名。
pub(super) const TRUSTED_AVATAR_HOST: &str = "onmyoji.fp.ps.netease.com";

/// 检查是否为客户端内置的本地 `/assets/...` 静态图片路径。
pub(crate) fn is_safe_bundled_asset_path(raw: &str) -> bool {
    let Some(rest) = raw.strip_prefix("/assets/") else {
        return false;
    };
    if rest.is_empty() || rest.contains('\\') || rest.contains('\0') {
        return false;
    }
    let mut parts = rest.split('/').peekable();
    while let Some(part) = parts.next() {
        if part.is_empty() {
            return false;
        }
        if parts.peek().is_some() {
            if !part
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
            {
                return false;
            }
        } else {
            let Some((stem, ext)) = part.rsplit_once('.') else {
                return false;
            };
            if stem.is_empty()
                || !stem
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
            {
                return false;
            }
            let lower = ext.to_ascii_lowercase();
            if !matches!(lower.as_str(), "png" | "webp" | "jpg" | "jpeg" | "avif") {
                return false;
            }
        }
    }
    true
}

/// 校验并解析受信任的网易头像外链；非白名单域名、端口、凭据或非法路径一律拒绝。
pub(crate) fn parse_trusted_netease_avatar_url(raw: &str) -> Option<Url> {
    let url = Url::parse(raw.trim()).ok()?;
    if !matches!(url.scheme(), "http" | "https") {
        return None;
    }
    if url.host_str() != Some(TRUSTED_AVATAR_HOST)
        || url.port().is_some()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.fragment().is_some()
    {
        return None;
    }
    let path = url.path();
    if !path.starts_with("/file/")
        || path.len() <= "/file/".len()
        || path.contains("..")
        || path.contains('\\')
    {
        return None;
    }
    Some(url)
}

/// 根据文件头魔数识别允许的位图格式；拒绝 HTML、SVG 及未知二进制。
pub(crate) fn detect_image_extension(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Some("png");
    }
    if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        return Some("jpg");
    }
    if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return Some("webp");
    }
    None
}

/// 计算受信任头像地址的规范化 SHA-256 键（64 位小写十六进制），合并 http/https 同源缓存。
pub(crate) fn cache_key_hex(url: &Url) -> String {
    let mut hasher = Sha256::new();
    hasher.update(TRUSTED_AVATAR_HOST.as_bytes());
    hasher.update(url.path().as_bytes());
    if let Some(query) = url.query() {
        hasher.update(b"?");
        hasher.update(query.as_bytes());
    }
    // hex 以固定 64 字符小写输出，供安全文件名和协议正则校验共用。
    let digest = hasher.finalize();
    let mut hex = String::with_capacity(64);
    for byte in digest {
        use std::fmt::Write;
        let _ = write!(&mut hex, "{byte:02x}");
    }
    hex
}
