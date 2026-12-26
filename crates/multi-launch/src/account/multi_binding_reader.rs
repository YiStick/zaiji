// 专用绑定监听每次只读取角色身份，独立请求编号防止误用旧结果。
use crate::{
    multi_account_process::AccountProcess,
    multi_account_store::AccountRole,
    runtime::{BindingReaderLocator, BindingReaderPaths},
};
use std::{
    fs,
    io::Read,
    os::windows::process::CommandExt,
    process::{Command, Stdio},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

// 等待游戏初始化时返回空角色；读取器本身异常时返回明确错误（强制传递目标进程三元组防 PID 复用）。
pub fn read(
    target: &AccountProcess,
    locator: &dyn BindingReaderLocator,
) -> Result<Option<AccountRole>, String> {
    let pid = target.pid;
    // root 为请求结果目录，launcher 为共用启动器，agent 只读取角色身份。
    let BindingReaderPaths {
        root,
        launcher,
        identity_agent: agent,
    } = locator.resolve()?;
    if !launcher.is_file() || !agent.is_file() {
        return Err("后台账号识别组件缺失，请更新客户端组件。".into());
    }
    // 同一 PID 的跨客户端探测串行执行，避免请求文件被并行覆盖。
    let lock = fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(root.join(format!("identity-{pid}.lock")))
        .map_err(|error| error.to_string())?;
    if lock.try_lock().is_err() {
        return Ok(None);
    }
    // request 为本次探测的唯一编号，结果必须同时匹配该编号和 pid。
    let request = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| error.to_string())?
        .as_nanos()
        .to_string();
    let payload = serde_json::to_vec(&serde_json::json!({"request": request}))
        .map_err(|error| format!("无法序列化身份读取请求：{error}"))?;
    fs::write(root.join(format!("identity-request-{pid}.json")), payload)
        .map_err(|error| format!("无法准备身份读取：{error}"))?;
    // 客户端已有管理员权限，隐藏运行继承权限的启动器，不弹控制台或反复请求 UAC。
    let mut child = Command::new(launcher)
        .arg(pid.to_string())
        .arg(agent)
        .arg("--data-dir")
        .arg(&root)
        .arg("--expected-created")
        .arg(target.created.to_string())
        .arg("--expected-image")
        .arg(&target.image)
        .creation_flags(0x08000000)
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|error| format!("无法启动身份读取：{error}"))?;
    // 并发排空 stderr 管道（上限 64 KiB），防止子进程输出超过 Windows 匿名管道缓冲导致死锁。
    let stderr_handle = child.stderr.take().map(|stderr| {
        std::thread::spawn(move || {
            let mut buf = Vec::new();
            let _ = stderr.take(65_536).read_to_end(&mut buf);
            buf
        })
    });
    // deadline 限制启动器等待时间，不将仍在初始化的游戏当作已登录。
    let deadline = Instant::now() + Duration::from_secs(35);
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
            return Err("后台身份读取超时，请关闭绑定窗口后重试。".into());
        }
        std::thread::sleep(Duration::from_millis(100));
    };
    let stderr_bytes = stderr_handle
        .and_then(|handle| handle.join().ok())
        .unwrap_or_default();
    if !status.success() {
        // error 为本次启动器的原始错误；权限等非暂态失败继续向界面报告。
        let error = String::from_utf8_lossy(&stderr_bytes);
        if is_transient(error.trim()) {
            return Ok(None);
        }
        return Err(format!("后台账号识别未完成：{}", error.trim()));
    }
    // path 为当前进程的身份结果文件，解析前限制体积，随后再核对请求归属。
    let path = root.join(format!("identity-result-{pid}.json"));
    if fs::metadata(&path)
        .map_err(|error| error.to_string())?
        .len()
        > 16384
    {
        return Err("账号身份读取结果异常。".into());
    }
    // value 仍是未校验的 JSON，只有 parse 通过后才能用作账号身份。
    let value: serde_json::Value =
        serde_json::from_slice(&fs::read(path).map_err(|error| error.to_string())?)
            .map_err(|error| error.to_string())?;
    parse(pid, &request, &value)
}

// 模块列表变化和 Python 尚未就绪属于启动暂态，下轮继续监听；权限等错误仍明确报告。
pub(crate) fn is_transient(error: &str) -> bool {
    error.contains("(os error 24)")
        || error.contains("(os error 299)")
        || error.ends_with("错误码 3")
}

// 请求、进程和字段全部有效时才返回身份，不从窗口标题推测登录状态。
pub(crate) fn parse(
    pid: u32,
    request: &str,
    value: &serde_json::Value,
) -> Result<Option<AccountRole>, String> {
    if value["pid"].as_u64() != Some(u64::from(pid)) || value["request"].as_str() != Some(request) {
        return Err("身份读取结果不属于本次绑定请求。".into());
    }
    if value["ready"].as_bool() != Some(true) {
        return Ok(None);
    }
    // role 来自本次真实读取；不依据窗口名或旧账号快照补齐未知身份。
    let role: AccountRole =
        serde_json::from_value(value["role"].clone()).map_err(|_| "后台读取的角色身份不完整。")?;
    if role.name.trim().is_empty() || role.server_id == 0 || role.short_id == 0 {
        return Err("后台读取的角色身份无效。".into());
    }
    Ok(Some(role))
}
