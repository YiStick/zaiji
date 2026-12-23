//! 桌崽远程模型清单拉取命令：经 Rust 共享 HTTPS 客户端与 URL/DNS 守卫下载 `pet-catalog.json`，
//! 既兼容 GitHub Releases 与用户自定义镜像源，又保持 WebView2 严格的 `connect-src` CSP。

use crate::{
    pet_model_download_guard::validate_download_url,
    pet_model_download_stream::build_download_client,
};
use std::time::Duration;

/// 远程模型清单 JSON 最大允许体积（2 MiB），防止异常响应耗尽内存。
const MAX_CATALOG_BYTES: usize = 2 * 1024 * 1024;

/// 校验并拉取远程 `pet-catalog.json` 原始 JSON 文本，供前端解析与离线缓存。
#[tauri::command]
pub(crate) async fn fetch_remote_pet_catalog(url: String) -> Result<String, String> {
    let parsed = validate_download_url(&url)?;
    let client = build_download_client()?;
    let mut response = client
        .get(parsed)
        .timeout(Duration::from_secs(15))
        .send()
        .await
        .map_err(|error| format!("远程模型清单请求失败：{error}"))?;
    let status = response.status();
    if !status.is_success() {
        return Err(format!("远程模型清单请求失败（HTTP {}）", status.as_u16()));
    }
    if response
        .content_length()
        .is_some_and(|len| len > MAX_CATALOG_BYTES as u64)
    {
        return Err("远程模型清单超出安全体积上限。".into());
    }
    let mut body = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|error| format!("读取远程模型清单失败：{error}"))?
    {
        if body.len().saturating_add(chunk.len()) > MAX_CATALOG_BYTES {
            return Err("远程模型清单超出安全体积上限。".into());
        }
        body.extend_from_slice(&chunk);
    }
    String::from_utf8(body).map_err(|_| "远程模型清单不是合法的 UTF-8 JSON 文本。".into())
}

#[cfg(test)]
mod tests {
    use super::validate_download_url;

    #[test]
    fn rejects_non_https_and_private_catalog_urls() {
        assert!(validate_download_url("http://github.com/a/b/pet-catalog.json").is_err());
        assert!(validate_download_url("https://127.0.0.1/pet-catalog.json").is_err());
        assert!(validate_download_url("https://localhost/pet-catalog.json").is_err());
        assert!(
            validate_download_url(
                "https://ghproxy.net/https://github.com/owner/repo/releases/download/v1/pet-catalog.json"
            )
            .is_ok()
        );
    }
}
