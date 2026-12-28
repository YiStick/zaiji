// 桌崽模型 `.staging` 暂存目录清理与标准 UTC ISO-8601 时间戳生成。
use crate::{
    pet_model_archive::directory_size_bytes, pet_model_download_guard::PetDownloadState,
    pet_model_store::staging_root, protocol_utils::is_forbidden_ancestor_reparse,
};
use std::{
    collections::HashSet,
    fs,
    path::Path,
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, State, WebviewWindow};
use zaiji_multi_launch::storage::safe_remove::safe_remove_tree;

/// 生成无外部依赖的标准 UTC ISO-8601 时间戳（YYYY-MM-DDTHH:MM:SSZ）。
pub(crate) fn now_utc_iso() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    let days = (secs / 86_400) as i64;
    let rem = secs % 86_400;
    let hour = rem / 3_600;
    let minute = (rem % 3_600) / 60;
    let second = rem % 60;
    // Howard Hinnant 公历日期换算：由 1970-01-01 起算天数求年/月/日。
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097) as u64;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let mut year = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    if month <= 2 {
        year += 1;
    }
    format!("{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}Z")
}

/// 清理 `.staging` 下未处于活跃下载的残留文件与目录，返回释放的字节数。
pub(crate) fn clear_staging_in(
    staging: &Path,
    active_ids: &HashSet<String>,
) -> Result<u64, String> {
    if !staging.exists() {
        return Ok(0);
    }
    let mut freed = 0_u64;
    let entries = fs::read_dir(staging).map_err(|error| format!("无法读取暂存目录：{error}"))?;
    for entry in entries {
        let entry = entry.map_err(|error| format!("遍历暂存目录失败：{error}"))?;
        let name = entry.file_name();
        let name_str = name.to_string_lossy();
        // 跳过正在下载的模型暂存文件（形如 <model_id>.part / <model_id>.extract-*）。
        let belongs_to_active = active_ids
            .iter()
            .any(|id| name_str.starts_with(&format!("{id}.")));
        if belongs_to_active {
            continue;
        }
        let path = entry.path();
        let meta = match fs::symlink_metadata(&path) {
            Ok(value) => value,
            Err(_) => continue,
        };
        let forbidden = is_forbidden_ancestor_reparse(&path, &meta);
        if forbidden || meta.is_dir() {
            let size = if forbidden {
                0
            } else {
                directory_size_bytes(&path).unwrap_or(0)
            };
            if safe_remove_tree(&path, staging).is_ok() {
                freed = freed.saturating_add(size);
            }
        } else if fs::remove_file(&path).is_ok() {
            freed = freed.saturating_add(meta.len());
        }
    }
    Ok(freed)
}

/// Tauri 命令：在阻塞线程池独占持有清理守卫并清理未在下载中的 `.staging` 残留文件，返回释放字节数。
#[tauri::command]
pub(crate) async fn clear_pet_model_staging(
    window: WebviewWindow,
    app: AppHandle,
    downloads: State<'_, PetDownloadState>,
) -> Result<u64, String> {
    crate::window_acl::require_main_window(&window)?;
    let (clean_guard, active) = downloads.try_begin_staging_clean()?;
    tauri::async_runtime::spawn_blocking(move || {
        let _clean_guard = clean_guard;
        let staging = staging_root(&app)?;
        clear_staging_in(&staging, &active)
    })
    .await
    .map_err(|error| format!("清理模型暂存目录任务中止：{error}"))?
}
