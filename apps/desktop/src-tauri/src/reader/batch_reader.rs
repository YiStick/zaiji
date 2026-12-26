// 继承进程管理员令牌的批量账号读取、三重核验清单投递、超时子进程回收与临时目录清理。
use crate::{
    launcher_exec::{
        FileCleanupGuard, check_bridge_cooldown, is_strict_uuid, record_bridge_timeout,
        spawn_batch_launcher, spawn_stderr_drain, terminate_and_wait_launcher,
    },
    live_reader::{acquire_read_pids, read_result_with_avatar_dir},
    multi::read_sync_bridge::ReadBindings,
    reader_paths::ReaderPaths,
};
use std::{
    collections::{HashMap, HashSet},
    path::{Path, PathBuf},
    time::{Duration, Instant, SystemTime},
};
use tauri::{Emitter, Manager};
use zaiji_multi_launch::{AccountProcess, storage::safe_remove::safe_remove_tree};

/// 在后台执行批量读取；`window` 接收进度事件，`pids` 为目标进程，`request_id` 为标准 UUID。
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

fn build_done_event(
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

fn run_batch(
    window: tauri::Window,
    pids: Vec<u32>,
    request_id: String,
) -> Result<Vec<serde_json::Value>, String> {
    let unique_count = pids.iter().copied().collect::<HashSet<_>>().len();
    if pids.is_empty() || pids.len() > 64 || pids.contains(&0) || unique_count != pids.len() {
        return Err("客户端选择无效，请重新检测".into());
    }
    if !is_strict_uuid(&request_id) {
        return Err("读取任务标识无效".into());
    }
    let _pid_guard = acquire_read_pids(&pids)?;
    let mut verified_targets: Vec<AccountProcess> = Vec::with_capacity(pids.len());
    for &pid in &pids {
        let v = crate::reader_paths::verify_onmyoji_process(pid)?;
        check_bridge_cooldown(&v)?;
        verified_targets.push(v);
    }
    let manifest: Vec<_> = verified_targets
        .iter()
        .map(|v| serde_json::json!({"pid": v.pid, "created": v.created, "image": v.image}))
        .collect();
    let paths = ReaderPaths::current()?;
    if !paths.launcher.is_file() || !paths.live_agent.is_file() {
        return Err("批量读取组件不存在，请先编译".into());
    }
    let cleanup: Vec<PathBuf> = pids
        .iter()
        .flat_map(|pid| {
            [
                paths.root.join(format!("result-{pid}.json")),
                paths.root.join(format!("launch-{pid}.txt")),
            ]
        })
        .collect();
    let _cleanup_guard = FileCleanupGuard(cleanup);
    let bindings = ReadBindings::capture(window.app_handle(), &pids).unwrap_or_default();
    let temp_root = std::env::temp_dir();
    let dir = temp_root.join(format!("yys-batch-{}", request_id.to_ascii_lowercase()));
    std::fs::create_dir(&dir).map_err(|e| format!("无法创建读取任务：{e}"))?;
    let mut before = HashMap::with_capacity(pids.len());
    for &pid in &pids {
        let _ = std::fs::remove_file(paths.root.join(format!("scopes-{pid}.json")));
        let mtime = std::fs::metadata(paths.root.join(format!("result-{pid}.json")))
            .and_then(|m| m.modified())
            .ok();
        before.insert(pid, mtime);
    }
    let targets_file = dir.join("targets.json");
    let write_targets = serde_json::to_vec(&manifest)
        .map_err(|e| e.to_string())
        .and_then(|b| std::fs::write(&targets_file, b).map_err(|e| e.to_string()));
    if let Err(err) = write_targets {
        let _ = safe_remove_tree(&dir, &temp_root);
        return Err(format!("无法写入批量读取目标清单：{err}"));
    }
    let mut child = match spawn_batch_launcher(
        &paths.launcher,
        &paths.live_agent,
        &dir,
        &targets_file,
        &paths.root,
    ) {
        Ok(c) => c,
        Err(err) => {
            let _ = safe_remove_tree(&dir, &temp_root);
            return Err(err);
        }
    };
    let stderr_handle = spawn_stderr_drain(&mut child);
    let deadline = Instant::now() + Duration::from_secs(60 + 45 * pids.len() as u64);
    let (mut started, mut finished, mut outcomes) = (HashSet::new(), HashSet::new(), Vec::new());
    let (mut exit_code, mut launcher_exited) = (None::<i32>, false);
    let outcome = loop {
        for &pid in &pids {
            if !started.contains(&pid)
                && dir.join(format!("{pid}.start")).is_file()
                && started.insert(pid)
            {
                let _ = window.emit(
                    "batch-read-progress",
                    serde_json::json!({"requestId":request_id,"pid":pid,"state":"reading"}),
                );
            }
            let done = dir.join(format!("{pid}.done"));
            if !finished.contains(&pid) && done.is_file() && finished.insert(pid) {
                let ev = build_done_event(
                    &window,
                    &bindings,
                    &paths,
                    &request_id,
                    pid,
                    &done,
                    before[&pid],
                );
                let _ = window.emit("batch-read-progress", ev.clone());
                outcomes.push(ev);
            }
        }
        if let Some(code) = exit_code {
            launcher_exited = true;
            break if code == 0 && finished.len() == pids.len() {
                Ok(outcomes)
            } else if code == 0 {
                Err("读取器结束但部分账号缺少状态结果".into())
            } else {
                Err(format!("批量读取器异常退出（代码 {code}）"))
            };
        }
        match child.try_wait() {
            Ok(Some(s)) => {
                exit_code = Some(s.code().unwrap_or(1));
                continue;
            }
            Ok(None) => {}
            Err(_) => break Err("无法等待批量读取器".into()),
        }
        if Instant::now() >= deadline {
            launcher_exited = terminate_and_wait_launcher(&mut child, Duration::from_secs(2));
            for t in verified_targets
                .iter()
                .filter(|t| !finished.contains(&t.pid))
            {
                record_bridge_timeout(t);
            }
            break Err("批量读取超时，请检查游戏状态".into());
        }
        std::thread::sleep(Duration::from_millis(120));
    };
    if launcher_exited {
        if let Some(h) = stderr_handle {
            let _ = h.join();
        }
        let _ = safe_remove_tree(&dir, &temp_root);
    }
    outcome
}
