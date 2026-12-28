//! 完整 NSIS 安全安装包回退下载、独占读锁 SHA-256 与 PE 头核验及 `/UPDATE` 覆盖拉起流程。

use super::{
    download::download_asset_to_file,
    download_guard::{UpdateGuard, UpdateProgress, emit_update_progress},
    manifest::{ApplyUpdateResult, UpdateManifest, build_release_asset_url},
    manifest_validate::MAX_FULL_INSTALLER_BYTES,
};
use crate::protocol_utils::is_symlink_or_reparse;
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File, OpenOptions},
    io::{Read, Seek, SeekFrom},
    os::windows::fs::OpenOptionsExt,
    path::Path,
    process::Command,
};
use tauri::{AppHandle, ipc::Channel};

const FILE_SHARE_READ_ONLY: u32 = 0x0000_0001;

/// 以仅允许并发只读（禁止任何进程写入、重命名或删除）的内核锁句柄打开安装包，并在同一句柄上核验 PE 头与 SHA-256。
pub(crate) fn open_and_verify_locked_installer(
    installer_path: &Path,
    expected_sha256: &str,
) -> Result<File, String> {
    let link_meta =
        fs::symlink_metadata(installer_path).map_err(|e| format!("无法读取安装包属性：{e}"))?;
    if !link_meta.is_file() || is_symlink_or_reparse(&link_meta) {
        return Err("安装包路径不是普通实体文件，拒绝执行。".into());
    }
    let mut locked = OpenOptions::new()
        .read(true)
        .share_mode(FILE_SHARE_READ_ONLY)
        .open(installer_path)
        .map_err(|e| format!("无法以防篡改只读锁打开安装包：{e}"))?;
    let mut magic = [0_u8; 2];
    locked
        .read_exact(&mut magic)
        .map_err(|e| format!("无法读取安装包头部：{e}"))?;
    if &magic != b"MZ" {
        return Err("下载的安装包不是有效的 Windows 可执行文件。".into());
    }
    locked
        .seek(SeekFrom::Start(0))
        .map_err(|e| format!("重置安装包校验游标失败：{e}"))?;
    let mut hasher = Sha256::new();
    let mut buf = [0_u8; 64 * 1024];
    loop {
        let n = locked
            .read(&mut buf)
            .map_err(|e| format!("读取安装包字节失败：{e}"))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    let actual_sha = format!("{:x}", hasher.finalize());
    if !actual_sha.eq_ignore_ascii_case(expected_sha256) {
        return Err("完整安装包 SHA-256 校验失败，已拒绝运行。".into());
    }
    Ok(locked)
}

/// 下载并锁句柄校验完整 NSIS 安装包，随后以 `/UPDATE` 保留数据覆盖模式拉起安装器并优雅退出当前实例。
pub(crate) async fn run_full_installer_flow(
    app: &AppHandle,
    manifest: &UpdateManifest,
    work_dir: &Path,
    mirror_prefix: Option<&str>,
    guard: &UpdateGuard,
    on_event: &Channel<UpdateProgress>,
) -> Result<ApplyUpdateResult, String> {
    let full = &manifest.full_installer;
    if !(1..=MAX_FULL_INSTALLER_BYTES).contains(&full.size_bytes) {
        return Err("完整安装包声明体积无效或超出安全上限。".into());
    }
    let url = build_release_asset_url(&manifest.release_tag, &full.asset_file, mirror_prefix)?;
    let installer_path = work_dir.join(&full.asset_file);
    let downloaded = download_asset_to_file(
        &url,
        &installer_path,
        full.size_bytes,
        "full",
        guard,
        on_event,
    )
    .await?;
    if downloaded != full.size_bytes {
        let _ = fs::remove_file(&installer_path);
        return Err("完整安装包实际下载体积与签名清单不一致。".into());
    }
    guard.ensure_not_cancelled()?;
    emit_update_progress(
        on_event,
        "verifying",
        "full",
        downloaded,
        Some(downloaded),
        "正在锁定并校验完整安装包 SHA-256…",
    );
    let check_path = installer_path.clone();
    let expected_sha = full.sha256.clone();
    let locked_installer = tauri::async_runtime::spawn_blocking(move || {
        open_and_verify_locked_installer(&check_path, &expected_sha)
    })
    .await
    .map_err(|e| format!("完整包校验中止：{e}"))??;
    guard.try_enter_commit()?;
    emit_update_progress(
        on_event,
        "applying",
        "full",
        downloaded,
        Some(downloaded),
        "正在启动保留数据覆盖安装程序…",
    );
    let spawn_res = Command::new(&installer_path)
        .current_dir(work_dir)
        .args(["/UPDATE", "/P", "/R"])
        .spawn();
    drop(locked_installer);
    spawn_res.map_err(|e| format!("无法启动安装程序：{e}"))?;
    let app_handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(600));
        let main_app = app_handle.clone();
        if app_handle
            .run_on_main_thread(move || crate::app_windows::exit_application(&main_app))
            .is_err()
        {
            app_handle.exit(0);
        }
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
