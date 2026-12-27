// 复用已经核实身份的只读进程句柄；句柄绑定原内核对象，不会因PID复用误认新进程。
use crate::{
    multi_account_process::AccountProcess,
    multi_process_identity::{IdentityError, inspect_handle},
    multi_process_snapshot::process_snapshot,
};
use std::{
    collections::HashMap,
    io,
    os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle},
    path::Path,
    sync::{Arc, Mutex, OnceLock},
    time::Instant,
};
use windows_sys::Win32::{
    Foundation::{ERROR_ACCESS_DENIED, ERROR_INVALID_PARAMETER, WAIT_OBJECT_0, WAIT_TIMEOUT},
    System::Threading::{OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, WaitForSingleObject},
};

// 最多复用一百个托管身份；未知身份不进入缓存，关闭操作仍核实它自己的终止句柄。
const MAX_HANDLES: usize = 100;
type Key = (u32, u64, String);
type Entry = (Arc<OwnedHandle>, Instant);
static HANDLES: OnceLock<Mutex<HashMap<Key, Entry>>> = OnceLock::new();

/// record 是已登记的原进程身份；只回答原对象是否存活，权限和系统失败保留为错误。
pub(crate) fn is_running(record: &AccountProcess) -> Result<bool, String> {
    // key 同时包含创建时间和路径，不能只用PID查找旧句柄。
    let key = (record.pid, record.created, record.image.to_lowercase());
    let cache = HANDLES.get_or_init(Mutex::default);
    let cached = cache
        .lock()
        .map_err(|_| "进程句柄缓存不可用。")?
        .get(&key)
        .map(|(handle, _)| Arc::clone(handle));
    if let Some(handle) = cached {
        let live = live(&handle)?;
        let mut entries = cache.lock().map_err(|_| "进程句柄缓存不可用。")?;
        if live {
            if let Some(entry) = entries.get_mut(&key) {
                entry.1 = Instant::now();
            }
        } else {
            entries.remove(&key);
        }
        return Ok(live);
    }
    // raw 仅请求查询和等待权限，不允许终止或修改游戏。
    // SAFETY: PID来自原记录；空安全属性和不继承标记不传递外部指针。
    let raw = unsafe {
        OpenProcess(
            PROCESS_QUERY_LIMITED_INFORMATION | 0x00100000,
            0,
            record.pid,
        )
    };
    if raw.is_null() {
        return handle_open_error(record, io::Error::last_os_error());
    }
    // SAFETY: raw 是本次唯一拥有的有效句柄，交给OwnedHandle负责关闭。
    let handle = Arc::new(unsafe { OwnedHandle::from_raw_handle(raw) });
    // SAFETY: 借用的句柄在整个核实期间存活，不向缓存提交未经核实的对象。
    let identity = match unsafe { inspect_handle(handle.as_raw_handle()) } {
        Ok(identity) => identity,
        Err(error @ IdentityError::Image(_)) => {
            // 管理员权限下可能成功打开 System 等无用户态路径的内核进程，路径查询失败时按快照排除异名进程。
            let excluded = excluded_by_snapshot(record).map_err(|snapshot_error| {
                format!("无法核实进程身份：{error:?}。读取系统进程快照失败（{snapshot_error}）。")
            })?;
            if excluded {
                return Ok(false);
            }
            return Err(format!("无法核实进程身份：{error:?}"));
        }
        Err(error) => return Err(format!("无法核实进程身份：{error:?}")),
    };
    if !identity.is_some_and(|identity| identity.matches(record.created, &record.image)) {
        return Ok(false);
    }
    let mut entries = cache.lock().map_err(|_| "进程句柄缓存不可用。")?;
    if entries.len() >= MAX_HANDLES
        && let Some(oldest) = entries
            .iter()
            .min_by_key(|(_, (_, used))| *used)
            .map(|(key, _)| key.clone())
    {
        entries.remove(&oldest);
    }
    entries.insert(key, (handle, Instant::now()));
    Ok(true)
}

/// record 为原进程身份。依据系统快照确认 PID 已退出或明确对应其他程序名时返回 true。
fn excluded_by_snapshot(record: &AccountProcess) -> io::Result<bool> {
    let entries = process_snapshot()?;
    let Some(entry) = entries.iter().find(|entry| entry.pid == record.pid) else {
        return Ok(true);
    };
    // recorded_name 只与快照中的文件名比较。名称相同或未知时仍须有句柄才能核实完整身份。
    let recorded_name = Path::new(&record.image).file_name();
    Ok(matches!(
        (entry.image_name.as_deref(), recorded_name),
        (Some(actual_name), Some(recorded_name)) if !actual_name.eq_ignore_ascii_case(recorded_name)
    ))
}

/// record 为原进程身份。打开失败后只在能排除原进程时返回未运行。
fn handle_open_error(record: &AccountProcess, error: io::Error) -> Result<bool, String> {
    // code 是 OpenProcess 返回的 Win32 错误码。
    let code = error.raw_os_error();
    if code == Some(ERROR_INVALID_PARAMETER as i32) {
        return Ok(false);
    }
    if code == Some(ERROR_ACCESS_DENIED as i32) {
        // PID 已消失或明确对应其他程序时，原进程已退出。
        let excluded = excluded_by_snapshot(record).map_err(|snapshot_error| {
            format!("无法核实进程状态：{error}。读取系统进程快照失败（{snapshot_error}）。")
        })?;
        if excluded {
            return Ok(false);
        }
    }
    Err(format!("无法核实进程状态：{error}"))
}

/// handle 是自行持有的原进程句柄；零超时查询不阻塞，失败不伪装成退出。
fn live(handle: &OwnedHandle) -> Result<bool, String> {
    // SAFETY: handle 在本次调用期间有效且具备等待权限。
    match unsafe { WaitForSingleObject(handle.as_raw_handle(), 0) } {
        WAIT_TIMEOUT => Ok(true),
        WAIT_OBJECT_0 => Ok(false),
        _ => Err(format!(
            "无法查询原进程存活状态：{}",
            io::Error::last_os_error()
        )),
    }
}

#[cfg(test)]
#[path = "multi_process_cache_tests.rs"]
mod tests;
