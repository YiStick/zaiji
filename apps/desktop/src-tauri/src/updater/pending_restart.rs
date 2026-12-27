//! 增量更新落盘后待重启状态识别：防止未重启前二次检查或点击更新误判为基准失配而重下整包。

use super::{
    download_guard::UpdaterState,
    manifest::{ApplyUpdateResult, DeltaOpKind, DeltaPackage, UpdateCheckResult, UpdateManifest},
    manifest_validate::validate_install_rel_path,
};
use crate::pet_model_archive::sha256_file;
use std::path::Path;

/// 核验磁盘安装目录是否已完整应用指定增量包的全部目标文件哈希与删除项。
pub(crate) fn is_delta_already_applied_on_disk(
    install_dir: &Path,
    delta: &DeltaPackage,
    current_exe_sha256: &str,
) -> Result<bool, String> {
    let mut matched_exe_target = false;
    for op in &delta.files {
        let rel = validate_install_rel_path(&op.path)?;
        let target_path = install_dir.join(&rel);
        match op.op {
            DeltaOpKind::Patch | DeltaOpKind::Replace => {
                let Some(expected_sha) = op.target_sha256.as_deref() else {
                    return Ok(false);
                };
                if op.path == "Zaiji.exe" {
                    if current_exe_sha256 != expected_sha {
                        return Ok(false);
                    }
                    matched_exe_target = true;
                } else {
                    if !target_path.is_file() {
                        return Ok(false);
                    }
                    if sha256_file(&target_path)? != expected_sha {
                        return Ok(false);
                    }
                }
            }
            DeltaOpKind::Delete => {
                if target_path.exists() {
                    return Ok(false);
                }
            }
        }
    }
    Ok(matched_exe_target)
}

/// 综合内存态标记与磁盘目标文件 SHA-256 核验，判断目标版本增量更新是否已落盘待重启。
pub(crate) async fn detect_pending_restart(
    state: &UpdaterState,
    manifest: &UpdateManifest,
    exe_path: &Path,
    install_dir: &Path,
    is_dev: bool,
) -> bool {
    if state.is_pending_restart_for(&manifest.version) {
        return true;
    }
    if is_dev || manifest.deltas.is_empty() {
        return false;
    }
    let exe_owned = exe_path.to_path_buf();
    let dir_owned = install_dir.to_path_buf();
    let deltas = manifest.deltas.clone();
    let on_disk = tauri::async_runtime::spawn_blocking(move || -> bool {
        let Ok(cur_sha) = sha256_file(&exe_owned) else {
            return false;
        };
        deltas.iter().any(|delta| {
            is_delta_already_applied_on_disk(&dir_owned, delta, &cur_sha).unwrap_or(false)
        })
    })
    .await
    .unwrap_or(false);
    if on_disk {
        state.record_pending_restart(&manifest.version);
    }
    on_disk
}

/// 构造「增量更新已落盘、仅待重启生效」的检查结果。
pub(crate) fn build_ready_to_restart_check(
    current_version: String,
    manifest: UpdateManifest,
) -> UpdateCheckResult {
    UpdateCheckResult {
        status: "ready-to-restart",
        current_version,
        latest_version: Some(manifest.version),
        published_at: Some(manifest.published_at),
        notes: Some(manifest.notes),
        release_tag: Some(manifest.release_tag),
        mode: Some("delta"),
        delta_bytes: None,
        full_bytes: Some(manifest.full_installer.size_bytes),
        fallback_reason: None,
        can_auto_apply: false,
        message: Some("新版本增量更新已写入完成，请立即重启客户端以启用新版本。".into()),
    }
}

/// 构造「发现可用新版本」检查响应载荷。
pub(crate) fn build_available_check(
    current_version: String,
    manifest: UpdateManifest,
    matched_delta: Option<&DeltaPackage>,
    fallback_reason: Option<String>,
    is_dev: bool,
) -> UpdateCheckResult {
    let mode = if matched_delta.is_some() {
        "delta"
    } else {
        "full"
    };
    crate::diagnostics::backend_log::info(
        "ui",
        &format!(
            "发现可用新版本 {}（当前 {}，模式 {mode}）",
            manifest.version, current_version
        ),
    );
    UpdateCheckResult {
        status: "available",
        current_version,
        latest_version: Some(manifest.version),
        published_at: Some(manifest.published_at),
        notes: Some(manifest.notes),
        release_tag: Some(manifest.release_tag),
        mode: Some(mode),
        delta_bytes: matched_delta.map(|d| d.size_bytes),
        full_bytes: Some(manifest.full_installer.size_bytes),
        fallback_reason,
        can_auto_apply: !is_dev,
        message: None,
    }
}

/// 构造「增量更新已就绪待重启」的幂等执行结果。
pub(crate) fn build_ready_to_restart_apply(target_version: String) -> ApplyUpdateResult {
    ApplyUpdateResult {
        applied_mode: "delta",
        target_version,
        needs_restart: true,
        launched_installer: false,
        message: "增量更新已完成校验并写入，请立即重启客户端以启用新版本。".into(),
    }
}
