//! 增量更新清单数据结构、SemVer 版本比较与 HTTPS 下载地址拼装。

use super::manifest_validate::validate_safe_token;
use crate::pet_model_download_guard::validate_download_url;
use semver::Version;
use serde::{Deserialize, Serialize};

/// 官方默认 GitHub 开源仓库标识。
pub(crate) const OFFICIAL_REPO: &str = "YiStick/zaiji";
/// 单文件原子信封格式标识。
pub(crate) const ENVELOPE_FORMAT: &str = "zaiji-update-envelope-v1";
/// 远程清单固定资产文件名。
pub(crate) const MANIFEST_ASSET_FILE: &str = "update-manifest.json";

/// 单文件原子更新信封：先对 `payload` 原始 UTF-8 字节做 Ed25519 验签，通过后再反序列化。
#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct UpdateEnvelope {
    pub format: String,
    pub payload: String,
    pub signature: String,
}

/// 已验证签名的更新清单载荷。
#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct UpdateManifest {
    #[serde(default)]
    pub kind: Option<String>,
    pub schema_version: u32,
    pub version: String,
    pub published_at: String,
    pub notes: String,
    pub release_tag: String,
    pub full_installer: FullInstallerAsset,
    #[serde(default)]
    pub deltas: Vec<DeltaPackage>,
}

/// 兜底完整 NSIS 安装包元数据。
#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct FullInstallerAsset {
    pub asset_file: String,
    pub size_bytes: u64,
    pub sha256: String,
}

/// 面向特定历史基准版本的增量补丁包元数据。
#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct DeltaPackage {
    pub from_version: String,
    pub base_exe_sha256: String,
    pub asset_file: String,
    pub size_bytes: u64,
    pub sha256: String,
    pub files: Vec<DeltaFileOp>,
}

/// 增量补丁包中的单文件操作类型。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum DeltaOpKind {
    Patch,
    Replace,
    Delete,
}

/// 增量补丁包中的单文件变更描述。
#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct DeltaFileOp {
    pub path: String,
    pub op: DeltaOpKind,
    pub base_sha256: Option<String>,
    pub target_sha256: Option<String>,
    pub patch_entry: Option<String>,
}

/// 返回前端的更新检查结果（遵循诚实状态契约）。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct UpdateCheckResult {
    pub status: &'static str,
    pub current_version: String,
    pub latest_version: Option<String>,
    pub published_at: Option<String>,
    pub notes: Option<String>,
    pub release_tag: Option<String>,
    pub mode: Option<&'static str>,
    pub delta_bytes: Option<u64>,
    pub full_bytes: Option<u64>,
    pub fallback_reason: Option<String>,
    pub can_auto_apply: bool,
    pub message: Option<String>,
}

impl UpdateCheckResult {
    /// 构造「未配置验签公钥」诚实状态响应。
    pub(crate) fn unconfigured(current_version: String) -> Self {
        Self {
            status: "unconfigured",
            current_version,
            latest_version: None,
            published_at: None,
            notes: None,
            release_tag: None,
            mode: None,
            delta_bytes: None,
            full_bytes: None,
            fallback_reason: None,
            can_auto_apply: false,
            message: Some("当前构建未配置发布验签公钥（updater.pub），暂未启用在线更新。".into()),
        }
    }

    /// 构造「当前已是最新」状态响应。
    pub(crate) fn up_to_date(current_version: String, manifest: UpdateManifest) -> Self {
        Self {
            status: "up-to-date",
            current_version,
            latest_version: Some(manifest.version),
            published_at: Some(manifest.published_at),
            notes: Some(manifest.notes),
            release_tag: Some(manifest.release_tag),
            mode: None,
            delta_bytes: None,
            full_bytes: Some(manifest.full_installer.size_bytes),
            fallback_reason: None,
            can_auto_apply: false,
            message: Some("当前已是最新版本。".into()),
        }
    }
}

/// 返回前端的更新执行结果。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ApplyUpdateResult {
    pub applied_mode: &'static str,
    pub target_version: String,
    pub needs_restart: bool,
    pub launched_installer: bool,
    pub message: String,
}

/// 比较远端版本是否严格高于当前版本（使用 SemVer 规则）。
pub(crate) fn is_newer_version(current: &str, remote: &str) -> Result<bool, String> {
    let cur = Version::parse(current.trim()).map_err(|_| "当前应用版本号格式无效。")?;
    let next = Version::parse(remote.trim()).map_err(|_| "远端应用版本号格式无效。")?;
    Ok(next > cur)
}

/// 构造最新更新清单地址（可选附加用户镜像加速前缀并执行公网 HTTPS/SSRF 校验）。
pub(crate) fn build_latest_manifest_url(mirror_prefix: Option<&str>) -> Result<String, String> {
    let raw = format!(
        "https://github.com/{OFFICIAL_REPO}/releases/latest/download/{MANIFEST_ASSET_FILE}"
    );
    apply_mirror_prefix(&raw, mirror_prefix)
}

/// 构造指定 Release 标签下资产的完整 HTTPS 下载地址。
pub(crate) fn build_release_asset_url(
    release_tag: &str,
    asset_file: &str,
    mirror_prefix: Option<&str>,
) -> Result<String, String> {
    let tag = validate_safe_token(release_tag, "Release 标签")?;
    let file = validate_safe_token(asset_file, "资产文件名")?;
    let raw = format!("https://github.com/{OFFICIAL_REPO}/releases/download/{tag}/{file}");
    apply_mirror_prefix(&raw, mirror_prefix)
}

/// 将可选镜像前缀安全拼接到官方 GitHub HTTPS 地址并做 SSRF 校验。
fn apply_mirror_prefix(raw_url: &str, mirror_prefix: Option<&str>) -> Result<String, String> {
    let final_url = match mirror_prefix.map(str::trim).filter(|s| !s.is_empty()) {
        Some(prefix) => {
            if !prefix.to_ascii_lowercase().starts_with("https://")
                || prefix.chars().any(|c| c.is_whitespace() || c.is_control())
            {
                return Err("镜像加速前缀必须以 https:// 开头且不能包含空白字符。".into());
            }
            let norm = if prefix.ends_with('/') {
                prefix.to_owned()
            } else {
                format!("{prefix}/")
            };
            format!("{norm}{raw_url}")
        }
        None => raw_url.to_owned(),
    };
    validate_download_url(&final_url)?;
    Ok(final_url)
}
