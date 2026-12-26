// 单次管理员授权的批量账号读取、已绑定档案刷新与进度转发。
use crate::live_reader::{acquire_read_pids, read_result_with_avatar_dir};
use crate::multi::read_sync_bridge::ReadBindings;
use crate::reader_paths::ReaderPaths;
use std::collections::{HashMap, HashSet};
use std::os::windows::ffi::OsStrExt;
use std::time::{Duration, Instant};
use tauri::{Emitter, Manager};
use windows_sys::Win32::Foundation::{CloseHandle, WAIT_OBJECT_0, WAIT_TIMEOUT};
use windows_sys::Win32::System::Threading::{GetExitCodeProcess, WaitForSingleObject};
use windows_sys::Win32::UI::Shell::{SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW, ShellExecuteExW};
use windows_sys::Win32::UI::WindowsAndMessaging::SW_HIDE;
use zaiji_multi_launch::storage::safe_remove::safe_remove_tree;

// 在后台执行批量读取；window 接收进度事件，pids 是目标进程，request_id 区分任务。
#[tauri::command]
pub(crate) async fn read_batch_players(
    window: tauri::Window,
    pids: Vec<u32>,
    request_id: String,
) -> Result<Vec<serde_json::Value>, String> {
    tauri::async_runtime::spawn_blocking(move || run_batch(window, pids, request_id))
        .await
        .map_err(|error| error.to_string())?
}

// 启动一次提权进程并转发各账号状态；失败时返回明确错误。
fn run_batch(
    window: tauri::Window,
    pids: Vec<u32>,
    request_id: String,
) -> Result<Vec<serde_json::Value>, String> {
    if pids.is_empty()
        || pids.len() > 64
        || pids.contains(&0)
        || pids.iter().copied().collect::<HashSet<_>>().len() != pids.len()
    {
        return Err("客户端选择无效，请重新检测".into());
    }
    if request_id.len() != 36
        || !request_id
            .chars()
            .all(|c| c.is_ascii_hexdigit() || c == '-')
    {
        return Err("读取任务标识无效".into());
    }
    let _pid_guard = acquire_read_pids(&pids)?;
    let targets_manifest = pids
        .iter()
        .map(|&pid| {
            let v = crate::reader_paths::verify_onmyoji_process(pid)?;
            Ok(serde_json::json!({"pid": v.pid, "created": v.created, "image": v.image}))
        })
        .collect::<Result<Vec<_>, String>>()?;
    // root、avatars_dir、launcher、agent 与单次读取共用结果目录、头像缓存目录和读取组件。
    let paths = ReaderPaths::current()?;
    let (root, avatars_dir, launcher, agent) = (
        paths.root,
        paths.avatars_dir,
        paths.launcher,
        paths.live_agent,
    );
    if !launcher.is_file() || !agent.is_file() {
        return Err("批量读取组件不存在，请先编译".into());
    }
    // bindings 固定读取开始时的已核对档案。档案不可用时，资产结果仍独立交付。
    let bindings = ReadBindings::capture(window.app_handle(), &pids).unwrap_or_else(|error| {
        crate::diagnostics::backend_log::warn(
            "reader",
            &format!("无法准备账号档案昵称同步：{error}"),
        );
        ReadBindings::default()
    });
    let temp_root = std::env::temp_dir();
    let directory = temp_root.join(format!("yys-batch-{request_id}"));
    std::fs::create_dir(&directory).map_err(|error| format!("无法创建读取任务：{error}"))?;
    // 清理可能由历史单窗异常残留的 scopes 请求文件，避免静默污染全量批量读取。
    for pid in &pids {
        let _ = std::fs::remove_file(root.join(format!("scopes-{pid}.json")));
    }
    // before 记录每个账号的旧快照时间，用于验证结果确实由本次读取产生。
    let before: HashMap<u32, _> = pids
        .iter()
        .map(|pid| {
            let path = root.join(format!("result-{pid}.json"));
            (
                *pid,
                std::fs::metadata(path)
                    .and_then(|metadata| metadata.modified())
                    .ok(),
            )
        })
        .collect();
    let targets_file = directory.join("targets.json");
    let targets_bytes = serde_json::to_vec(&targets_manifest)
        .map_err(|error| format!("序列化批量读取目标失败：{error}"))?;
    if let Err(error) = std::fs::write(&targets_file, targets_bytes) {
        let _ = safe_remove_tree(&directory, &temp_root);
        return Err(format!("无法写入批量读取目标清单：{error}"));
    }
    let wide =
        |value: &std::ffi::OsStr| -> Vec<u16> { value.encode_wide().chain(Some(0)).collect() };
    let exe = wide(launcher.as_os_str());
    let verb = wide(std::ffi::OsStr::new("runas"));
    let params = wide(std::ffi::OsStr::new(&format!(
        "--batch \"{}\" \"{}\" --targets-file \"{}\" --data-dir \"{}\"",
        agent.display(),
        directory.display(),
        targets_file.display(),
        root.display()
    )));
    // info 承载 Windows 授权启动参数及进程句柄。
    let mut info: SHELLEXECUTEINFOW = unsafe { std::mem::zeroed() };
    info.cbSize = std::mem::size_of::<SHELLEXECUTEINFOW>() as u32;
    info.fMask = SEE_MASK_NOCLOSEPROCESS;
    info.lpVerb = verb.as_ptr();
    info.lpFile = exe.as_ptr();
    info.lpParameters = params.as_ptr();
    info.nShow = SW_HIDE;
    if unsafe { ShellExecuteExW(&mut info) } == 0 || info.hProcess.is_null() {
        let error = std::io::Error::last_os_error();
        let _ = safe_remove_tree(&directory, &temp_root);
        return Err(format!("未能获得管理员授权或启动读取器：{error}"));
    }
    // deadline 是任务最长等待时间；started 和 finished 防止重复发送事件。
    let deadline = Instant::now() + Duration::from_secs(60 + 45 * pids.len() as u64);
    let mut started = HashSet::new();
    let mut finished = HashSet::new();
    // outcomes 同时作为最终返回值，防止窗口漏收实时事件时丢失账号结果。
    let mut outcomes = Vec::new();
    // exit_code 在进程结束后保存退出码，以便再扫描一次最后写入的状态文件。
    let mut exit_code = None;
    // outcome 是批量进程的运行结果；每次循环同时检查已完成的状态文件。
    let outcome = loop {
        for pid in &pids {
            if !started.contains(pid) && directory.join(format!("{pid}.start")).is_file() {
                started.insert(*pid);
                let _ = window.emit(
                    "batch-read-progress",
                    serde_json::json!({"requestId":request_id,"pid":pid,"state":"reading"}),
                );
            }
            let done = directory.join(format!("{pid}.done"));
            if !finished.contains(pid) && done.is_file() {
                finished.insert(*pid);
                let status = std::fs::read_to_string(&done)
                    .ok()
                    .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok());
                let result = match status {
                    Some(value) if value["ok"].as_bool() == Some(true) => {
                        read_result_with_avatar_dir(
                            *pid,
                            &root.join(format!("result-{pid}.json")),
                            before[pid],
                            Some(&avatars_dir),
                        )
                    }
                    Some(value) => Err(value["error"]
                        .as_str()
                        .unwrap_or("桥接读取失败")
                        .to_string()),
                    None => Err("无法解析读取状态".into()),
                };
                let event = match result {
                    Ok(data) => {
                        if let Err(error) = bindings.sync(window.app_handle(), *pid, &data) {
                            crate::diagnostics::backend_log::warn(
                                "reader",
                                &format!("账号资产已读取，档案昵称同步失败：{error}"),
                            );
                        }
                        serde_json::json!({"requestId":request_id,"pid":pid,"state":"success","data":data})
                    }
                    Err(error) => {
                        serde_json::json!({"requestId":request_id,"pid":pid,"state":"failed","error":error})
                    }
                };
                let _ = window.emit("batch-read-progress", event.clone());
                outcomes.push(event);
            }
        }
        if let Some(exit) = exit_code {
            if exit == 0 && finished.len() == pids.len() {
                break Ok(outcomes);
            }
            if exit == 0 {
                break Err("读取器结束但部分账号缺少状态结果".into());
            }
            break Err(format!("批量读取器异常退出（代码 {exit}）"));
        }
        // wait 表示提权进程状态；exit 为其退出码。
        let wait = unsafe { WaitForSingleObject(info.hProcess, 150) };
        if wait == WAIT_OBJECT_0 {
            let mut exit = 1;
            unsafe { GetExitCodeProcess(info.hProcess, &mut exit) };
            exit_code = Some(exit);
            continue;
        }
        if wait != WAIT_TIMEOUT {
            break Err("无法等待批量读取器".into());
        }
        if Instant::now() >= deadline {
            break Err("批量读取超时，请检查游戏状态".into());
        }
    };
    unsafe { CloseHandle(info.hProcess) };
    if exit_code.is_some() {
        let _ = safe_remove_tree(&directory, &temp_root);
    }
    outcome
}
