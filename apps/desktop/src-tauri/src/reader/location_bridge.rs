// 虚拟定位桥接：单槽无共享删除互斥锁、独占创建请求文件、携带进程三重核验运行受锁启动器并即用即焚临时文件。
use crate::{
    launcher_exec::{
        FileCleanupGuard, LauncherWaitOutcome, check_bridge_cooldown, record_bridge_timeout,
        spawn_and_wait_launcher,
    },
    protocol_utils::is_forbidden_file_reparse,
    reader_paths::ReaderPaths,
};
use serde_json::Value;
use std::{
    fs::{self, OpenOptions},
    io::{ErrorKind, Read, Write},
    os::windows::fs::{MetadataExt, OpenOptionsExt},
    path::Path,
    process::Command,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use windows_sys::Win32::Storage::FileSystem::{
    FILE_FLAG_OPEN_REPARSE_POINT, FILE_SHARE_READ, FILE_SHARE_WRITE,
};
use zaiji_multi_launch::AccountProcess;

pub(crate) const LOCATION_BRIDGE_LOCK_FILE: &str = "location-bridge.lock";
const RESULT_LIMIT: u64 = 16_384;
const LAUNCH_TIMEOUT: Duration = Duration::from_secs(50);

fn ensure_safe_exchange_slot(path: &Path, label: &str) -> Result<(), String> {
    match fs::symlink_metadata(path) {
        Ok(meta) if meta.is_file() && !is_forbidden_file_reparse(path, &meta) => Ok(()),
        Ok(_) => Err(format!("{label}路径属性异常，已拒绝执行。")),
        Err(err) if err.kind() == ErrorKind::NotFound => Ok(()),
        Err(err) => Err(format!("无法核验{label}状态：{err}")),
    }
}

pub(crate) fn clear_exchange_slot(path: &Path, label: &str) -> Result<(), String> {
    ensure_safe_exchange_slot(path, label)?;
    if let Ok(meta) = fs::symlink_metadata(path) {
        crate::win_security::clear_node_readonly_by_handle(path, meta.file_attributes());
    }
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(err) if err.kind() == ErrorKind::NotFound => Ok(()),
        Err(err) => Err(format!("无法清理旧{label}（可能被外部占用）：{err}")),
    }
}

/// 执行单次虚拟定位桥接调用；单槽文件锁显式禁用 `FILE_SHARE_DELETE`，请求与结果文件在锁内前置强验并自动清理。
pub(crate) fn execute(
    pid: u32,
    mut payload: Value,
    process: &AccountProcess,
) -> Result<Value, String> {
    check_bridge_cooldown(process)?;
    let paths = ReaderPaths::current()?;
    if !paths.launcher.is_file() || !paths.location_agent.is_file() {
        return Err("虚拟定位组件缺失，请更新客户端组件。".into());
    }
    let lock_path = paths.root.join(LOCATION_BRIDGE_LOCK_FILE);
    ensure_safe_exchange_slot(&lock_path, "虚拟定位锁文件")?;
    // 文件互斥锁最先声明（最后释放），显式禁止 FILE_SHARE_DELETE 防并发摘链失效。
    let lock = OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .share_mode(FILE_SHARE_READ | FILE_SHARE_WRITE)
        .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
        .open(&lock_path)
        .map_err(|error| error.to_string())?;
    if lock.try_lock().is_err() {
        return Err("上一次定位操作仍在进行，请稍候完成后再试。".into());
    }
    let request = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| error.to_string())?
        .as_nanos()
        .to_string();
    payload["request"] = Value::String(request.clone());
    let request_path = paths.root.join(format!("location-request-{pid}.json"));
    let result_path = paths.root.join(format!("location-result-{pid}.json"));
    clear_exchange_slot(&request_path, "定位请求交换文件")?;
    clear_exchange_slot(&result_path, "定位结果交换文件")?;
    let _cleanup_guard = FileCleanupGuard(vec![request_path.clone(), result_path.clone()]);
    let payload_bytes = serde_json::to_vec(&payload).map_err(|error| error.to_string())?;
    OpenOptions::new()
        .write(true)
        .create_new(true)
        .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
        .open(&request_path)
        .and_then(|mut file| file.write_all(&payload_bytes))
        .map_err(|error| format!("无法准备定位请求：{error}"))?;
    let _launcher_lock = ReaderPaths::lock_verified_launcher(&paths.launcher)?;
    let mut cmd = Command::new(&paths.launcher);
    cmd.arg(pid.to_string())
        .arg(&paths.location_agent)
        .arg("--data-dir")
        .arg(&paths.root)
        .arg("--expected-created")
        .arg(process.created.to_string())
        .arg("--expected-image")
        .arg(&process.image);
    let outcome = match spawn_and_wait_launcher(&mut cmd, LAUNCH_TIMEOUT)? {
        LauncherWaitOutcome::TimedOut { .. } => {
            record_bridge_timeout(process);
            Err("定位操作超时，请确认游戏窗口响应后重试。".into())
        }
        LauncherWaitOutcome::Exited { status, stderr } => {
            if !status.success() {
                let error = String::from_utf8_lossy(&stderr);
                return Err(launcher_error(error.trim()));
            }
            let result_file = OpenOptions::new()
                .read(true)
                .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
                .open(&result_path)
                .map_err(|error| error.to_string())?;
            let meta = result_file.metadata().map_err(|error| error.to_string())?;
            if is_forbidden_file_reparse(&result_path, &meta) || !meta.is_file() {
                return Err("定位结果文件不是普通实体文件。".into());
            }
            if meta.len() > RESULT_LIMIT {
                return Err("定位结果异常。".into());
            }
            let mut result_bytes = Vec::with_capacity(meta.len() as usize);
            result_file
                .take(RESULT_LIMIT + 1)
                .read_to_end(&mut result_bytes)
                .map_err(|error| error.to_string())?;
            if result_bytes.len() as u64 > RESULT_LIMIT {
                return Err("定位结果异常。".into());
            }
            check_result(pid, &request, &result_bytes)
        }
    };
    drop(paths);
    outcome
}

/// 将启动器错误转换为面向用户的说明；未知错误保留原文便于排查。
pub(crate) fn launcher_error(error: &str) -> String {
    if error.ends_with("错误码 3") {
        return "游戏尚未完成初始化，请进入游戏后重试。".into();
    }
    format!("定位组件未完成：{error}")
}

/// 结果必须是对象，且 `pid` 与请求编号都属于本次操作。
pub(crate) fn check_result(pid: u32, request: &str, bytes: &[u8]) -> Result<Value, String> {
    let value: Value = serde_json::from_slice(bytes).map_err(|error| error.to_string())?;
    if value["pid"].as_u64() != Some(u64::from(pid)) || value["request"].as_str() != Some(request) {
        return Err("定位结果不属于本次请求。".into());
    }
    if value["status"].as_str().is_none() {
        return Err("定位结果缺少状态。".into());
    }
    Ok(value)
}
