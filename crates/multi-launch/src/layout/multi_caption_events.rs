// 响应受管主窗与全局前景切换的 WinEvent 回调，执行拖动隐藏、即时恢复与调度更新。
use super::*;
use crate::multi_caption_pin_window as pin_window;
use std::cell::Cell;

thread_local! {
    // 仅隔离全局前景回调自身重入，避免与 changed() 共用锁导致吞掉最大化位置事件。
    static FOREGROUND_BUSY: Cell<bool> = const { Cell::new(false) };
    // 拖动或缩放结束时置位，提示消息泵在排空本批消息后立即刷新浮层而非等待 16ms 节拍。
    static IMMEDIATE_FLUSH: Cell<bool> = const { Cell::new(false) };
}

// 退出前景回调时复位重入标记，防止异常分支永久阻塞前景浮层更新。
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
// SAFETY: 签名符合 Win32 WINEVENTPROC 调用约定，仅在注册钩子的专用消息泵线程由系统派发且不跨边界展开。
pub(super) unsafe extern "system" fn foreground_changed(
    _: HWINEVENTHOOK,
    _: u32,
    _: HWND,
    _: i32,
    _: i32,
    _: u32,
    _: u32,
) {
    if FOREGROUND_BUSY.with(|busy| busy.replace(true)) {
        return;
    }
    let _busy = ForegroundBusy;
    if WATCHES.with(|watches| watches.try_borrow().is_ok_and(|w| !w.is_empty())) {
        pin_window::on_foreground_changed();
    }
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
// SAFETY: 签名符合 Win32 WINEVENTPROC 调用约定，所有线程局部借用均采用 try_borrow 避免重入冲突。
pub(super) unsafe extern "system" fn changed(
    _: HWINEVENTHOOK,
    event: u32,
    hwnd: HWND,
    object: i32,
    child: i32,
    _: u32,
    _: u32,
) {
    if hwnd.is_null() || (event >= EVENT_OBJECT_CREATE && (object != OBJID_WINDOW || child != 0)) {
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
    // targets 仅在无消息泵送的纯状态查询期间借用 WATCHES，确保不丢失并发位置事件。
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
            // 仅记录起始外框而不立即隐藏，避免单击/连点标题栏时图钉反复闪烁。
            pin_window::on_movesize_start(target_hwnd);
        } else if event == EVENT_SYSTEM_MOVESIZEEND {
            // 不在 WinEvent 回调内同步调用 sync_owner（其 SendMessageTimeoutW 会泵送重入事件），
            // 仅解除拖动标记并置位即时刷新，由消息泵主循环在安全边界外立即对齐浮层。
            pin_window::on_drag_end(target_hwnd);
            with_schedule(|sched| sched.arm_settle(target, now));
            IMMEDIATE_FLUSH.with(|flag| flag.set(true));
        } else if event == EVENT_OBJECT_LOCATIONCHANGE
            && is_owner
            && pin_window::on_owner_location_change(target_hwnd)
        {
            // 移动/缩放周期内首次产生真实位移后隐藏浮层并暂停期间重绘。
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
}
