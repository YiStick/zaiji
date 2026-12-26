// 虚拟定位桥接：写入请求文件、携带进程三重核验运行共用启动器、超时熔断并即用即焚临时文件。
use crate::{
    launcher_exec::{
        FileCleanupGuard, LauncherWaitOutcome, check_bridge_cooldown, record_bridge_timeout,
        spawn_and_wait_launcher,
    },
    reader_paths::ReaderPaths,
};
use serde_json::Value;
use std::{
    fs,
    process::Command,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use zaiji_multi_launch::AccountProcess;

const RESULT_LIMIT: u64 = 16_384;
const LAUNCH_TIMEOUT: Duration = Duration::from_secs(50);

/// 执行单次虚拟定位桥接调用；请求与结果临时文件在持文件锁期间自动清理。
pub(crate) fn execute(
    pid: u32,
    mut payload: Value,
    process: &AccountProcess,
) -> Result<Value, String> {
    check_bridge_cooldown(process)?;
    let ReaderPaths {
        root,
        launcher,
        location_agent: agent,
        ..
    } = ReaderPaths::current()?;
    if !launcher.is_file() || !agent.is_file() {
        return Err("虚拟定位组件缺失，请更新客户端组件。".into());
    }
    // 文件互斥锁最先声明（最后释放），确保 _cleanup_guard 在锁保护下安全清理请求与结果文件。
    let lock = fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(root.join(format!("location-{pid}.lock")))
        .map_err(|error| error.to_string())?;
    if lock.try_lock().is_err() {
        return Err("该窗口上一次定位操作仍在进行。".into());
    }
    let request = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| error.to_string())?
        .as_nanos()
        .to_string();
    payload["request"] = Value::String(request.clone());
    let request_path = root.join(format!("location-request-{pid}.json"));
    let result_path = root.join(format!("location-result-{pid}.json"));
    let _ = fs::remove_file(&result_path);
    let _cleanup_guard = FileCleanupGuard(vec![request_path.clone(), result_path.clone()]);
    fs::write(
        &request_path,
        serde_json::to_vec(&payload).map_err(|error| error.to_string())?,
    )
    .map_err(|error| format!("无法准备定位请求：{error}"))?;
    let mut cmd = Command::new(launcher);
    cmd.arg(pid.to_string())
        .arg(agent)
        .arg("--data-dir")
        .arg(&root)
        .arg("--expected-created")
        .arg(process.created.to_string())
        .arg("--expected-image")
        .arg(&process.image);
    match spawn_and_wait_launcher(&mut cmd, LAUNCH_TIMEOUT)? {
        LauncherWaitOutcome::TimedOut { .. } => {
            record_bridge_timeout(process);
            Err("定位操作超时，请确认游戏窗口响应后重试。".into())
        }
        LauncherWaitOutcome::Exited { status, stderr } => {
            if !status.success() {
                let error = String::from_utf8_lossy(&stderr);
                return Err(launcher_error(error.trim()));
            }
            let size = fs::metadata(&result_path)
                .map_err(|error| error.to_string())?
                .len();
            if size > RESULT_LIMIT {
                return Err("定位结果异常。".into());
            }
            check_result(
                pid,
                &request,
                &fs::read(&result_path).map_err(|error| error.to_string())?,
            )
        }
    }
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
