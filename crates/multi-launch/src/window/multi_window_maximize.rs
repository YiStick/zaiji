//! 协调受管主窗最大化前的常规态快照、有界铺满自愈与还原恢复公开入口。

use crate::{
    multi_layout::DpiScope,
    multi_window_bounds::{WindowBounds, bounds},
};
use std::time::Instant;
use windows_sys::Win32::{
    Foundation::HWND,
    UI::WindowsAndMessaging::{IsIconic, IsZoomed},
};

#[path = "multi_window_maximize_budget.rs"]
mod budget;
#[path = "multi_window_maximize_expand.rs"]
mod expand;
#[path = "multi_window_maximize_geometry.rs"]
mod geometry;
#[path = "multi_window_maximize_state.rs"]
mod state;
#[path = "multi_window_maximize_worker.rs"]
mod worker;

pub(crate) use geometry::{
    NormalSnapshot, ZoomAction, ZoomTracker, maximized_outer_rect, needs_restore,
};
pub(crate) use state::SuppressRestoreGuard;
use state::{ExpandGuard, is_current, update_position};

/// 仅当窗口当前为常规可见态时读取并保存快照；overwrite 控制是否覆盖已有记录。
fn capture_normal(hwnd: HWND, overwrite: bool) {
    // SAFETY: hwnd 由调用方核实归属，仅查询最小化与最大化状态。
    if unsafe { IsIconic(hwnd) != 0 || IsZoomed(hwnd) != 0 } {
        return;
    }
    let Ok(_dpi) = DpiScope::new() else {
        return;
    };
    if let Ok(measured) = bounds(hwnd)
        && let Some(snapshot) = NormalSnapshot::from_bounds(&measured)
    {
        state::store_normal(hwnd, snapshot, overwrite);
    }
}

/// 覆盖保存当前常规态客户区与可见位置；最小化或最大化态跳过。
pub(crate) fn record_normal(hwnd: HWND) {
    capture_normal(hwnd, true);
}

/// 使用调用方已在物理 DPI 上下文中刚测得的边界保存常规态快照。
pub(crate) fn record_normal_measured(hwnd: HWND, measured: &WindowBounds) {
    // SAFETY: hwnd 由调用方核实归属，仅查询最小化与最大化状态。
    if unsafe { IsIconic(hwnd) != 0 || IsZoomed(hwnd) != 0 } {
        return;
    }
    if let Some(snapshot) = NormalSnapshot::from_bounds(measured) {
        state::store_normal(hwnd, snapshot, true);
    }
}

/// 首次追踪受管主窗时补写初始常规态快照，不覆盖已有较新快照。
pub(crate) fn record_normal_if_missing(hwnd: HWND) {
    capture_normal(hwnd, false);
}

/// 返回该主窗已保存的最大化前常规态快照（若存在）。
pub(crate) fn snapshot(hwnd: HWND) -> Option<NormalSnapshot> {
    state::snapshot(hwnd)
}

/// 在主动调用 ShowWindow(SW_RESTORE) 期间抑制后台自动还原与自愈并作废旧任务。
pub(crate) fn suppress_restore(hwnd: HWND) -> SuppressRestoreGuard {
    state::suppress_restore(hwnd)
}

/// 清理已退出或不再追踪的窗口记录。
pub(crate) fn forget(key: usize) {
    state::forget(key);
}

/// 启动最大化铺满观察线程；线程创建失败时 guard 随闭包立即释放以清除进行中标记。
fn spawn_expand(key: usize, generation: u64, guard: ExpandGuard) {
    let _ = std::thread::Builder::new()
        .name("game-maximize-fit".into())
        .spawn(move || expand::expand_to_work_area(key, generation, guard));
}

/// 主窗进入最大化态时触发后台有界铺满观察，绕过游戏比例截断留出的右侧缝隙。
pub(crate) fn on_maximized(hwnd: HWND) {
    let key = hwnd as usize;
    let Some((generation, guard)) = state::begin_maximize(key) else {
        return;
    };
    spawn_expand(key, generation, guard);
}

/// 已处于最大化态的主窗收到位置或显示事件时快速核验；仅确实留缝且未熔断时触发有界自愈。
pub(crate) fn on_check_maximized(hwnd: HWND) {
    let key = hwnd as usize;
    let now = Instant::now();
    if !state::can_check_self_heal(key, now) {
        return;
    }
    // SAFETY: hwnd 由调用方核实归属，仅只读查询最小化与最大化状态。
    if unsafe { IsIconic(hwnd) != 0 || IsZoomed(hwnd) == 0 } {
        return;
    }
    let Ok(_dpi) = DpiScope::new() else {
        return;
    };
    let (Ok(actual), Ok(work)) = (bounds(hwnd), crate::multi_monitors::work_for_window(hwnd))
    else {
        return;
    };
    if maximized_outer_rect(&actual, work).is_none() {
        return;
    }
    let Some((generation, guard)) = state::begin_self_heal(key, Instant::now()) else {
        return;
    };
    spawn_expand(key, generation, guard);
}

/// 主窗由最大化态还原回常规态时触发后台恢复；keep_position 为假表示鼠标拖下撕裂还原。
pub(crate) fn on_restored(hwnd: HWND, keep_position: bool) {
    let key = hwnd as usize;
    let Some((generation, target)) = state::begin_restore(key) else {
        return;
    };
    let _ = std::thread::Builder::new()
        .name("game-restore-bounds".into())
        .spawn(move || worker::restore_normal_bounds(key, generation, target, keep_position));
}

#[cfg(test)]
#[path = "multi_window_maximize_tests.rs"]
mod tests;

#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
#[path = "multi_window_maximize_fixture.rs"]
mod fixture;

#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
#[path = "multi_window_maximize_win32_tests.rs"]
mod win32_tests;

#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
#[path = "multi_window_maximize_reliability_tests.rs"]
mod reliability_tests;
