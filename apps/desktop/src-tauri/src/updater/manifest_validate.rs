//! 更新清单深度校验、Release 资产名称规范化与安装目录相对路径白名单。

use super::manifest::{DeltaOpKind, UpdateManifest};
use crate::pet_model_archive::normalize_sha256;
use semver::Version;
use std::{
    collections::HashSet,
    path::{Component, PathBuf},
};

/// 单份增量补丁包最大允许下载字节数（250 MiB）。
pub(crate) const MAX_DELTA_DOWNLOAD_BYTES: u64 = 250 * 1024 * 1024;
/// 单份完整覆盖安装包最大允许下载字节数（350 MiB）。
pub(crate) const MAX_FULL_INSTALLER_BYTES: u64 = 350 * 1024 * 1024;

/// 校验 GitHub Release 资产文件名或标签，仅允许安全 ASCII 字符且禁止 `.`/`..`。
pub(crate) fn validate_safe_token(raw: &str, label: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed.len() > 120
        || trimmed == "."
        || trimmed == ".."
        || !trimmed
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-'))
    {
        return Err(format!("{label}格式无效。"));
    }
    Ok(trimmed.to_owned())
}

/// 校验安装目录内的目标相对路径，仅放行主程序、`readers/*` 与 `pet-models/*`。
pub(crate) fn validate_install_rel_path(raw: &str) -> Result<PathBuf, String> {
    if raw.is_empty() || raw.contains('\0') || raw.contains('\\') || raw.contains(':') {
        return Err(format!("更新目标路径非法：{raw}"));
    }
    const RESERVED: [&str; 22] = [
        "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
        "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
    ];
    let mut rel = PathBuf::new();
    let segments: Vec<&str> = raw.split('/').collect();
    for segment in &segments {
        let base = segment.split('.').next().unwrap_or("").to_ascii_uppercase();
        if segment.is_empty()
            || *segment == "."
            || *segment == ".."
            || RESERVED.contains(&base.as_str())
            || segment.chars().any(char::is_control)
        {
            return Err(format!("更新目标路径包含非法段：{raw}"));
        }
        rel.push(segment);
    }
    if !rel.components().all(|c| matches!(c, Component::Normal(_))) {
        return Err(format!("更新目标路径不安全：{raw}"));
    }
    let allowed = raw == "Zaiji.exe"
        || (segments.len() >= 2 && matches!(segments[0], "readers" | "pet-models"));
    if !allowed {
        return Err(format!("更新目标路径不在允许的应用文件白名单内：{raw}"));
    }
    Ok(rel)
}

/// 解析并深度校验已验签的更新清单 JSON 载荷。
pub(crate) fn parse_and_validate_manifest(payload: &str) -> Result<UpdateManifest, String> {
    let mut manifest: UpdateManifest =
        serde_json::from_str(payload).map_err(|e| format!("更新清单 JSON 解析失败：{e}"))?;
    if let Some(kind) = manifest.kind.as_deref()
        && kind != "zaiji-app-update"
    {
        return Err(format!("更新清单类型标识不匹配：{kind}"));
    }
    if manifest.schema_version != 1 {
        return Err(format!("不支持的更新清单版本：{}", manifest.schema_version));
    }
    Version::parse(manifest.version.trim()).map_err(|_| "更新清单版本号不符合 SemVer 规范。")?;
    manifest.version = manifest.version.trim().to_owned();
    manifest.release_tag = validate_safe_token(&manifest.release_tag, "Release 标签")?;
    manifest.full_installer.asset_file =
        validate_safe_token(&manifest.full_installer.asset_file, "完整安装包文件名")?;
    if !(1..=MAX_FULL_INSTALLER_BYTES).contains(&manifest.full_installer.size_bytes) {
        return Err("完整安装包声明体积无效或超出安全上限。".into());
    }
    manifest.full_installer.sha256 = normalize_sha256(&manifest.full_installer.sha256)
        .map_err(|_| "完整安装包 SHA-256 哈希无效。".to_owned())?;
    for delta in &mut manifest.deltas {
        delta.asset_file = validate_safe_token(&delta.asset_file, "增量包文件名")?;
        if !(1..=MAX_DELTA_DOWNLOAD_BYTES).contains(&delta.size_bytes) {
            return Err("增量补丁包声明体积无效或超出安全上限。".into());
        }
        delta.base_exe_sha256 = normalize_sha256(&delta.base_exe_sha256)
            .map_err(|_| "增量包基准主程序 SHA-256 无效。".to_owned())?;
        delta.sha256 =
            normalize_sha256(&delta.sha256).map_err(|_| "增量包 SHA-256 无效。".to_owned())?;
        if delta.files.is_empty() || delta.files.len() > 256 {
            return Err("增量包文件操作清单为空或超出上限。".into());
        }
        let mut seen_paths = HashSet::with_capacity(delta.files.len());
        for op in &mut delta.files {
            validate_install_rel_path(&op.path)?;
            if !seen_paths.insert(op.path.to_ascii_lowercase()) {
                return Err(format!("增量包存在重复的目标路径：{}", op.path));
            }
            if let Some(base) = op.base_sha256.as_deref() {
                op.base_sha256 = Some(normalize_sha256(base).map_err(|_| "增量基准哈希无效。")?);
            }
            if let Some(target) = op.target_sha256.as_deref() {
                op.target_sha256 =
                    Some(normalize_sha256(target).map_err(|_| "增量目标哈希无效。")?);
            }
            match op.op {
                DeltaOpKind::Patch => {
                    if op.base_sha256.is_none()
                        || op.target_sha256.is_none()
                        || op.patch_entry.as_deref().unwrap_or("").is_empty()
                    {
                        return Err(format!("增量补丁项缺少必要字段：{}", op.path));
                    }
                }
                DeltaOpKind::Replace => {
                    if op.target_sha256.is_none()
                        || op.patch_entry.as_deref().unwrap_or("").is_empty()
                    {
                        return Err(format!("增量替换项缺少必要字段：{}", op.path));
                    }
                }
                DeltaOpKind::Delete => {}
            }
        }
    }
    Ok(manifest)
}
