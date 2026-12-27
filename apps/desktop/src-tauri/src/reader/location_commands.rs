// 虚拟定位命令：参数校验、全局单飞、按进程三元组绑定的还原会话及死会话自动清理。
use crate::location_bridge;
use serde::Deserialize;
use serde_json::{Value, json};
use std::sync::{
    Mutex,
    atomic::{AtomicBool, Ordering},
};
use zaiji_multi_launch::AccountProcess;

#[cfg(test)]
#[path = "location_commands_tests.rs"]
mod tests;

/// 前端请求：`action` 为 `probe`、`apply`、`restore`、`status`；坐标仅 `apply` 使用。
#[derive(Deserialize)]
pub(crate) struct LocationRequest {
    pub(crate) pid: u32,
    pub(crate) action: String,
    pub(crate) lat: Option<f64>,
    pub(crate) lng: Option<f64>,
}

/// 绑定完整游戏进程三元组 `(pid, created, image)` 的虚拟定位还原会话，防止 PID 复用串坐标与无限滞留。
pub(crate) struct Session {
    pub(crate) pid: u32,
    pub(crate) created: u64,
    pub(crate) image: String,
    pub(crate) identity: Value,
    pub(crate) original: Value,
    pub(crate) target: (f64, f64),
}

static ACTIVE: AtomicBool = AtomicBool::new(false);
static SESSIONS: Mutex<Vec<Session>> = Mutex::new(Vec::new());

struct Flight;
impl Flight {
    fn enter() -> Result<Self, String> {
        ACTIVE
            .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
            .map(|_| Flight)
            .map_err(|_| "已有定位操作正在进行，请稍候。".to_string())
    }
}
impl Drop for Flight {
    fn drop(&mut self) {
        ACTIVE.store(false, Ordering::Release);
    }
}

/// 核对会话是否严格归属同一个存活游戏进程实例（`PID + 创建时间 + 进程映像路径`）。
pub(crate) fn same_session_process(session: &Session, process: &AccountProcess) -> bool {
    session.pid == process.pid
        && session.created == process.created
        && session.image.eq_ignore_ascii_case(&process.image)
}

/// 剔除所有已退出或 PID 已被新进程复用的陈旧会话条目。
pub(crate) fn prune_dead_sessions_with<F>(sessions: &mut Vec<Session>, mut resolve_live: F)
where
    F: FnMut(u32) -> Option<AccountProcess>,
{
    sessions.retain(|item| {
        resolve_live(item.pid).is_some_and(|live| same_session_process(item, &live))
    });
}

/// 校验坐标为有限数字且位于合法地球经纬度区间。
pub(crate) fn validate(lat: Option<f64>, lng: Option<f64>) -> Result<(f64, f64), String> {
    match (lat, lng) {
        (Some(lat), Some(lng))
            if lat.is_finite() && lng.is_finite() && lat.abs() <= 90.0 && lng.abs() <= 180.0 =>
        {
            Ok((lat, lng))
        }
        _ => Err("坐标无效：纬度应在 -90 到 90，经度应在 -180 到 180。".into()),
    }
}

/// 按动作和当前进程会话生成桥接脚本请求载荷。
pub(crate) fn build_payload(
    request: &LocationRequest,
    session: Option<&Session>,
) -> Result<Value, String> {
    let identity = session.map(|item| item.identity.clone());
    match request.action.as_str() {
        "probe" => Ok(json!({"action": "probe"})),
        "apply" => {
            let (lat, lng) = validate(request.lat, request.lng)?;
            Ok(json!({"action": "apply", "lat": lat, "lng": lng, "identity": identity}))
        }
        "restore" => {
            let original = session.map(|item| item.original.clone());
            Ok(json!({"action": "restore", "original": original, "identity": identity}))
        }
        "status" => {
            let target = session.map(|item| item.target);
            Ok(json!({
                "action": "status", "identity": identity,
                "lat": target.map(|value| value.0), "lng": target.map(|value| value.1),
            }))
        }
        _ => Err("未知的定位操作。".into()),
    }
}

/// 按完整进程三元组维护定位会话：若同一 PID 已被不同创建时间的新进程占用，先丢弃旧记录再登记新会话。
pub(crate) fn update_sessions_for_process(
    sessions: &mut Vec<Session>,
    request: &LocationRequest,
    process: &AccountProcess,
    result: &mut Value,
) {
    sessions.retain(|item| item.pid != process.pid || same_session_process(item, process));
    let status = result["status"].as_str().unwrap_or_default().to_string();
    let result_restorable = result["restorable"].as_bool();
    let position = sessions
        .iter()
        .position(|item| same_session_process(item, process));
    if status == "character-changed"
        || status == "no-record"
        || (status == "ok" && request.action == "restore")
    {
        if let Some(index) = position {
            sessions.remove(index);
        }
    } else if status == "ok" && request.action == "apply" {
        let target = (
            request.lat.unwrap_or_default(),
            request.lng.unwrap_or_default(),
        );
        match position {
            Some(index) => sessions[index].target = target,
            None => sessions.push(Session {
                pid: process.pid,
                created: process.created,
                image: process.image.clone(),
                identity: result["identity"].clone(),
                original: result["original"].clone(),
                target,
            }),
        }
    }
    if let Some(object) = result.as_object_mut() {
        object.remove("original");
        let applied = result_restorable.unwrap_or_else(|| {
            sessions
                .iter()
                .any(|item| same_session_process(item, process))
        });
        object.insert("applied".into(), Value::Bool(applied));
    }
}

#[cfg(test)]
pub(crate) fn update_sessions(
    sessions: &mut Vec<Session>,
    request: &LocationRequest,
    result: &mut Value,
) {
    let stub = AccountProcess {
        window_id: String::new(),
        pid: request.pid,
        created: 1,
        image: r"C:\Games\Onmyoji\bin\onmyoji.exe".into(),
    };
    update_sessions_for_process(sessions, request, &stub, result);
}

fn run(request: LocationRequest) -> Result<Value, String> {
    if request.pid == 0 {
        return Err("无效的目标游戏进程编号。".into());
    }
    let process = crate::reader_paths::verify_onmyoji_process(request.pid)?;
    let _flight = Flight::enter()?;
    let payload = {
        let mut sessions = SESSIONS.lock().map_err(|e| e.to_string())?;
        prune_dead_sessions_with(&mut sessions, |p| {
            crate::reader_paths::verify_onmyoji_process(p).ok()
        });
        build_payload(
            &request,
            sessions.iter().find(|s| same_session_process(s, &process)),
        )?
    };
    let mut result = location_bridge::execute(request.pid, payload, &process)?;
    let mut sessions = SESSIONS.lock().map_err(|e| e.to_string())?;
    prune_dead_sessions_with(&mut sessions, |p| {
        crate::reader_paths::verify_onmyoji_process(p).ok()
    });
    update_sessions_for_process(&mut sessions, &request, &process, &mut result);
    Ok(result)
}

#[tauri::command]
pub(crate) async fn desktop_location(
    window: tauri::WebviewWindow,
    request: LocationRequest,
) -> Result<Value, String> {
    crate::window_acl::require_main_window(&window)?;
    tauri::async_runtime::spawn_blocking(move || run(request))
        .await
        .map_err(|error| error.to_string())?
}
