//! 远程桌崽扩展模型清单（`pet-catalog.signed.json`）的 Ed25519 数字签名校验与受管哈希状态缓存。

use crate::{
    pet_character::validate_model_id, pet_model_archive::normalize_sha256,
    pet_model_download_guard::validate_download_url,
};
use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64_STANDARD};
use ed25519_dalek::{Signature, VerifyingKey};
use serde::Deserialize;
use std::{
    collections::{HashMap, HashSet},
    sync::Mutex,
};

pub(crate) const PET_CATALOG_ENVELOPE_FORMAT: &str = "zaiji-pet-catalog-envelope-v1";
const MAX_CATALOG_MODEL_BYTES: u64 = 500 * 1024 * 1024;

/// 单个已通过 Ed25519 验签的远程模型包元数据，作为 `download_pet_model` 的唯一可信哈希来源。
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct VerifiedPetModelEntry {
    pub asset_file: String,
    pub sha256: String,
    pub size_bytes: u64,
    pub version: String,
}

/// 托管在 Tauri 全局状态中的已验签桌崽模型目录映射（`model_id -> VerifiedPetModelEntry`）。
#[derive(Default)]
pub(crate) struct VerifiedPetCatalogState(Mutex<HashMap<String, VerifiedPetModelEntry>>);

impl VerifiedPetCatalogState {
    /// 查询指定模型是否已存在经 Ed25519 验签的可信包摘要。
    pub(crate) fn get(&self, model_id: &str) -> Option<VerifiedPetModelEntry> {
        self.0
            .lock()
            .ok()
            .and_then(|map| map.get(model_id).cloned())
    }

    /// 原子更新最近一次成功验签的模型清单快照。
    pub(crate) fn replace_all(&self, entries: HashMap<String, VerifiedPetModelEntry>) {
        if let Ok(mut map) = self.0.lock() {
            *map = entries;
        }
    }

    /// 校验前端传入的模型下载请求（URL 文件名、哈希与体积上限）必须严格匹配后端已验签清单。
    pub(crate) fn authorize_download(
        &self,
        model_id: &str,
        raw_url: &str,
        raw_sha256: &str,
        raw_version: &str,
        caller_max_bytes: Option<u64>,
    ) -> Result<(reqwest::Url, String, String, u64), String> {
        validate_model_id(model_id)?;
        let v_trimmed = raw_version.trim();
        if v_trimmed.is_empty() || v_trimmed.len() > 64 || v_trimmed.chars().any(char::is_control) {
            return Err("模型版本号格式无效。".into());
        }
        let caller_sha = normalize_sha256(raw_sha256)?;
        let parsed_url = validate_download_url(raw_url)?;
        let verified = self
            .get(model_id)
            .ok_or("尚未获取该模型的数字签名校验记录，请先刷新远程桌崽模型列表后再下载。")?;
        if !parsed_url
            .path()
            .ends_with(&format!("/{}", verified.asset_file))
        {
            return Err("模型下载链接文件名与已验签清单不一致，已拒绝下载。".into());
        }
        if caller_sha != verified.sha256 {
            return Err("模型期望 SHA-256 与后端已验签清单不一致，已拒绝下载。".into());
        }
        let cap = verified
            .size_bytes
            .saturating_add(65_536)
            .min(MAX_CATALOG_MODEL_BYTES);
        let max_bytes = caller_max_bytes.unwrap_or(cap).min(cap).max(1);
        Ok((parsed_url, verified.sha256, verified.version, max_bytes))
    }
}

#[derive(Deserialize)]
struct SignedCatalogEnvelope {
    format: String,
    payload: String,
    signature: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawCatalogPayload {
    version: u32,
    models: Vec<RawCatalogModel>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawCatalogModel {
    id: String,
    version: String,
    asset_file: String,
    sha256: String,
    size_bytes: u64,
}

fn validate_safe_zip_asset_file(raw: &str) -> Result<String, String> {
    let name = raw.trim();
    if name.is_empty()
        || name.len() > 120
        || name == "."
        || name == ".."
        || name.contains("..")
        || !name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-'))
    {
        return Err(format!("远程模型清单包含非法资产文件名：{raw}"));
    }
    let has_zip_ext = std::path::Path::new(name)
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("zip"));
    if !has_zip_ext {
        return Err(format!("远程模型清单资产必须为 .zip 压缩包：{name}"));
    }
    Ok(name.to_owned())
}

/// 校验并将清单 URL 归一化指向签名版 `pet-catalog.signed.json`（平滑升级旧 `/pet-catalog.json` 请求路径）。
pub(crate) fn normalize_signed_catalog_url(raw_url: &str) -> Result<reqwest::Url, String> {
    let mut parsed = validate_download_url(raw_url)?;
    let path = parsed.path().to_owned();
    if path.ends_with("/pet-catalog.signed.json") {
        return Ok(parsed);
    }
    if let Some(prefix) = path.strip_suffix("/pet-catalog.json") {
        parsed.set_path(&format!("{prefix}/pet-catalog.signed.json"));
        return Ok(parsed);
    }
    Err("远程桌崽模型清单地址必须指向 pet-catalog.signed.json。".into())
}

/// 使用指定 32 字节 Ed25519 公钥严格校验签名模型清单信封，刷新受管缓存并返回内部 JSON 载荷。
pub(crate) fn verify_and_cache_pet_catalog(
    raw_envelope: &str,
    pubkey_bytes: &[u8; 32],
    state: &VerifiedPetCatalogState,
) -> Result<String, String> {
    let envelope: SignedCatalogEnvelope = serde_json::from_str(raw_envelope).map_err(|_| {
        "远程桌崽模型清单缺少有效的数字签名信封（需使用已签名的 pet-catalog.signed.json）。"
            .to_string()
    })?;
    if envelope.format != PET_CATALOG_ENVELOPE_FORMAT {
        return Err(format!("不支持的模型清单签名信封格式：{}", envelope.format));
    }
    let sig_bytes = BASE64_STANDARD
        .decode(envelope.signature.trim())
        .map_err(|_| "模型清单签名不是合法的 Base64 编码。")?;
    let sig_arr: [u8; 64] = sig_bytes
        .try_into()
        .map_err(|_| "模型清单 Ed25519 签名长度无效。")?;
    let signature = Signature::from_bytes(&sig_arr);
    let verifying_key = VerifyingKey::from_bytes(pubkey_bytes).map_err(|_| "发布验签公钥无效。")?;
    verifying_key
        .verify_strict(envelope.payload.as_bytes(), &signature)
        .map_err(|_| "桌崽模型清单 Ed25519 数字签名校验失败，清单可能被镜像篡改。")?;

    let catalog: RawCatalogPayload = serde_json::from_str(&envelope.payload)
        .map_err(|e| format!("已验签的模型清单内部 JSON 格式无效：{e}"))?;
    if catalog.version != 1 || catalog.models.len() > 512 {
        return Err("桌崽模型清单架构版本或条目数量不受支持。".into());
    }
    let mut verified_map = HashMap::with_capacity(catalog.models.len());
    let mut seen_ids = HashSet::with_capacity(catalog.models.len());
    for item in catalog.models {
        let id = item.id.trim().to_owned();
        validate_model_id(&id)?;
        if !seen_ids.insert(id.clone()) {
            return Err(format!("远程模型清单包含重复模型标识：{id}"));
        }
        let version = item.version.trim().to_owned();
        if version.is_empty() || version.len() > 64 || version.chars().any(char::is_control) {
            return Err(format!("模型 {id} 的版本号无效。"));
        }
        if item.size_bytes == 0 || item.size_bytes > MAX_CATALOG_MODEL_BYTES {
            return Err(format!("模型 {id} 声明的包体积超出合理范围。"));
        }
        let asset_file = validate_safe_zip_asset_file(&item.asset_file)?;
        let sha256 = normalize_sha256(&item.sha256)?;
        verified_map.insert(
            id,
            VerifiedPetModelEntry {
                asset_file,
                sha256,
                size_bytes: item.size_bytes,
                version,
            },
        );
    }
    state.replace_all(verified_map);
    Ok(envelope.payload)
}
