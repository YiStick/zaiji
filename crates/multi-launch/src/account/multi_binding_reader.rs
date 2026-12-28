// 专用绑定监听每次只读取角色身份，单槽禁共享删除锁 + 目录/启动器保活锁 + 独立请求编号即用即焚（支持取消信号即时中断子进程）。
use crate::{
    multi_account_environment::private_directory_labeled, multi_account_process::AccountProcess,
    multi_account_store::AccountRole, multi_binding_watch::CancelSignal,
    runtime::BindingReaderLocator, storage::reparse_guard::is_forbidden_reparse,
};
use std::{
    fs::{self, OpenOptions},
    io::{ErrorKind, Read, Write},
    mem::size_of,
    os::windows::{
        fs::{MetadataExt, OpenOptionsExt},
        io::AsRawHandle,
        process::CommandExt,
    },
    path::{Path, PathBuf},
    process::{Command, Stdio},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use windows_sys::Win32::Storage::FileSystem::{
    FILE_ATTRIBUTE_NORMAL, FILE_ATTRIBUTE_READONLY, FILE_BASIC_INFO, FILE_WRITE_ATTRIBUTES,
    FileBasicInfo, SetFileInformationByHandle,
};

const OPEN_REPARSE_FLAG: u32 = 0x0020_0000;
const SHARE_READ_WRITE_NO_DELETE: u32 = 0x0000_0001 | 0x0000_0002;
const RESULT_LIMIT: u64 = 16_384;

/// 单次身份探测请求与临时结果文件清理守卫，消费后在单槽文件锁内自动移除。
struct RequestFileCleanup(PathBuf, PathBuf);

impl Drop for RequestFileCleanup {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
        let _ = fs::remove_file(&self.1);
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

/// 预清理旧交换文件：经 `FILE_OPEN_REPARSE_POINT` 句柄剥离只读位后确认删除成功，占锁或异常形态立即 Fail-Closed。
fn clear_exchange_slot(path: &Path) -> Result<(), String> {
    ensure_safe_exchange_slot(path)?;
    #[rustfmt::skip]
    let ro_open = fs::symlink_metadata(path).ok().filter(|m| (m.file_attributes() & FILE_ATTRIBUTE_READONLY) != 0)
        .and_then(|m| OpenOptions::new().access_mode(FILE_WRITE_ATTRIBUTES).custom_flags(OPEN_REPARSE_FLAG).open(path).ok().map(|h| (m.file_attributes(), h)));
    if let Some((attrs, h)) = ro_open {
        let stripped = attrs & !FILE_ATTRIBUTE_READONLY;
        #[rustfmt::skip]
        let basic = FILE_BASIC_INFO { CreationTime: 0, LastAccessTime: 0, LastWriteTime: 0, ChangeTime: 0, FileAttributes: if stripped == 0 { FILE_ATTRIBUTE_NORMAL } else { stripped } };
        // SAFETY: `h` 以 `FILE_OPEN_REPARSE_POINT` 打开普通文件外壳，`FILE_BASIC_INFO` 大小与类型匹配。
        #[rustfmt::skip]
        let _ = unsafe { SetFileInformationByHandle(h.as_raw_handle(), FileBasicInfo, (&raw const basic).cast(), size_of::<FILE_BASIC_INFO>() as u32) };
    }
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(err) if err.kind() == ErrorKind::NotFound => Ok(()),
        Err(err) => Err(format!("无法清理旧身份读取交换文件：{err}")),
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
    let (pid, (paths, _runtime_pin)) = (target.pid, locator.resolve_pinned()?);
    let (root, launcher, agent) = (paths.root, paths.launcher, paths.identity_agent);
    if !launcher.is_file() || !agent.is_file() {
        return Err("后台账号识别组件缺失，请更新客户端组件。".into());
    }
    private_directory_labeled(&root, "身份读取交换目录")?;
    let lock_path = root.join("identity-reader.lock");
    ensure_safe_exchange_slot(&lock_path)?;
    #[rustfmt::skip]
    let lock = OpenOptions::new().create(true).truncate(false).read(true).write(true).share_mode(SHARE_READ_WRITE_NO_DELETE).custom_flags(OPEN_REPARSE_FLAG).open(&lock_path).map_err(|e| e.to_string())?;
    if lock.try_lock().is_err() {
        return Ok(None);
    }
    let request = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_nanos()
        .to_string();
    let request_path = root.join(format!("identity-request-{pid}.json"));
    let result_path = root.join(format!("identity-result-{pid}.json"));
    clear_exchange_slot(&request_path)?;
    clear_exchange_slot(&result_path)?;
    let _cleanup = RequestFileCleanup(request_path.clone(), result_path.clone());
    let payload = serde_json::to_vec(&serde_json::json!({"request": request}))
        .map_err(|e| format!("无法序列化身份读取请求：{e}"))?;
    #[rustfmt::skip]
    OpenOptions::new().write(true).create_new(true).custom_flags(OPEN_REPARSE_FLAG).open(&request_path).and_then(|mut f| f.write_all(&payload)).map_err(|e| format!("无法准备身份读取：{e}"))?;
    let _launcher_lock = locator.lock_launcher(&launcher)?;
    #[rustfmt::skip]
    let mut child = Command::new(&launcher)
        .arg(pid.to_string()).arg(&agent).arg("--data-dir").arg(&root)
        .args(["--expected-created", &target.created.to_string(), "--expected-image", &target.image])
        .creation_flags(0x08000000).stdout(Stdio::null()).stderr(Stdio::piped())
        .spawn().map_err(|e| format!("无法启动身份读取：{e}"))?;
    let stderr_handle = child.stderr.take().map(|stderr| {
        std::thread::spawn(move || {
            let mut buf = Vec::new();
            let _ = stderr.take(65_536).read_to_end(&mut buf);
            buf
        })
    });
    let deadline = Instant::now() + Duration::from_secs(35);
    let stop_child = |c: &mut std::process::Child| {
        let _ = c.kill();
        let _ = c.wait();
    };
    let status = loop {
        if cancel.is_cancelled() {
            stop_child(&mut child);
            return Ok(None);
        }
        if let Some(status) = child.try_wait().map_err(|error| error.to_string())? {
            break status;
        }
        if Instant::now() >= deadline {
            stop_child(&mut child);
            return Err("后台身份读取超时，请关闭绑定窗口后重试。".into());
        }
        if cancel.wait_for(Duration::from_millis(100)) {
            stop_child(&mut child);
            return Ok(None);
        }
    };
    let stderr_bytes = stderr_handle
        .and_then(|h| h.join().ok())
        .unwrap_or_default();
    if !status.success() {
        let err = String::from_utf8_lossy(&stderr_bytes);
        let msg = err.trim();
        return if is_transient(msg) {
            Ok(None)
        } else {
            Err(format!("后台账号识别未完成：{msg}"))
        };
    }
    #[rustfmt::skip]
    let result_file = OpenOptions::new().read(true).custom_flags(OPEN_REPARSE_FLAG).open(&result_path).map_err(|e| e.to_string())?;
    let meta = result_file.metadata().map_err(|e| e.to_string())?;
    if !meta.is_file() || is_forbidden_reparse(&result_path, &meta) || meta.len() > RESULT_LIMIT {
        return Err("账号身份读取结果异常。".into());
    }
    let mut bytes = Vec::with_capacity(meta.len() as usize);
    result_file
        .take(RESULT_LIMIT + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    if bytes.len() as u64 > RESULT_LIMIT {
        return Err("账号身份读取结果异常。".into());
    }
    let value: serde_json::Value = serde_json::from_slice(&bytes).map_err(|e| e.to_string())?;
    parse(pid, &request, &value)
}

pub(crate) fn is_transient(error: &str) -> bool {
    error.contains("(os error 24)")
        || error.contains("(os error 299)")
        || error.ends_with("错误码 3")
}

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
    let clean: String = role.name.chars().filter(|ch| !ch.is_control()).collect();
    let clean = clean.trim().to_owned();
    if clean.is_empty() || role.server_id == 0 || role.short_id == 0 {
        return Err("后台读取的角色身份无效。".into());
    }
    role.name = clean;
    Ok(Some(role))
}
