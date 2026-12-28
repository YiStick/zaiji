//! 增量更新核心调度：安装环境识别、CSPRNG 不可预测受锁工作目录创建、增量基准匹配与补丁应用。

use super::{
    apply::{extract_delta_zip_safe, prepare_delta_outputs, verify_local_delta_bases},
    download::download_asset_to_file,
    download_guard::{UpdateGuard, UpdateProgress, emit_update_progress},
    install_swap::{commit_install_dir_swap, probe_install_dir_writable},
    manifest::{DeltaPackage, UpdateManifest, build_release_asset_url},
    manifest_validate::MAX_DELTA_DOWNLOAD_BYTES,
};
use crate::{
    pet_model_archive::{hex_lower, sha256_file},
    win_security::{ensure_admin_locked_dir, ensure_admin_locked_dir_pinned},
};
#[rustfmt::skip]
use std::{ffi::c_void, fs, path::{Path, PathBuf}, ptr, time::{SystemTime, UNIX_EPOCH}};
use tauri::{AppHandle, Manager, ipc::Channel};

const BCRYPT_USE_SYSTEM_PREFERRED_RNG: u32 = 0x0000_0002;

// SAFETY: 绑定 Windows 官方 bcrypt.dll 导出的 BCryptGenRandom，ABI 与参数签名同 Windows SDK bcrypt.h 严格一致。
#[link(name = "bcrypt")]
unsafe extern "system" {
    fn BCryptGenRandom(alg: *mut c_void, buf: *mut u8, len: u32, flags: u32) -> i32;
}

/// 生成 128 位操作系统密码学安全随机十六进制令牌，杜绝单次更新工作目录名被预先猜测抢建。
pub(super) fn generate_job_nonce_hex() -> Result<String, String> {
    let mut entropy = [0_u8; 16];
    // SAFETY: `alg` 传空结合 `BCRYPT_USE_SYSTEM_PREFERRED_RNG` 使用系统首选 CSPRNG 填充栈上 16 字节可写缓冲。
    let status = unsafe {
        BCryptGenRandom(
            ptr::null_mut(),
            entropy.as_mut_ptr(),
            entropy.len() as u32,
            BCRYPT_USE_SYSTEM_PREFERRED_RNG,
        )
    };
    if status != 0 {
        return Err(format!(
            "无法生成更新暂存目录安全随机数（NTSTATUS 0x{status:08x}）。"
        ));
    }
    Ok(hex_lower(&entropy))
}

/// 定位当前运行主程序及其安装目录，并判断是否处于开发态调试目录。
pub(crate) fn current_install_context() -> Result<(PathBuf, PathBuf, bool), String> {
    let exe = std::env::current_exe().map_err(|e| format!("无法定位当前主程序路径：{e}"))?;
    let dir = exe
        .parent()
        .ok_or("无法解析主程序所在安装目录。")?
        .to_path_buf();
    let norm = dir
        .to_string_lossy()
        .replace('\\', "/")
        .to_ascii_lowercase();
    let is_dev = norm.contains("/target/debug") || norm.contains("/target/release");
    Ok((exe, dir, is_dev))
}

/// 在指定本地应用数据根下锁定 `updater-staging` 并独占创建带 128 位随机熵的 `job-{stamp}-{nonce}` 受保护工作目录。
pub(crate) fn prepare_locked_work_dir_in(
    local_data_dir: &Path,
) -> Result<(PathBuf, PathBuf), String> {
    let staging = local_data_dir.join("updater-staging");
    let _staging_pin = ensure_admin_locked_dir_pinned(&staging, false)
        .map_err(|e| format!("无法创建受保护更新暂存目录：{e}"))?;
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    let nonce = generate_job_nonce_hex()?;
    let work_dir = staging.join(format!("job-{stamp}-{nonce}"));
    fs::create_dir(&work_dir).map_err(|e| format!("无法独占创建更新工作目录：{e}"))?;
    if let Err(e) = ensure_admin_locked_dir(&work_dir, false) {
        let _ = fs::remove_dir(&work_dir);
        return Err(format!("无法锁定更新工作目录安全属性：{e}"));
    }
    Ok((staging, work_dir))
}

/// 在 `%LOCALAPPDATA%\com.zaiji.desktop\updater-staging` 下创建受管理员独占写 DACL 保护的单次更新工作目录。
pub(crate) fn prepare_locked_work_dir(app: &AppHandle) -> Result<(PathBuf, PathBuf), String> {
    let local = app
        .path()
        .app_local_data_dir()
        .map_err(|e| format!("无法定位本地数据目录：{e}"))?;
    prepare_locked_work_dir_in(&local)
}

/// 在已验签清单中为当前安装环境挑选可命中的增量补丁包，否则返回诚实回退原因。
#[rustfmt::skip]
pub(crate) async fn select_matching_delta(
    manifest: &UpdateManifest,
    exe_path: &Path,
    install_dir: &Path,
    is_dev: bool,
) -> (Option<DeltaPackage>, Option<String>) {
    if is_dev {
        return (None, Some("当前为开发构建目录，增量原地替换仅对已安装版本生效。".into()));
    }
    if manifest.deltas.is_empty() {
        return (None, Some("该版本未提供增量补丁，将自动使用完整安全安装包覆盖升级。".into()));
    }
    if !probe_install_dir_writable(install_dir) {
        return (None, Some("当前安装目录无直接写入权限，将自动使用完整安装包升级。".into()));
    }
    let (exe_owned, dir_owned, deltas) = (exe_path.to_path_buf(), install_dir.to_path_buf(), manifest.deltas.clone());
    let matched = tauri::async_runtime::spawn_blocking(move || -> Result<Option<DeltaPackage>, String> {
        let cur_sha = sha256_file(&exe_owned)?;
        for delta in deltas {
            if verify_local_delta_bases(&dir_owned, &delta, &cur_sha)? { return Ok(Some(delta)); }
        }
        Ok(None)
    }).await;
    match matched {
        Ok(Ok(Some(delta))) => (Some(delta), None),
        Ok(Ok(None)) => (None, Some("当前版本与增量基准不一致（跨版本或文件已变更），将自动回退完整覆盖安装包。".into())),
        Ok(Err(e)) => (None, Some(format!("读取本地基准文件失败（{e}），将回退完整安装包。"))),
        Err(_) => (None, Some("本地基准核验异常，将回退完整安装包。".into())),
    }
}

/// 执行增量补丁下载、SHA-256 核验、安全解压、差分还原与同卷原子替换。
pub(crate) async fn run_delta_flow(
    manifest: &UpdateManifest,
    delta: &DeltaPackage,
    install_dir: &Path,
    work_dir: &Path,
    mirror_prefix: Option<&str>,
    guard: &UpdateGuard,
    on_event: &Channel<UpdateProgress>,
) -> Result<(), String> {
    if !(1..=MAX_DELTA_DOWNLOAD_BYTES).contains(&delta.size_bytes) {
        return Err("增量补丁包声明体积无效或超出安全上限。".into());
    }
    let url = build_release_asset_url(&manifest.release_tag, &delta.asset_file, mirror_prefix)?;
    let zip_path = work_dir.join(&delta.asset_file);
    let downloaded =
        download_asset_to_file(&url, &zip_path, delta.size_bytes, "delta", guard, on_event).await?;
    if downloaded != delta.size_bytes {
        let _ = fs::remove_file(&zip_path);
        return Err("增量补丁包实际下载体积与签名清单不一致。".into());
    }
    guard.ensure_not_cancelled()?;
    emit_update_progress(
        on_event,
        "verifying",
        "delta",
        downloaded,
        Some(downloaded),
        "正在校验增量补丁 SHA-256…",
    );
    let zip_for_sha = zip_path.clone();
    let actual_sha = tauri::async_runtime::spawn_blocking(move || sha256_file(&zip_for_sha))
        .await
        .map_err(|e| format!("增量校验任务中止：{e}"))??;
    if actual_sha != delta.sha256 {
        let _ = fs::remove_file(&zip_path);
        return Err("增量补丁包 SHA-256 校验失败。".into());
    }
    guard.ensure_not_cancelled()?;
    emit_update_progress(
        on_event,
        "patching",
        "delta",
        downloaded,
        Some(downloaded),
        "正在应用二进制差分补丁…",
    );
    let (extract_dir, out_dir) = (work_dir.join("extracted"), work_dir.join("outputs"));
    let (dir_clone, delta_clone) = (install_dir.to_path_buf(), delta.clone());
    let (zip_for_extract, extract_clone, out_clone) =
        (zip_path.clone(), extract_dir.clone(), out_dir.clone());
    tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
        extract_delta_zip_safe(&zip_for_extract, &extract_clone)?;
        prepare_delta_outputs(&dir_clone, &delta_clone, &extract_clone, &out_clone)
    })
    .await
    .map_err(|e| format!("差分还原任务中止：{e}"))??;
    guard.try_enter_commit()?;
    let (dir_swap, delta_swap) = (install_dir.to_path_buf(), delta.clone());
    tauri::async_runtime::spawn_blocking(move || {
        commit_install_dir_swap(&dir_swap, &delta_swap, &out_dir)
    })
    .await
    .map_err(|e| format!("差分应用任务中止：{e}"))??;
    Ok(())
}
