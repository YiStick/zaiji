// 虚拟定位命令：参数校验、全局单飞与按进程保存的还原记录；游戏内读写由 location-agent 完成。
use crate::location_bridge;
use serde::Deserialize;
use serde_json::{Value, json};
use std::sync::{
    Mutex,
    atomic::{AtomicBool, Ordering},
};

#[cfg(test)]
#[path = "location_commands_tests.rs"]
mod tests;

// 前端请求：action 为 probe、apply、restore、status；坐标仅 apply 使用。
#[derive(Deserialize)]
pub(crate) struct LocationRequest {
    // 目标游戏进程编号；启动器会再核对进程名称。
    pub(crate) pid: u32,
    // 操作名称，未知值被拒绝。
    pub(crate) action: String,
    // 纬度，单位为度，范围 -90 到 90；缺失只在 apply 时报错。
    pub(crate) lat: Option<f64>,
    // 经度，单位为度，范围 -180 到 180。
    pub(crate) lng: Option<f64>,
}

// 某进程首次写入前的原值与角色标识，供还原和切换角色检测使用。
pub(crate) struct Session {
    // 记录所属的游戏进程编号。
    pub(crate) pid: u32,
    // 首次写入时的 [角色编号, 区服编号]，之后用于识别窗口内切换角色。
    pub(crate) identity: Value,
    // 首次写入前由脚本返回的原定位记录，还原时原样交回。
    pub(crate) original: Value,
    // 最近一次写入的 (纬度, 经度)，供“是否仍生效”比对。
    pub(crate) target: (f64, f64),
}

// 同一时刻只允许一个定位操作；SESSIONS 在客户端运行期间保存各进程还原记录。
static ACTIVE: AtomicBool = AtomicBool::new(false);
static SESSIONS: Mutex<Vec<Session>> = Mutex::new(Vec::new());

// 单飞守卫：创建失败说明已有操作，释放由 Drop 保证，即使发生 panic 也不遗留。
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

// 坐标必须是有限数字且在地球范围内。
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

// 按动作和该进程已有记录生成脚本请求；还原和状态依赖已有记录。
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
            // 原值保存在游戏进程内；客户端重启后没有记录，仍可由脚本还原。这里的原值只是后备。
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

// 根据脚本结果维护记录：首次写入保存原值，还原成功或角色已切换则丢弃记录。
pub(crate) fn update_sessions(
    sessions: &mut Vec<Session>,
    request: &LocationRequest,
    result: &mut Value,
) {
    let status = result["status"].as_str().unwrap_or_default().to_string();
    let result_restorable = result["restorable"].as_bool();
    let position = sessions.iter().position(|item| item.pid == request.pid);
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
                pid: request.pid,
                identity: result["identity"].clone(),
                original: result["original"].clone(),
                target,
            }),
        }
    }
    if let Some(object) = result.as_object_mut() {
        object.remove("original");
        // 游戏进程内是否保存着原值（restorable）是唯一依据；脚本没有给出时才看客户端记录。
        let applied = result_restorable
            .unwrap_or_else(|| sessions.iter().any(|item| item.pid == request.pid));
        object.insert("applied".into(), Value::Bool(applied));
    }
}

// 在后台线程执行一次定位操作并更新还原记录。
fn run(request: LocationRequest) -> Result<Value, String> {
    if request.pid == 0 {
        return Err("无效的目标游戏进程编号。".into());
    }
    let process = crate::reader_paths::verify_onmyoji_process(request.pid)?;
    let _flight = Flight::enter()?;
    let payload = {
        let sessions = SESSIONS.lock().map_err(|error| error.to_string())?;
        let session = sessions.iter().find(|item| item.pid == request.pid);
        build_payload(&request, session)?
    };
    let mut result = location_bridge::execute(request.pid, payload, &process)?;
    let mut sessions = SESSIONS.lock().map_err(|error| error.to_string())?;
    update_sessions(&mut sessions, &request, &mut result);
    Ok(result)
}

// 供前端调用的虚拟定位入口；返回脚本状态（ok、busy、unsupported 等）及是否已有写入记录。
#[tauri::command]
pub(crate) async fn desktop_location(request: LocationRequest) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || run(request))
        .await
        .map_err(|error| error.to_string())?
}
