// 虚拟定位桥接：写入请求文件、携带进程三重核验信息隐藏运行共用启动器，并核对结果归属本次请求。
use crate::reader_paths::ReaderPaths;
use serde_json::Value;
use std::{
    fs,
    io::Read,
    os::windows::process::CommandExt,
    process::{Command, Stdio},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use zaiji_multi_launch::AccountProcess;

// 结果文件只含坐标与状态，超过 16 KiB 视为异常，不再解析。
const RESULT_LIMIT: u64 = 16384;
// 启动器含 15 秒加载与 30 秒执行上限，这里略长于身份读取。
const LAUNCH_TIMEOUT: Duration = Duration::from_secs(50);

// pid 为目标游戏进程；payload 为不含请求编号的操作内容；process 用于三重核验目标身份。
pub(crate) fn execute(
    pid: u32,
    mut payload: Value,
    process: &AccountProcess,
) -> Result<Value, String> {
    let ReaderPaths {
        root,
        launcher,
        location_agent: agent,
        ..
    } = ReaderPaths::current()?;
    if !launcher.is_file() || !agent.is_file() {
        return Err("虚拟定位组件缺失，请更新客户端组件。".into());
    }
    // 同一进程的定位操作互斥，防止请求文件被并行覆盖。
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
    // request 为本次操作的唯一编号，结果必须同时匹配该编号和 pid。
    let request = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| error.to_string())?
        .as_nanos()
        .to_string();
    payload["request"] = Value::String(request.clone());
    let result_path = root.join(format!("location-result-{pid}.json"));
    // 先删除旧结果，避免启动器失败时误读上次的结果。
    let _ = fs::remove_file(&result_path);
    fs::write(
        root.join(format!("location-request-{pid}.json")),
        serde_json::to_vec(&payload).map_err(|error| error.to_string())?,
    )
    .map_err(|error| format!("无法准备定位请求：{error}"))?;
    let mut child = Command::new(launcher)
        .arg(pid.to_string())
        .arg(agent)
        .arg("--data-dir")
        .arg(&root)
        .arg("--expected-created")
        .arg(process.created.to_string())
        .arg("--expected-image")
        .arg(&process.image)
        .creation_flags(0x08000000)
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|error| format!("无法启动定位组件：{error}"))?;
    // 并发排空 stderr 管道（上限 64 KiB），防止子进程日志写满匿名管道造成死锁。
    let stderr_handle = child.stderr.take().map(|stderr| {
        std::thread::spawn(move || {
            let mut buf = Vec::new();
            let _ = stderr.take(65_536).read_to_end(&mut buf);
            buf
        })
    });
    let deadline = Instant::now() + LAUNCH_TIMEOUT;
    let status = loop {
        if let Some(status) = child.try_wait().map_err(|error| error.to_string())? {
            break status;
        }
        if Instant::now() >= deadline {
            let _ = child.kill();
            let _ = child.wait();
            if let Some(handle) = stderr_handle {
                let _ = handle.join();
            }
            return Err("定位操作超时，请确认游戏窗口响应后重试。".into());
        }
        std::thread::sleep(Duration::from_millis(100));
    };
    let stderr_bytes = stderr_handle
        .and_then(|handle| handle.join().ok())
        .unwrap_or_default();
    if !status.success() {
        let error = String::from_utf8_lossy(&stderr_bytes);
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

// 将启动器错误转换为面向用户的说明；未知错误保留原文便于排查。
pub(crate) fn launcher_error(error: &str) -> String {
    if error.ends_with("错误码 3") {
        return "游戏尚未完成初始化，请进入游戏后重试。".into();
    }
    format!("定位组件未完成：{error}")
}

// 结果必须是对象，且 pid 与请求编号都属于本次操作，否则不能当作成功或失败依据。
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
