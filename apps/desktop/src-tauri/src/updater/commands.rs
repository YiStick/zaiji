//! 应用增量更新 Tauri IPC 命令入口：版本查询、验签检查、下载应用、取消与更新后重启。

#[rustfmt::skip]
use super::{
    download::fetch_manifest_text, download_guard::{UpdateProgress, UpdaterState, emit_update_progress},
    full_installer::run_full_installer_flow,
    manifest::{ApplyUpdateResult, UpdateCheckResult, build_latest_manifest_url, is_newer_version},
    pending_restart::{build_available_check, build_ready_to_restart_apply, build_ready_to_restart_check, detect_pending_restart},
    runner::{current_install_context, prepare_locked_work_dir, run_delta_flow, select_matching_delta},
    verify::{PublicKeyStatus, configured_public_key, verify_envelope_with_key},
    wait_pid::spawn_relaunch_waiting_self, win_registry::sync_uninstall_display_version,
};
use crate::{protocol_utils::is_forbidden_file_reparse, window_acl::require_main_window};
use std::{fs, path::Path};
use tauri::{AppHandle, State, WebviewWindow, ipc::Channel};
use zaiji_multi_launch::storage::safe_remove::safe_remove_tree;

/// 增量更新回退完整安装包前，在已锁定的 `work_dir` 内先行清理差分压缩包与中间解压产出，释放磁盘空间。
fn clean_delta_temp_artifacts(work_dir: &Path, delta_asset: &str) {
    let _ = safe_remove_tree(&work_dir.join("extracted"), work_dir);
    let _ = safe_remove_tree(&work_dir.join("outputs"), work_dir);
    let zip_path = work_dir.join(delta_asset);
    if fs::symlink_metadata(&zip_path)
        .is_ok_and(|m| m.is_file() && !is_forbidden_file_reparse(&zip_path, &m))
    {
        let _ = fs::remove_file(&zip_path);
    }
}

/// 读取当前客户端编译版本号。
#[tauri::command]
pub(crate) fn get_app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

/// 拉取并验签最新更新清单，返回诚实状态（含已写入待重启态）与预计采用模式。
#[tauri::command]
pub(crate) async fn check_app_update(
    window: WebviewWindow,
    app: AppHandle,
    state: State<'_, UpdaterState>,
    mirror_prefix: Option<String>,
) -> Result<UpdateCheckResult, String> {
    require_main_window(&window)?;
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
    if detect_pending_restart(&state, &manifest, &exe_path, &install_dir, is_dev).await {
        return Ok(build_ready_to_restart_check(current_version, manifest));
    }
    let (matched_delta, fallback_reason) =
        select_matching_delta(&manifest, &exe_path, &install_dir, is_dev).await;
    #[rustfmt::skip]
    return Ok(build_available_check(current_version, manifest, matched_delta.as_ref(), fallback_reason, is_dev));
}

/// 下载并执行增量差分更新；若已落盘待重启则幂等返回，否则失败时自动回退完整 NSIS `/UPDATE` 安装。
#[tauri::command]
pub(crate) async fn download_and_apply_update(
    window: WebviewWindow,
    app: AppHandle,
    state: State<'_, UpdaterState>,
    mirror_prefix: Option<String>,
    prefer_full: Option<bool>,
    on_event: Channel<UpdateProgress>,
) -> Result<ApplyUpdateResult, String> {
    require_main_window(&window)?;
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
    if detect_pending_restart(&state, &manifest, &exe_path, &install_dir, is_dev).await {
        #[rustfmt::skip]
        emit_update_progress(&on_event, "done", "delta", 0, None, "增量更新已就绪，请重启应用生效");
        return Ok(build_ready_to_restart_apply(manifest.version));
    }

    let (staging, work_dir) = prepare_locked_work_dir(&app)?;
    if !prefer_full.unwrap_or(false) {
        let (matched, _) = select_matching_delta(&manifest, &exe_path, &install_dir, is_dev).await;
        if let Some(delta) = matched {
            let res = run_delta_flow(
                &manifest,
                &delta,
                &install_dir,
                &work_dir,
                mirror_prefix.as_deref(),
                &guard,
                &on_event,
            )
            .await;
            match res {
                Ok(()) => {
                    let _ = safe_remove_tree(&work_dir, &staging);
                    state.record_pending_restart(&manifest.version);
                    sync_uninstall_display_version(&manifest.version);
                    emit_update_progress(
                        &on_event,
                        "done",
                        "delta",
                        delta.size_bytes,
                        Some(delta.size_bytes),
                        "增量更新已就绪，请重启应用生效",
                    );
                    return Ok(build_ready_to_restart_apply(manifest.version));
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
                    clean_delta_temp_artifacts(&work_dir, &delta.asset_file);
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
pub(crate) fn cancel_app_update(
    window: WebviewWindow,
    state: State<'_, UpdaterState>,
) -> Result<bool, String> {
    require_main_window(&window)?;
    state.cancel()
}

/// 增量更新落盘后拉起新版主程序（携带 `--wait-pid` 等待旧实例释放单实例锁）并优雅退出当前进程。
#[tauri::command]
pub(crate) fn relaunch_after_update(window: WebviewWindow, app: AppHandle) -> Result<(), String> {
    require_main_window(&window)?;
    let exe_path = std::env::current_exe().map_err(|e| format!("无法定位主程序路径：{e}"))?;
    spawn_relaunch_waiting_self(&exe_path)?;
    let app_handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(250));
        let main_app = app_handle.clone();
        if app_handle
            .run_on_main_thread(move || crate::app_windows::exit_application(&main_app))
            .is_err()
        {
            app_handle.exit(0);
        }
    });
    Ok(())
}
