//! 完整 NSIS 安全安装包回退下载、SHA-256 与 PE 头核验及 `/UPDATE` 覆盖拉起流程。

use super::{
    download::download_asset_to_file,
    download_guard::{UpdateGuard, UpdateProgress, emit_update_progress},
    manifest::{ApplyUpdateResult, UpdateManifest, build_release_asset_url},
};
use crate::pet_model_archive::sha256_file;
use std::{fs::File, io::Read, path::Path, process::Command};
use tauri::{AppHandle, ipc::Channel};

const MAX_FULL_INSTALLER_BYTES: u64 = 350 * 1024 * 1024;

/// 下载并校验完整 NSIS 安装包，随后以 `/UPDATE` 保留数据覆盖模式拉起安装器并优雅退出当前实例。
pub(crate) async fn run_full_installer_flow(
    app: &AppHandle,
    manifest: &UpdateManifest,
    work_dir: &Path,
    mirror_prefix: Option<&str>,
    guard: &UpdateGuard,
    on_event: &Channel<UpdateProgress>,
) -> Result<ApplyUpdateResult, String> {
    let full = &manifest.full_installer;
    let url = build_release_asset_url(&manifest.release_tag, &full.asset_file, mirror_prefix)?;
    let installer_path = work_dir.join(&full.asset_file);
    let downloaded = download_asset_to_file(
        &url,
        &installer_path,
        MAX_FULL_INSTALLER_BYTES,
        "full",
        guard,
        on_event,
    )
    .await?;
    emit_update_progress(
        on_event,
        "verifying",
        "full",
        downloaded,
        Some(downloaded),
        "正在校验完整安装包 SHA-256…",
    );
    let check_path = installer_path.clone();
    let actual_sha = tauri::async_runtime::spawn_blocking(move || sha256_file(&check_path))
        .await
        .map_err(|e| format!("完整包校验中止：{e}"))??;
    if actual_sha != full.sha256 {
        return Err("完整安装包 SHA-256 校验失败，已拒绝运行。".into());
    }
    let mut magic = [0_u8; 2];
    File::open(&installer_path)
        .and_then(|mut f| f.read_exact(&mut magic))
        .map_err(|e| format!("无法读取安装包头部：{e}"))?;
    if &magic != b"MZ" {
        return Err("下载的安装包不是有效的 Windows 可执行文件。".into());
    }
    emit_update_progress(
        on_event,
        "applying",
        "full",
        downloaded,
        Some(downloaded),
        "正在启动保留数据覆盖安装程序…",
    );
    Command::new(&installer_path)
        .arg("/UPDATE")
        .spawn()
        .map_err(|e| format!("无法启动安装程序：{e}"))?;
    let app_handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(600));
        crate::app_windows::quit_pingan_pet(app_handle);
    });
    Ok(ApplyUpdateResult {
        applied_mode: "full",
        target_version: manifest.version.clone(),
        needs_restart: false,
        launched_installer: true,
        message:
            "已启动安全覆盖安装程序，客户端将自动退出以完成升级（完整保留用户数据与运行中多开）。"
                .into(),
    })
}
