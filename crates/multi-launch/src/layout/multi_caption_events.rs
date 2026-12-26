// 响应受管主窗与全局前景切换的 WinEvent 回调，执行拖动隐藏、即时恢复与调度更新（catch_unwind 防跨 FFI 崩溃）。
use super::*;
use crate::multi_caption_pin_window as pin_window;
use std::{
    cell::Cell,
    panic::{AssertUnwindSafe, catch_unwind},
};

thread_local! {
    static FOREGROUND_BUSY: Cell<bool> = const { Cell::new(false) };
    static IMMEDIATE_FLUSH: Cell<bool> = const { Cell::new(false) };
}

struct ForegroundBusy;
impl Drop for ForegroundBusy {
    fn drop(&mut self) {
        FOREGROUND_BUSY.with(|busy| busy.set(false));
    }
}

/// 取出并复位即时刷新标记；为真时由消息泵在本轮消息分发后立即执行到期浮层对齐。
pub(super) fn take_immediate_flush() -> bool {
    IMMEDIATE_FLUSH.with(|flag| flag.replace(false))
}

/// 在极小借用作用域内更新调度表，不跨系统调用持借用且避免重入 panic。
fn with_schedule(update: impl FnOnce(&mut schedule::CaptionSchedule)) {
    SCHEDULE.with(|schedule| {
        if let Ok(mut schedule) = schedule.try_borrow_mut() {
            update(&mut schedule);
        }
    });
}

/// 全局前景窗口切换回调：立即刷新全部可见自绘浮层的激活/失焦墨色与 Z 序。
// SAFETY: 签名符合 Win32 WINEVENTPROC 调用约定，全程 catch_unwind + try_borrow 绝不跨 FFI 展开。
pub(super) unsafe extern "system" fn foreground_changed(
    _: HWINEVENTHOOK,
    _: u32,
    _: HWND,
    _: i32,
    _: i32,
    _: u32,
    _: u32,
) {
    let _ = catch_unwind(AssertUnwindSafe(|| {
        if FOREGROUND_BUSY.with(|busy| busy.replace(true)) {
            return;
        }
        let _busy = ForegroundBusy;
        if WATCHES.with(|watches| watches.try_borrow().is_ok_and(|w| !w.is_empty())) {
            pin_window::on_foreground_changed();
        }
    }));
}

/// 派发 ZoomTracker 产出的最大化铺满、自愈核验、还原恢复或常规快照更新任务。
fn dispatch_zoom(target: usize, action: Option<crate::multi_window_maximize::ZoomAction>) {
    match action {
        Some(crate::multi_window_maximize::ZoomAction::Maximized) => {
            crate::multi_window_maximize::on_maximized(target as HWND);
        }
        Some(crate::multi_window_maximize::ZoomAction::CheckMaximized) => {
            crate::multi_window_maximize::on_check_maximized(target as HWND);
        }
        Some(crate::multi_window_maximize::ZoomAction::Restored(keep_position)) => {
            crate::multi_window_maximize::on_restored(target as HWND, keep_position);
        }
        Some(crate::multi_window_maximize::ZoomAction::RecordNormal) => {
            if crate::multi_window_aspect_preference::enabled() {
                crate::multi_window_aspect_ratio::snap_after_drag(target as HWND);
            } else {
                crate::multi_window_maximize::record_normal(target as HWND);
            }
        }
        None => {}
    }
}

/// 按游戏进程订阅的系统事件回调；处理最小化隐藏、拖动隐藏/恢复与位置变更合并。
// SAFETY: 签名符合 Win32 WINEVENTPROC 调用约定，全程 catch_unwind + try_borrow 绝不跨 FFI 展开。
pub(super) unsafe extern "system" fn changed(
    _: HWINEVENTHOOK,
    event: u32,
    hwnd: HWND,
    object: i32,
    child: i32,
    _: u32,
    _: u32,
) {
    let _ = catch_unwind(AssertUnwindSafe(|| {
        if hwnd.is_null()
            || (event >= EVENT_OBJECT_CREATE && (object != OBJID_WINDOW || child != 0))
        {
            return;
        }
        // SAFETY: GetWindow 与 GetWindowThreadProcessId 允许失效句柄，失败时返回空或零。
        let owner = unsafe { GetWindow(hwnd, GW_OWNER) };
        let mut pid = 0;
        unsafe { GetWindowThreadProcessId(hwnd, &mut pid) };
        let owner_only = matches!(
            event,
            EVENT_SYSTEM_MINIMIZESTART
                | EVENT_SYSTEM_MOVESIZESTART
                | EVENT_SYSTEM_MOVESIZEEND
                | EVENT_OBJECT_CLOAKED
        );
        let targets = WATCHES.with(|watches| {
            watches
                .try_borrow_mut()
                .ok()
                .map(|mut watches| {
                    watches
                        .values_mut()
                        .filter(|watch| {
                            watch.pid == pid
                                && (watch.owner == hwnd || (!owner_only && watch.owner == owner))
                                && watch.live()
                        })
                        .map(|watch| {
                            let is_owner = watch.owner == hwnd;
                            let (zoom_changed, action) = watch.observe_event(event, is_owner);
                            (watch.owner as usize, is_owner, zoom_changed, action)
                        })
                        .collect::<Vec<_>>()
                })
                .unwrap_or_default()
        });
        if targets.is_empty() {
            return;
        }
        let settles = matches!(
            event,
            EVENT_SYSTEM_MINIMIZEEND
                | EVENT_SYSTEM_MOVESIZEEND
                | EVENT_SYSTEM_FOREGROUND
                | EVENT_OBJECT_CREATE
                | EVENT_OBJECT_SHOW
                | EVENT_OBJECT_UNCLOAKED
        );
        let now = Instant::now();
        for &(target, is_owner, zoom_changed, _) in &targets {
            let target_hwnd = target as HWND;
            if event == EVENT_SYSTEM_MINIMIZESTART {
                pin_window::on_minimize(target_hwnd);
                with_schedule(|sched| sched.cancel(target));
            } else if event == EVENT_OBJECT_CLOAKED {
                pin_window::on_cloaked(target_hwnd);
                with_schedule(|sched| sched.cancel(target));
            } else if event == EVENT_SYSTEM_MOVESIZESTART {
                pin_window::on_movesize_start(target_hwnd);
            } else if event == EVENT_SYSTEM_MOVESIZEEND {
                pin_window::on_drag_end(target_hwnd);
                with_schedule(|sched| sched.arm_settle(target, now));
                IMMEDIATE_FLUSH.with(|flag| flag.set(true));
            } else if event == EVENT_OBJECT_LOCATIONCHANGE
                && is_owner
                && pin_window::on_owner_location_change(target_hwnd)
            {
                with_schedule(|sched| sched.cancel(target));
            } else if settles || zoom_changed {
                with_schedule(|sched| sched.arm_settle(target, now));
            } else {
                with_schedule(|sched| sched.mark_dirty(target));
            }
        }
        for (target, _, _, action) in targets {
            dispatch_zoom(target, action);
        }
    }));
}
