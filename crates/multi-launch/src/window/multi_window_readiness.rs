// 原生事件等待及批量就绪快照，所有阻塞等待均由调用方置于工作线程内，窗口出现不代表账号登录。
use crate::{
    multi_account_process,
    multi_launch::{InstanceStatus, LaunchState, instance_status, validate_id},
    multi_layout::DpiScope,
    multi_window::find_main_window,
    multi_window_bounds::{InstanceGeometry, geometry},
};
use serde::Serialize;
use std::time::{Duration, Instant};

#[path = "multi_window_signal.rs"]
pub mod signal;

// 前端每段等待上限一秒；原生五百毫秒兜底检查退出或未发事件的窗口。
const MAX_WAIT_MS: u32 = 1000;
const FALLBACK_WAIT_MS: u64 = 500;
const MAX_WINDOWS: usize = 50;

// 一个已核实实例的快照；字段顺序沿用配置顺序，geometry 缺失表示主窗口未出现。
#[derive(Serialize)]
pub struct InstanceReadiness {
    // 实例标识、进程状态及主窗口可见性，不能把查询失败转换为停止。
    pub id: String,
    pub status: InstanceStatus,
    pub ready: bool,
    // 同一已核实主窗口的实时几何，供排列与装饰缓存共享。
    pub geometry: Option<InstanceGeometry>,
}

/// ids 是最多五十个配置标识，state 提供托管进程状态；返回按请求顺序排列的状态与几何。
/// 整轮查询失败明确返回错误，调用者不能将未知实例当作未运行。
pub fn list_instance_readiness(
    ids: Vec<String>,
    state: &LaunchState,
) -> Result<Vec<InstanceReadiness>, String> {
    if ids.len() > MAX_WINDOWS {
        return Err("窗口数量超出限制。".into());
    }
    // _dpi 确保批量几何与原生排列使用相同物理像素坐标。
    let _dpi = DpiScope::new()?;
    let states = ids
        .into_iter()
        .map(|id| instance_status(id.clone(), state).map(|status| (id, status)))
        .collect::<Result<Vec<_>, _>>()?;
    let pids: Vec<_> = states.iter().filter_map(|(_, status)| status.pid).collect();
    let windows = crate::multi_window_search::find(&pids);
    let mut result = Vec::with_capacity(states.len());
    for (id, status) in states {
        // status 每个实例仍独立核对身份；最小化窗口不导出零尺寸几何，避免污染装饰缓存。
        let hwnd = status.pid.and_then(|pid| windows.get(&pid).copied());
        let measured = hwnd
            .filter(|&window| {
                // SAFETY: window 为本轮刚核实句柄，仅读取最小化状态。
                unsafe { windows_sys::Win32::UI::WindowsAndMessaging::IsIconic(window) == 0 }
            })
            .map(|window| geometry(id.clone(), window))
            .transpose()?;
        result.push(InstanceReadiness {
            id,
            status,
            ready: hwnd.is_some(),
            geometry: measured,
        });
    }
    Ok(result)
}

/// id 是本次启动的配置，timeout_ms 限制单段等待；state 提供原进程身份。
/// 主窗口出现返回真，单段超时返回假；原进程退出或身份变化返回明确错误。
pub fn wait_instance_window(
    id: String,
    timeout_ms: u32,
    state: &LaunchState,
) -> Result<bool, String> {
    if timeout_ms == 0 || timeout_ms > MAX_WAIT_MS {
        return Err("窗口等待时长无效。".into());
    }
    validate_id(&id)?;
    // identity 是原进程的完整身份快照；短暂持锁后释放，不跨等待持锁。
    state.ensure_recovered()?;
    let (identity, _) = state.identity(&id)?.ok_or("游戏进程已退出。")?;
    // signal 必须先于第一次主窗口检查创建；deadline 使用单调时钟。
    let signal = signal::WindowSignal::subscribe(identity.pid);
    let deadline = Instant::now() + Duration::from_millis(u64::from(timeout_ms));
    loop {
        if !multi_account_process::is_running(&identity)? {
            return Err("游戏进程已退出。".into());
        }
        if find_main_window(identity.pid).is_some() {
            // 发现主窗口后再次核对原身份，晚到事件或 PID 复用不能唤醒其他游戏。
            return multi_account_process::is_running(&identity).and_then(|live| {
                if live {
                    Ok(true)
                } else {
                    Err("游戏进程已退出。".into())
                }
            });
        }
        let remaining = deadline
            .saturating_duration_since(Instant::now())
            .as_millis() as u64;
        if remaining == 0 {
            return Ok(false);
        }
        signal.wait(remaining.min(FALLBACK_WAIT_MS));
    }
}
