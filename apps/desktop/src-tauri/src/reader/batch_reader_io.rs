//! 批量读取受管理员独占写 DACL 保护的任务目录准备与单进程完成事件组装。

use crate::{
    live_reader::read_result_with_avatar_dir, multi::read_sync_bridge::ReadBindings,
    reader_paths::ReaderPaths,
};
use std::{
    path::{Path, PathBuf},
    time::SystemTime,
};
use tauri::Manager;

/// 位于 `reader-results/batch-jobs` 下的受 DACL 保护批量任务父子目录名称。
pub(crate) const BATCH_JOBS_SUBDIR: &str = "batch-jobs";

/// 在 `reader-results/batch-jobs` 下创建受管理员独占写 NTFS DACL 保护的单次批量读取任务目录。
pub(crate) fn prepare_locked_batch_job_dir(
    results_root: &Path,
    request_id: &str,
) -> Result<(PathBuf, PathBuf), String> {
    let batch_root = results_root.join(BATCH_JOBS_SUBDIR);
    crate::win_security::ensure_admin_locked_dir(&batch_root, false)?;
    let job_dir = batch_root.join(format!("yys-batch-{}", request_id.to_ascii_lowercase()));
    if job_dir.exists() {
        return Err("读取任务标识冲突，请重新发起批量读取".into());
    }
    crate::win_security::ensure_admin_locked_dir(&job_dir, false)?;
    Ok((batch_root, job_dir))
}

/// 解析 `{pid}.done` 状态并组装向前端推送的单实例读取结果事件载荷。
pub(crate) fn build_done_event(
    window: &tauri::Window,
    bindings: &ReadBindings,
    paths: &ReaderPaths,
    req_id: &str,
    pid: u32,
    done_path: &Path,
    before: Option<SystemTime>,
) -> serde_json::Value {
    let status = std::fs::read_to_string(done_path)
        .ok()
        .and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok());
    let res_path = paths.root.join(format!("result-{pid}.json"));
    let result = match status {
        Some(v) if v["ok"].as_bool() == Some(true) => {
            read_result_with_avatar_dir(pid, &res_path, before, Some(&paths.avatars_dir))
        }
        Some(v) => Err(v["error"].as_str().unwrap_or("桥接读取失败").to_string()),
        None => Err("无法解析读取状态".into()),
    };
    match result {
        Ok(data) => {
            let _ = bindings.sync(window.app_handle(), pid, &data);
            serde_json::json!({"requestId":req_id,"pid":pid,"state":"success","data":data})
        }
        Err(err) => serde_json::json!({"requestId":req_id,"pid":pid,"state":"failed","error":err}),
    }
}
