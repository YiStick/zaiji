//! 应用增量更新 Tauri IPC 命令入口：版本查询、验签检查、下载应用、取消与更新后重启。

use super::{
    download::fetch_manifest_text,
    download_guard::{UpdateProgress, UpdaterState, emit_update_progress},
    full_installer::run_full_installer_flow,
    manifest::{ApplyUpdateResult, UpdateCheckResult, build_latest_manifest_url, is_newer_version},
    runner::{current_install_context, run_delta_flow, select_matching_delta, updater_staging_dir},
    verify::{PublicKeyStatus, configured_public_key, verify_envelope_with_key},
    wait_pid::spawn_relaunch_waiting_self,
    win_registry::sync_uninstall_display_version,
};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, State, ipc::Channel};
use zaiji_multi_launch::storage::safe_remove::safe_remove_tree;

/// 读取当前客户端编译版本号。
#[tauri::command]
pub(crate) fn get_app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

/// 拉取并验签最新更新清单，返回诚实状态与预计采用模式（增量或完整回退）。
#[tauri::command]
pub(crate) async fn check_app_update(
    app: AppHandle,
    mirror_prefix: Option<String>,
) -> Result<UpdateCheckResult, String> {
    let current_version = app.package_info().version.to_string();
    let pubkey = match configured_public_key() {
        PublicKeyStatus::Configured(key) => key,
        PublicKeyStatus::Unconfigured => {
            return Ok(UpdateCheckResult::unconfigured(current_version));
        }
        PublicKeyStatus::Invalid(msg) => return Err(msg),
    };
    let url = build_latest_manifest_url(mirror_prefix.as_deref())?;
    let manifest = verify_envelope_with_key(&fetch_manifest_text(&url).await?, &pubkey)?;
    if !is_newer_version(&current_version, &manifest.version)? {
        return Ok(UpdateCheckResult::up_to_date(current_version, manifest));
    }

    let (exe_path, install_dir, is_dev) = current_install_context()?;
    let (matched_delta, fallback_reason) =
        select_matching_delta(&manifest, &exe_path, &install_dir, is_dev).await;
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
    Ok(UpdateCheckResult {
        status: "available",
        current_version,
        latest_version: Some(manifest.version),
        published_at: Some(manifest.published_at),
        notes: Some(manifest.notes),
        release_tag: Some(manifest.release_tag),
        mode: Some(mode),
        delta_bytes: matched_delta.as_ref().map(|d| d.size_bytes),
        full_bytes: Some(manifest.full_installer.size_bytes),
        fallback_reason,
        can_auto_apply: !is_dev,
        message: None,
    })
}

/// 下载并执行增量差分更新；若命中失败、权限不足或用户指定整包，自动回退完整 NSIS `/UPDATE` 安装。
#[tauri::command]
pub(crate) async fn download_and_apply_update(
    app: AppHandle,
    state: State<'_, UpdaterState>,
    mirror_prefix: Option<String>,
    prefer_full: Option<bool>,
    on_event: Channel<UpdateProgress>,
) -> Result<ApplyUpdateResult, String> {
    let guard = state.try_begin()?;
    let pubkey = match configured_public_key() {
        PublicKeyStatus::Configured(key) => key,
        PublicKeyStatus::Unconfigured => {
            return Err("当前构建未配置发布验签公钥，已拒绝执行远程更新。".into());
        }
        PublicKeyStatus::Invalid(msg) => return Err(msg),
    };
    let current_version = app.package_info().version.to_string();
    let manifest_url = build_latest_manifest_url(mirror_prefix.as_deref())?;
    let manifest = verify_envelope_with_key(&fetch_manifest_text(&manifest_url).await?, &pubkey)?;
    if !is_newer_version(&current_version, &manifest.version)? {
        return Err("当前已是最新版本，无需更新。".into());
    }

    let (exe_path, install_dir, is_dev) = current_install_context()?;
    let staging = updater_staging_dir(&app)?;
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    let work_dir = staging.join(format!("job-{stamp}"));
    crate::win_security::ensure_admin_locked_dir(&work_dir, false)
        .map_err(|e| format!("无法创建受保护更新工作目录：{e}"))?;

    if !prefer_full.unwrap_or(false) {
        let (matched, _) = select_matching_delta(&manifest, &exe_path, &install_dir, is_dev).await;
        if let Some(delta) = matched {
            let delta_res = run_delta_flow(
                &manifest,
                &delta,
                &install_dir,
                &work_dir,
                mirror_prefix.as_deref(),
                &guard,
                &on_event,
            )
            .await;
            match delta_res {
                Ok(()) => {
                    let _ = safe_remove_tree(&work_dir, &staging);
                    sync_uninstall_display_version(&manifest.version);
                    emit_update_progress(
                        &on_event,
                        "done",
                        "delta",
                        delta.size_bytes,
                        Some(delta.size_bytes),
                        "增量更新已就绪，请重启应用生效",
                    );
                    return Ok(ApplyUpdateResult {
                        applied_mode: "delta",
                        target_version: manifest.version,
                        needs_restart: true,
                        launched_installer: false,
                        message: "增量更新已完成校验并写入，请立即重启客户端以启用新版本。".into(),
                    });
                }
                Err(err) if guard.is_cancelled() => {
                    let _ = safe_remove_tree(&work_dir, &staging);
                    return Err(err);
                }
                Err(err) => {
                    guard.reset_commit_phase();
                    if guard.is_cancelled() {
                        let _ = safe_remove_tree(&work_dir, &staging);
                        return Err("已取消更新下载。".into());
                    }
                    crate::diagnostics::backend_log::warn(
                        "ui",
                        &format!("增量更新应用失败，自动回退完整覆盖安装包：{err}"),
                    );
                    emit_update_progress(
                        &on_event,
                        "fallback",
                        "full",
                        0,
                        Some(manifest.full_installer.size_bytes),
                        format!("增量应用未成功（{err}），正在回退完整安全安装包…"),
                    );
                }
            }
        }
    }

    let full_result = run_full_installer_flow(
        &app,
        &manifest,
        &work_dir,
        mirror_prefix.as_deref(),
        &guard,
        &on_event,
    )
    .await;
    if full_result.is_err() {
        let _ = safe_remove_tree(&work_dir, &staging);
    }
    full_result
}

/// 取消当前进行中的更新下载任务。
#[tauri::command]
pub(crate) fn cancel_app_update(state: State<'_, UpdaterState>) -> Result<bool, String> {
    state.cancel()
}

/// 增量更新落盘后拉起新版主程序（携带 `--wait-pid` 等待旧实例释放单实例锁）并优雅退出当前进程。
#[tauri::command]
pub(crate) fn relaunch_after_update(app: AppHandle) -> Result<(), String> {
    let exe_path = std::env::current_exe().map_err(|e| format!("无法定位主程序路径：{e}"))?;
    spawn_relaunch_waiting_self(&exe_path)?;
    let app_handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(250));
        crate::app_windows::quit_pingan_pet(app_handle);
    });
    Ok(())
}
