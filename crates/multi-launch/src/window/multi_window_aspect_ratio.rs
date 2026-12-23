// 非最大化窗口拖边结束后的 16:9 客户区回正调度与 Win32 执行逻辑。
use crate::{
    multi_layout::DpiScope,
    multi_position_owner::Owner,
    multi_window_bounds::{self, WindowBounds},
    multi_window_operation::WindowOperation,
};
use std::{
    collections::HashMap,
    sync::{Mutex, OnceLock},
    time::Duration,
};
use windows_sys::Win32::{
    Foundation::HWND,
    UI::WindowsAndMessaging::{IsIconic, IsWindow, IsWindowVisible, IsZoomed},
};

#[path = "multi_window_aspect_geometry.rs"]
mod geometry;
pub(crate) use geometry::{fit_client_16_9, is_client_16_9};

// 拖边结束后短延迟等待，避开系统收尾消息并合并连续触发。
const DRAG_SETTLE_DELAY: Duration = Duration::from_millis(24);
// 代际表容量上限，与受管窗口上限保持一致。
const MAX_GENERATIONS: usize = 128;

// 记录每个窗口最新一次拖边回正任务代际号，新任务自动作废旧任务。
static GENERATIONS: OnceLock<Mutex<HashMap<usize, u64>>> = OnceLock::new();

/// 获取每个窗口的拖边回正代际表。
fn generations() -> &'static Mutex<HashMap<usize, u64>> {
    GENERATIONS.get_or_init(Mutex::default)
}

/// 拖边结束后在独立工作线程检查并回正客户区 16:9，绝不阻塞消息泵或改动最大化窗口。
pub(crate) fn snap_after_drag(hwnd: HWND) {
    if !crate::multi_window_aspect_preference::enabled() {
        return;
    }
    let key = hwnd as usize;
    let generation = next_generation(key);
    let _ = std::thread::Builder::new()
        .name("game-aspect-snap".into())
        .spawn(move || snap_worker(key, generation));
}

/// 递增并返回目标窗口的最新回正任务代际，超限时清理已销毁窗口句柄。
fn next_generation(key: usize) -> u64 {
    let Ok(mut map) = generations().lock() else {
        return 0;
    };
    if !map.contains_key(&key) && map.len() >= MAX_GENERATIONS {
        // SAFETY: IsWindow 仅读取句柄有效性，允许传入任意历史数值键。
        map.retain(|&stored, _| unsafe { IsWindow(stored as HWND) != 0 });
    }
    let entry = map.entry(key).or_insert(0);
    *entry = entry.wrapping_add(1);
    *entry
}

/// 核实代际号是否仍为该窗口最新任务。
fn is_latest(key: usize, generation: u64) -> bool {
    generations()
        .lock()
        .is_ok_and(|map| map.get(&key).copied() == Some(generation))
}

/// 后台拖边回正工作线程：等待瞬态收尾后验证原进程与非最大化态，再执行同步回正。
fn snap_worker(key: usize, generation: u64) {
    let hwnd = key as HWND;
    let Ok(owner) = Owner::capture(hwnd) else {
        return;
    };
    std::thread::sleep(DRAG_SETTLE_DELAY);
    if !is_latest(key, generation)
        || !crate::multi_window_aspect_preference::enabled()
        || owner.check(hwnd).is_err()
    {
        return;
    }
    let _ = snap_window_now(hwnd);
}

/// 对已核实窗口立即执行一次非最大化 16:9 客户区回正；实际调整过尺寸返回 Ok(true)。
pub(crate) fn snap_window_now(hwnd: HWND) -> Result<bool, String> {
    if !crate::multi_window_aspect_preference::enabled() || !is_normal_visible(hwnd) {
        return Ok(false);
    }
    let _dpi = DpiScope::new()?;
    let initial = multi_window_bounds::bounds(hwnd)?;
    let (client_w, client_h) = initial.client_size();
    if is_client_16_9(client_w, client_h) {
        crate::multi_window_maximize::record_normal_measured(hwnd, &initial);
        return Ok(false);
    }
    let Ok(_operation) = WindowOperation::claim(hwnd) else {
        return Ok(false);
    };
    if !crate::multi_window_aspect_preference::enabled() || !is_normal_visible(hwnd) {
        return Ok(false);
    }
    let actual = multi_window_bounds::bounds(hwnd)?;
    let (actual_w, actual_h) = actual.client_size();
    if is_client_16_9(actual_w, actual_h) {
        crate::multi_window_maximize::record_normal_measured(hwnd, &actual);
        return Ok(false);
    }
    let Some((target_w, target_h)) = compute_target_client(hwnd, &actual)? else {
        return Ok(false);
    };
    let _pause = crate::multi_caption_pause::Pause::new(&[hwnd]);
    let confirmed =
        crate::multi_window_resize::exact(hwnd, target_w, target_h, false, Default::default())?;
    let after = clamp_into_work_area(hwnd, confirmed.bounds)?;
    drop(_pause);
    crate::multi_window_maximize::record_normal_measured(hwnd, &after);
    crate::multi_window_caption::refresh(hwnd);
    Ok(true)
}

/// 仅当窗口存活、可见、未最小化且未最大化时允许执行 16:9 客户区回正。
fn is_normal_visible(hwnd: HWND) -> bool {
    // SAFETY: 这些 Win32 状态查询均为只读调用，允许任意窗口句柄。
    unsafe {
        IsWindow(hwnd) != 0
            && IsWindowVisible(hwnd) != 0
            && IsIconic(hwnd) == 0
            && IsZoomed(hwnd) == 0
    }
}

/// 根据所在显示器工作区与当前实测装饰外框，计算不越界的最大可用客户区并换算 16:9 目标。
fn compute_target_client(hwnd: HWND, actual: &WindowBounds) -> Result<Option<(i32, i32)>, String> {
    let work = crate::multi_monitors::work_for_window(hwnd)?;
    let (client_w, client_h) = actual.client_size();
    // frame_w/frame_h 为可见外框相对客户区的装饰厚度，insets 为允许贴边共享的细边框。
    let frame_w = (actual.visible.right - actual.visible.left) - client_w;
    let frame_h = (actual.visible.bottom - actual.visible.top) - client_h;
    let insets = multi_window_bounds::frame(hwnd, actual);
    let max_client_w = (work.right - work.left + insets.left + insets.right - frame_w).max(0);
    let max_client_h = (work.bottom - work.top + insets.bottom - frame_h).max(0);
    Ok(fit_client_16_9(
        client_w,
        client_h,
        max_client_w,
        max_client_h,
    ))
}

/// 尺寸回正后若右边缘或下边缘越出所在显示器工作区，则平滑拉回工作区并重新测量。
fn clamp_into_work_area(hwnd: HWND, measured: WindowBounds) -> Result<WindowBounds, String> {
    let work = crate::multi_monitors::work_for_window(hwnd)?;
    let visible_w = measured.visible.right - measured.visible.left;
    let visible_h = measured.visible.bottom - measured.visible.top;
    let insets = multi_window_bounds::frame(hwnd, &measured);
    let Some((left, right, top, bottom)) =
        crate::multi_window_limits::limits(work, visible_w, visible_h, insets, 0)
    else {
        return Ok(measured);
    };
    let x = measured.visible.left.clamp(left, right);
    let y = measured.visible.top.clamp(top, bottom);
    if x == measured.visible.left && y == measured.visible.top {
        return Ok(measured);
    }
    crate::multi_position_batch::place(&[(hwnd, x, y, measured)], false)?;
    multi_window_bounds::bounds(hwnd)
}

#[cfg(test)]
#[path = "multi_window_aspect_ratio_tests.rs"]
mod tests;
