//! 在独立后台线程执行受管主窗的最大化还原几何恢复，并提供共享的进程身份与代际上下文。

use super::{NormalSnapshot, is_current, needs_restore, update_position};
use crate::{
    multi_layout::DpiScope,
    multi_position_owner::Owner,
    multi_window_bounds::{WindowBounds, bounds, frame},
    multi_window_operation::WindowOperation,
};
use std::time::Duration;
use windows_sys::Win32::{
    Foundation::HWND,
    UI::WindowsAndMessaging::{IsIconic, IsZoomed},
};

// 等待切片与还原观察预算：保持快速响应并捕获游戏延迟发生的还原漂移。
pub(super) const WAIT_STEP: Duration = Duration::from_millis(20);
const RESTORE_INITIAL_STEPS: usize = 4;
const RESTORE_LATE_DRIFT_STEPS: usize = 8;

/// 后台任务在单次窗口状态核验中持有的进程身份与代际上下文。
pub(super) struct TaskContext {
    /// 已核实归属的原受管主窗口句柄。
    pub(super) hwnd: HWND,
    /// 原进程创建时间与路径身份快照，防止句柄复用误操作新窗口。
    owner: Owner,
    /// 主窗口句柄数值键，用于查询全局代际状态。
    key: usize,
    /// 本次后台任务对应的期望代际号。
    generation: u64,
    /// 期望窗口处于最大化态（真）或常规态（假）。
    expect_zoomed: bool,
}

impl TaskContext {
    /// 按句柄与代际构造后台任务上下文；原进程身份或 DPI 上下文不可用时返回空。
    pub(super) fn enter(
        key: usize,
        generation: u64,
        expect_zoomed: bool,
    ) -> Option<(Self, DpiScope)> {
        let hwnd = key as HWND;
        let owner = Owner::capture(hwnd).ok()?;
        let dpi = DpiScope::new().ok()?;
        Some((
            Self {
                hwnd,
                owner,
                key,
                generation,
                expect_zoomed,
            },
            dpi,
        ))
    }

    /// 核实窗口仍归属原进程、任务未过期且处于期望的非最小化状态。
    pub(super) fn valid(&self) -> bool {
        if !is_current(self.key, self.generation) || self.owner.check(self.hwnd).is_err() {
            return false;
        }
        // SAFETY: owner.check 已核实句柄仍归属原进程，仅读取最小化与最大化态。
        unsafe { IsIconic(self.hwnd) == 0 && (IsZoomed(self.hwnd) != 0) == self.expect_zoomed }
    }

    /// 分片等待 steps 次；期间任意条件变化立即返回假并中止任务。
    pub(super) fn wait(&self, steps: usize) -> bool {
        for _ in 0..steps {
            std::thread::sleep(WAIT_STEP);
            if !self.valid() {
                return false;
            }
        }
        true
    }
}

/// 计算还原位置在当前显示器工作区内的安全可见坐标，仅在屏幕变化导致出界时钳制。
fn clamped_restore_point(hwnd: HWND, after: &WindowBounds, target: &NormalSnapshot) -> (i32, i32) {
    let Ok(work) = crate::multi_monitors::work_for_window(hwnd) else {
        return (target.visible_left, target.visible_top);
    };
    let width = after.visible.right - after.visible.left;
    let height = after.visible.bottom - after.visible.top;
    let insets = frame(hwnd, after);
    crate::multi_window_limits::limits(work, width, height, insets, 0).map_or(
        (target.visible_left, target.visible_top),
        |(left, right, top, bottom)| {
            (
                target.visible_left.clamp(left, right),
                target.visible_top.clamp(top, bottom),
            )
        },
    )
}

/// 窗口退出最大化态后，在短观察期内检测游戏是否改写客户区或位置，并自动精确恢复。
pub(super) fn restore_normal_bounds(
    key: usize,
    generation: u64,
    target: NormalSnapshot,
    keep_position: bool,
) {
    let Some((ctx, _dpi)) = TaskContext::enter(key, generation, false) else {
        return;
    };
    let hwnd = ctx.hwnd;
    if !ctx.wait(RESTORE_INITIAL_STEPS) {
        return;
    }
    // 首轮若暂时一致，再额外静默观察约 160ms，捕获游戏延迟发生的还原漂移。
    let Ok(first) = bounds(hwnd) else {
        return;
    };
    if !needs_restore(&first, &target, keep_position)
        && (!ctx.wait(RESTORE_LATE_DRIFT_STEPS)
            || bounds(hwnd).is_ok_and(|second| !needs_restore(&second, &target, keep_position)))
    {
        return;
    }
    let Ok(_operation) = WindowOperation::claim(hwnd) else {
        return;
    };
    if !ctx.valid() {
        return;
    }
    let Ok(actual) = bounds(hwnd) else {
        return;
    };
    if !needs_restore(&actual, &target, keep_position) {
        return;
    }
    if actual.client_size() != (target.client_width, target.client_height)
        && crate::multi_window_resize::exact(
            hwnd,
            target.client_width,
            target.client_height,
            false,
            Default::default(),
        )
        .is_err()
    {
        return;
    }
    if !ctx.valid() {
        return;
    }
    let Ok(after) = bounds(hwnd) else {
        return;
    };
    if keep_position {
        let (x, y) = clamped_restore_point(hwnd, &after, &target);
        if (after.visible.left, after.visible.top) != (x, y) {
            let _ = crate::multi_position_batch::place(&[(hwnd, x, y, after)], false);
        }
    } else {
        update_position(hwnd, after.visible.left, after.visible.top);
    }
    crate::multi_window_caption::refresh(hwnd);
}
