//! 桌崽远程模型清单拉取命令：经 HTTPS + DNS 守卫下载 `pet-catalog.signed.json`，
//! 复用内置发布公钥执行 Ed25519 严格验签并缓存各模型可信哈希。

#[path = "pet_catalog_verify.rs"]
pub(crate) mod verify;

pub(crate) use verify::{
    VerifiedPetCatalogState, normalize_signed_catalog_url, verify_and_cache_pet_catalog,
};

use crate::{
    pet_model_download_stream::{build_download_client, precheck_url_target_dns_if_proxied},
    updater::verify::{PublicKeyStatus, configured_public_key},
};
use std::time::Duration;
use tauri::{State, WebviewWindow};

/// 远程模型清单信封最大允许体积（2 MiB），防止异常响应耗尽内存。
const MAX_CATALOG_BYTES: usize = 2 * 1024 * 1024;

/// 校验并拉取远程 `pet-catalog.signed.json`（仅允许主工作台窗口发起），强制校验 Ed25519 签名后返回内部 JSON 清单文本。
#[tauri::command]
pub(crate) async fn fetch_remote_pet_catalog(
    window: WebviewWindow,
    state: State<'_, VerifiedPetCatalogState>,
    url: String,
) -> Result<String, String> {
    crate::window_acl::require_main_window(&window)?;
    let pubkey = match configured_public_key() {
        PublicKeyStatus::Configured(key) => key,
        PublicKeyStatus::Unconfigured => {
            return Err("当前构建未配置发布验签公钥，已拒绝加载远程桌崽模型清单。".into());
        }
        PublicKeyStatus::Invalid(msg) => return Err(msg),
    };
    let normalized = normalize_signed_catalog_url(&url)?;
    let parsed = precheck_url_target_dns_if_proxied(normalized.as_str()).await?;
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
    let raw_envelope =
        String::from_utf8(body).map_err(|_| "远程模型清单不是合法的 UTF-8 JSON 文本。")?;
    verify_and_cache_pet_catalog(&raw_envelope, &pubkey, &state)
}

#[cfg(test)]
mod tests {
    use super::normalize_signed_catalog_url;

    #[test]
    fn rejects_non_https_private_or_unexpected_catalog_urls_and_upgrades_legacy_filename() {
        assert!(normalize_signed_catalog_url("http://github.com/a/b/pet-catalog.json").is_err());
        assert!(normalize_signed_catalog_url("https://127.0.0.1/pet-catalog.signed.json").is_err());
        assert!(normalize_signed_catalog_url("https://localhost/pet-catalog.signed.json").is_err());
        assert!(normalize_signed_catalog_url("https://github.com/a/b/other.json").is_err());
        let upgraded = normalize_signed_catalog_url(
            "https://ghproxy.net/https://github.com/owner/repo/releases/download/v1/pet-catalog.json",
        )
        .unwrap();
        assert!(upgraded.path().ends_with("/pet-catalog.signed.json"));
    }
}
