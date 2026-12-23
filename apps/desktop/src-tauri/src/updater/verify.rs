//! 更新信封的 Ed25519 严格数字签名校验，确保走第三方镜像加速时仍无法篡改清单与哈希。

use super::{
    manifest::{ENVELOPE_FORMAT, UpdateEnvelope, UpdateManifest},
    manifest_validate::parse_and_validate_manifest,
};
use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64_STANDARD};
use ed25519_dalek::{Signature, VerifyingKey};

/// 编译期嵌入的发布公钥文件（支持 CI 通过 `ZAIJI_UPDATER_PUBKEY` 环境变量覆写）。
const EMBEDDED_PUBKEY_FILE: &str = include_str!("../../updater.pub");

/// 公钥读取状态：区分已配置有效公钥、未配置与配置损坏。
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum PublicKeyStatus {
    Configured([u8; 32]),
    Unconfigured,
    Invalid(String),
}

/// 解析公钥文本（忽略空行与 `#` 注释行）为 32 字节原始 Ed25519 公钥。
pub(crate) fn parse_public_key_text(raw: &str) -> PublicKeyStatus {
    let key_line = raw
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty() && !line.starts_with('#'));
    let Some(encoded) = key_line else {
        return PublicKeyStatus::Unconfigured;
    };
    let decoded = match BASE64_STANDARD.decode(encoded) {
        Ok(bytes) => bytes,
        Err(_) => return PublicKeyStatus::Invalid("内置发布公钥不是合法的 Base64 编码。".into()),
    };
    let array: [u8; 32] = match decoded.try_into() {
        Ok(arr) => arr,
        Err(_) => {
            return PublicKeyStatus::Invalid("内置发布公钥长度无效（必须为 32 字节）。".into());
        }
    };
    if VerifyingKey::from_bytes(&array).is_err() {
        return PublicKeyStatus::Invalid("内置发布公钥不是有效的 Ed25519 曲线点。".into());
    }
    PublicKeyStatus::Configured(array)
}

/// 读取当前客户端编译期配置的发布验签公钥。
pub(crate) fn configured_public_key() -> PublicKeyStatus {
    if let Some(env_key) = option_env!("ZAIJI_UPDATER_PUBKEY")
        && !env_key.trim().is_empty()
    {
        return parse_public_key_text(env_key);
    }
    parse_public_key_text(EMBEDDED_PUBKEY_FILE)
}

/// 使用指定 32 字节 Ed25519 公钥严格校验更新信封并解析内部清单。
pub(crate) fn verify_envelope_with_key(
    raw_json: &str,
    pubkey_bytes: &[u8; 32],
) -> Result<UpdateManifest, String> {
    let envelope: UpdateEnvelope =
        serde_json::from_str(raw_json).map_err(|e| format!("更新信封格式无效：{e}"))?;
    if envelope.format != ENVELOPE_FORMAT {
        return Err(format!("不支持的更新信封格式：{}", envelope.format));
    }
    let sig_bytes = BASE64_STANDARD
        .decode(envelope.signature.trim())
        .map_err(|_| "更新清单签名不是合法的 Base64 编码。")?;
    let sig_array: [u8; 64] = sig_bytes
        .try_into()
        .map_err(|_| "更新清单 Ed25519 签名长度无效。")?;
    let signature = Signature::from_bytes(&sig_array);
    let verifying_key = VerifyingKey::from_bytes(pubkey_bytes).map_err(|_| "发布验签公钥无效。")?;
    verifying_key
        .verify_strict(envelope.payload.as_bytes(), &signature)
        .map_err(|_| "更新清单 Ed25519 数字签名校验失败，内容可能被篡改或来源不匹配。")?;
    parse_and_validate_manifest(&envelope.payload)
}
