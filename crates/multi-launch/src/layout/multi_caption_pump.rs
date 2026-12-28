// 唯一消息线程主循环：按需挂载/卸载全局前景钩子（无受管窗口时立即卸载并进入 0 Hz 阻塞待机）。
use super::{events::foreground_changed, *};
use crate::multi_caption_pin_window as pin_window;

#[path = "multi_caption_pump_accept.rs"]
mod accept_ops;
use accept_ops::{accept, flush_due};
#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
pub(crate) use accept_ops::{overlay_for, untrack_sync};

// RAII 管理全局前景切换事件钩子，无受管窗口或消息线程退出时同线程卸载。
struct GlobalHook(HWINEVENTHOOK);
impl GlobalHook {
    fn install() -> Self {
        // SAFETY: 在专用消息泵线程注册进程外全局前景钩子，析构时同线程 `UnhookWinEvent`。
        Self(unsafe {
            SetWinEventHook(
                EVENT_SYSTEM_FOREGROUND,
                EVENT_SYSTEM_FOREGROUND,
                std::ptr::null_mut(),
                Some(foreground_changed),
                0,
                0,
                WINEVENT_OUTOFCONTEXT,
            )
        })
    }
}
impl Drop for GlobalHook {
    fn drop(&mut self) {
        if !self.0.is_null() {
            // SAFETY: 钩子由当前消息线程创建并同线程卸载。
            unsafe { UnhookWinEvent(self.0) };
        }
    }
}

fn has_active_watches() -> bool {
    WATCHES.with(|w| w.try_borrow().is_ok_and(|m| !m.is_empty()))
}

pub(super) fn drain_thread_messages(message: &mut MSG) {
    for _ in 0..128 {
        // SAFETY: 只泵本线程浮层与事件消息，缓冲区在分发期间有效。
        if unsafe { PeekMessageW(message, std::ptr::null_mut(), 0, 0, PM_REMOVE) } == 0 {
            break;
        }
        // SAFETY: `message` 由 `PeekMessageW` 填充且属于当前消息线程。
        unsafe {
            TranslateMessage(message);
            DispatchMessageW(message);
        }
    }
}

fn arm_recovered(owners: Vec<usize>) {
    if owners.is_empty() {
        return;
    }
    SCHEDULE.with(|items| {
        if let Ok(mut items) = items.try_borrow_mut() {
            for owner in owners {
                items.arm_refresh(owner);
            }
        }
    });
    flush_due();
}

/// 唯一消息线程主循环：有受管窗口时 8ms/16ms 驱动对齐调度，空闲时卸载全局钩子并 0 Hz 阻塞等待。
pub(super) fn run(receiver: mpsc::Receiver<Request>) {
    let _dpi = crate::multi_layout::DpiScope::new().ok();
    let mut fg_hook: Option<GlobalHook> = None;
    let mut cleanup = Instant::now();
    let mut flush = Instant::now();
    let mut message = MSG::default();
    loop {
        if !has_active_watches() {
            if fg_hook.take().is_some() {
                drain_thread_messages(&mut message);
            }
            let Ok(request) = receiver.recv() else {
                break;
            };
            accept(request, &receiver);
        } else {
            if fg_hook.is_none() {
                fg_hook = Some(GlobalHook::install());
            }
            match receiver.recv_timeout(Duration::from_millis(8)) {
                Ok(request) => accept(request, &receiver),
                Err(mpsc::RecvTimeoutError::Timeout) => {}
                Err(mpsc::RecvTimeoutError::Disconnected) => break,
            }
        }
        for _ in 0..63 {
            let Ok(request) = receiver.try_recv() else {
                break;
            };
            accept(request, &receiver);
        }
        let active_now = has_active_watches();
        if active_now && fg_hook.is_none() {
            fg_hook = Some(GlobalHook::install());
            cleanup = Instant::now();
            flush = Instant::now();
            flush_due();
        } else if !active_now {
            fg_hook = None;
            drain_thread_messages(&mut message);
            continue;
        }
        drain_thread_messages(&mut message);
        let immediate = events::take_immediate_flush();
        if flush.elapsed() >= Duration::from_millis(16) || immediate {
            flush_due();
            if immediate {
                arm_recovered(pin_window::recover_stale_hidden());
            }
            flush = Instant::now();
        }
        if cleanup.elapsed() >= Duration::from_secs(1) {
            let dead = WATCHES.with(|watches| {
                let Ok(mut watches) = watches.try_borrow_mut() else {
                    return Vec::new();
                };
                let dead_ids: Vec<usize> = watches
                    .iter()
                    .filter_map(|(&id, watch)| (!watch.live()).then_some(id))
                    .collect();
                let removed: Vec<Watch> = dead_ids
                    .into_iter()
                    .filter_map(|id| watches.remove(&id))
                    .collect();
                SCHEDULE.with(|items| {
                    if let Ok(mut items) = items.try_borrow_mut() {
                        items.retain(|id| watches.contains_key(&id));
                    }
                });
                removed
            });
            drop(dead);
            if !has_active_watches() {
                fg_hook = None;
                drain_thread_messages(&mut message);
                cleanup = Instant::now();
                continue;
            }
            let stale = pin_window::recover_stale_hidden();
            if !stale.is_empty() {
                arm_recovered(stale);
                flush = Instant::now();
            }
            cleanup = Instant::now();
        }
    }
    drop(fg_hook);
    SCHEDULE.with(|items| {
        if let Ok(mut s) = items.try_borrow_mut() {
            s.clear();
        }
    });
    let remaining = WATCHES.with(|watches| {
        watches
            .try_borrow_mut()
            .ok()
            .map(|mut w| std::mem::take(&mut *w))
            .unwrap_or_default()
    });
    drop(remaining);
    pin_window::clear_all();
}
