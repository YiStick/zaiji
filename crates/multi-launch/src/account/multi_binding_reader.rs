// 专用绑定监听每次只读取角色身份，独立请求编号防止误用旧结果（支持取消信号即时中断子进程）。
use crate::{
    multi_account_environment::private_directory_labeled,
    multi_account_process::AccountProcess,
    multi_account_store::AccountRole,
    multi_binding_watch::CancelSignal,
    runtime::{BindingReaderLocator, BindingReaderPaths},
    storage::reparse_guard::is_forbidden_reparse,
};
use std::{
    fs,
    io::{ErrorKind, Read},
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

/// 单次身份探测请求与临时结果文件清理守卫，消费后自动移除，杜绝磁盘残留。
struct RequestFileCleanup {
    request_path: PathBuf,
    result_path: PathBuf,
}

impl Drop for RequestFileCleanup {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.request_path);
        let _ = fs::remove_file(&self.result_path);
    }
}

/// 校验交换文件（若已存在）为非受禁重解析点的普通文件，阻断符号链接覆写或结果投毒。
fn ensure_safe_exchange_slot(path: &Path) -> Result<(), String> {
    match fs::symlink_metadata(path) {
        Ok(meta) if meta.is_file() && !is_forbidden_reparse(path, &meta) => Ok(()),
        Ok(_) => Err("后台身份读取交换文件属性异常，已拒绝读写。".into()),
        Err(err) if err.kind() == ErrorKind::NotFound => Ok(()),
        Err(err) => Err(format!("无法核验身份读取交换文件：{err}")),
    }
}

// 等待游戏初始化时返回空角色；取消信号触发时立即回收子进程并提前退出（强制传递目标进程三元组防 PID 复用）。
pub(crate) fn read(
    target: &AccountProcess,
    locator: &dyn BindingReaderLocator,
    cancel: &CancelSignal,
) -> Result<Option<AccountRole>, String> {
    if cancel.is_cancelled() {
        return Ok(None);
    }
    let pid = target.pid;
    let BindingReaderPaths {
        root,
        launcher,
        identity_agent: agent,
    } = locator.resolve()?;
    if !launcher.is_file() || !agent.is_file() {
        return Err("后台账号识别组件缺失，请更新客户端组件。".into());
    }
    private_directory_labeled(&root, "身份读取交换目录")?;
    // 复用固定单槽锁文件串行化身份读取，杜绝按 PID 无限残留历史 .lock 文件。
    let lock = fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(root.join("identity-reader.lock"))
        .map_err(|error| error.to_string())?;
    if lock.try_lock().is_err() {
        return Ok(None);
    }
    let request = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| error.to_string())?
        .as_nanos()
        .to_string();
    let request_path = root.join(format!("identity-request-{pid}.json"));
    let result_path = root.join(format!("identity-result-{pid}.json"));
    ensure_safe_exchange_slot(&request_path)?;
    ensure_safe_exchange_slot(&result_path)?;
    let _ = fs::remove_file(&result_path);
    let _cleanup = RequestFileCleanup {
        request_path: request_path.clone(),
        result_path: result_path.clone(),
    };
    let payload = serde_json::to_vec(&serde_json::json!({"request": request}))
        .map_err(|error| format!("无法序列化身份读取请求：{error}"))?;
    fs::write(&request_path, payload).map_err(|error| format!("无法准备身份读取：{error}"))?;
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
    let stderr_handle = child.stderr.take().map(|stderr| {
        std::thread::spawn(move || {
            let mut buf = Vec::new();
            let _ = stderr.take(65_536).read_to_end(&mut buf);
            buf
        })
    });
    let deadline = Instant::now() + Duration::from_secs(35);
    let status = loop {
        if cancel.is_cancelled() {
            let _ = child.kill();
            let _ = child.wait();
            drop(stderr_handle);
            return Ok(None);
        }
        if let Some(status) = child.try_wait().map_err(|error| error.to_string())? {
            break status;
        }
        if Instant::now() >= deadline {
            let _ = child.kill();
            let _ = child.wait();
            drop(stderr_handle);
            return Err("后台身份读取超时，请关闭绑定窗口后重试。".into());
        }
        if cancel.wait_for(Duration::from_millis(100)) {
            let _ = child.kill();
            let _ = child.wait();
            drop(stderr_handle);
            return Ok(None);
        }
    };
    let stderr_bytes = stderr_handle
        .and_then(|handle| handle.join().ok())
        .unwrap_or_default();
    if !status.success() {
        let error = String::from_utf8_lossy(&stderr_bytes);
        if is_transient(error.trim()) {
            return Ok(None);
        }
        return Err(format!("后台账号识别未完成：{}", error.trim()));
    }
    let result_meta = fs::symlink_metadata(&result_path).map_err(|error| error.to_string())?;
    if !result_meta.is_file()
        || is_forbidden_reparse(&result_path, &result_meta)
        || result_meta.len() > 16384
    {
        return Err("账号身份读取结果异常。".into());
    }
    let value: serde_json::Value =
        serde_json::from_slice(&fs::read(&result_path).map_err(|error| error.to_string())?)
            .map_err(|error| error.to_string())?;
    parse(pid, &request, &value)
}

// 模块列表变化和 Python 尚未就绪属于启动暂态，下轮继续监听；权限等错误仍明确报告。
pub(crate) fn is_transient(error: &str) -> bool {
    error.contains("(os error 24)")
        || error.contains("(os error 299)")
        || error.ends_with("错误码 3")
}

// 请求、进程和字段全部有效时才返回身份，并净化角色昵称中的控制字符防止污染档案。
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
    let mut role: AccountRole =
        serde_json::from_value(value["role"].clone()).map_err(|_| "后台读取的角色身份不完整。")?;
    let clean_name: String = role.name.chars().filter(|ch| !ch.is_control()).collect();
    let clean_name = clean_name.trim().to_owned();
    if clean_name.is_empty() || role.server_id == 0 || role.short_id == 0 {
        return Err("后台读取的角色身份无效。".into());
    }
    role.name = clean_name;
    Ok(Some(role))
}
