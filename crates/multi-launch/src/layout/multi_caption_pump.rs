// 唯一消息线程主循环：挂载全局前景钩子、泵送浮层与事件消息、驱动对齐调度及请求受理。
use super::{events::foreground_changed, *};
use crate::multi_caption_pin_window as pin_window;

// RAII 管理全局前景切换事件钩子，消息线程退出时同线程卸载。
struct GlobalHook(HWINEVENTHOOK);
impl Drop for GlobalHook {
    fn drop(&mut self) {
        if !self.0.is_null() {
            // SAFETY: 钩子由当前消息线程创建并同线程卸载。
            unsafe { UnhookWinEvent(self.0) };
        }
    }
}

/// 唯一消息线程主循环：泵送浮层窗口消息、驱动有界对齐调度并定期清理失效订阅。
pub(super) fn run(receiver: mpsc::Receiver<Request>) {
    let _dpi = crate::multi_layout::DpiScope::new().ok();
    // 注册全局进程外前景切换钩子，切窗时即时更新所有浮层的失焦淡化与 Z 序。
    let _fg_hook = GlobalHook(unsafe {
        SetWinEventHook(
            EVENT_SYSTEM_FOREGROUND,
            EVENT_SYSTEM_FOREGROUND,
            std::ptr::null_mut(),
            Some(foreground_changed),
            0,
            0,
            WINEVENT_OUTOFCONTEXT,
        )
    });
    let mut cleanup = Instant::now();
    let mut flush = Instant::now();
    let mut message = MSG::default();
    loop {
        match receiver.recv_timeout(Duration::from_millis(8)) {
            Ok(request) => accept(request),
            Err(mpsc::RecvTimeoutError::Timeout) => {}
            Err(mpsc::RecvTimeoutError::Disconnected) => break,
        }
        for _ in 0..63 {
            let Ok(request) = receiver.try_recv() else {
                break;
            };
            accept(request);
        }
        for _ in 0..128 {
            // SAFETY: 只泵本线程浮层与事件消息，缓冲区在分发期间有效。
            if unsafe { PeekMessageW(&mut message, std::ptr::null_mut(), 0, 0, PM_REMOVE) } == 0 {
                break;
            }
            unsafe {
                TranslateMessage(&message);
                DispatchMessageW(&message);
            }
        }
        let immediate = events::take_immediate_flush();
        if flush.elapsed() >= Duration::from_millis(16) || immediate {
            flush_due();
            if immediate {
                // 某窗口拖动或缩放结束后立即复核兄弟窗口的遮挡显隐，避免延迟 1 秒才恢复。
                let recovered = pin_window::recover_stale_hidden();
                if !recovered.is_empty() {
                    SCHEDULE.with(|items| {
                        let mut items = items.borrow_mut();
                        for owner in recovered {
                            items.arm_refresh(owner);
                        }
                    });
                    flush_due();
                }
            }
            flush = Instant::now();
        }
        if cleanup.elapsed() >= Duration::from_secs(1) {
            WATCHES.with(|watches| {
                let mut watches = watches.borrow_mut();
                watches.retain(|_, watch| watch.live());
                SCHEDULE.with(|items| items.borrow_mut().retain(|id| watches.contains_key(&id)));
            });
            // 自愈因丢失 MOVESIZEEND 或瞬态查询失败而滞留隐藏的图钉浮层。
            let stale = pin_window::recover_stale_hidden();
            if !stale.is_empty() {
                SCHEDULE.with(|items| {
                    let mut items = items.borrow_mut();
                    for owner in stale {
                        items.arm_refresh(owner);
                    }
                });
                flush_due();
                flush = Instant::now();
            }
            cleanup = Instant::now();
        }
    }
    SCHEDULE.with(|items| items.borrow_mut().clear());
    WATCHES.with(|watches| watches.borrow_mut().clear());
    pin_window::clear_all();
}

/// 执行本帧已到期且未暂停受管窗口的浮层对齐，并将结果写回调度表。
fn flush_due() {
    let now = Instant::now();
    let due = SCHEDULE.with(|items| {
        items
            .borrow_mut()
            .take_due(now, crate::multi_caption_pause::paused)
    });
    for owner in due {
        let pid = WATCHES.with(|watches| {
            watches
                .borrow()
                .get(&owner)
                .filter(|watch| watch.live())
                .map(|watch| watch.pid)
        });
        let Some(pid) = pid else {
            SCHEDULE.with(|items| items.borrow_mut().cancel(owner));
            continue;
        };
        let outcome = pin_window::sync_owner(owner as HWND, pid);
        SCHEDULE.with(|items| items.borrow_mut().record(owner, outcome, Instant::now()));
    }
}

/// 处理来自工作线程的订阅、退出清理及测试查询请求。
fn accept(request: Request) {
    match request {
        Request::Track(owner, pid, dirty) => {
            let added = WATCHES.with(|watches| {
                let mut watches = watches.borrow_mut();
                if watches
                    .get(&owner)
                    .is_some_and(|w| w.pid == pid && w.live())
                {
                    return false;
                }
                watches.remove(&owner);
                if watches.len() < 128
                    && let Some(watch) = Watch::new(owner as HWND, pid)
                {
                    watches.insert(owner, watch);
                    return true;
                }
                false
            });
            if added || dirty {
                SCHEDULE.with(|items| items.borrow_mut().arm_refresh(owner));
            }
        }
        Request::Shutdown(ack) => {
            SCHEDULE.with(|items| items.borrow_mut().clear());
            WATCHES.with(|watches| watches.borrow_mut().clear());
            pin_window::clear_all();
            let _ = ack.send(());
        }
        #[cfg(test)]
        #[cfg(feature = "win32-desktop-tests")]
        Request::Ready(owner, sender) => {
            let ready = WATCHES.with(|w| w.borrow().get(&owner).is_some_and(Watch::live));
            let _ = sender.send(ready);
        }
        #[cfg(test)]
        #[cfg(feature = "win32-desktop-tests")]
        Request::Untrack(owner, ack) => {
            SCHEDULE.with(|items| items.borrow_mut().cancel(owner));
            WATCHES.with(|watches| {
                watches.borrow_mut().remove(&owner);
            });
            let _ = ack.send(());
        }
    }
}

/// 测试辅助：解除单个主窗订阅，并在等待清理期间持续泵送本线程消息避免阻塞 WM_GETTITLEBARINFOEX。
#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
pub(crate) fn untrack_sync(owner: HWND) {
    let Some(Some(sender)) = SENDER.get() else {
        return;
    };
    let (tx, rx) = mpsc::channel();
    if sender.send(Request::Untrack(owner as usize, tx)).is_err() {
        return;
    }
    let started = Instant::now();
    let mut msg = MSG::default();
    while started.elapsed() < Duration::from_secs(1) {
        while unsafe { PeekMessageW(&mut msg, std::ptr::null_mut(), 0, 0, PM_REMOVE) } != 0 {
            unsafe {
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        }
        if rx.try_recv().is_ok() {
            return;
        }
        std::thread::sleep(Duration::from_millis(2));
    }
}

/// 测试辅助：非阻塞查询当前为 owner 维护的自绘浮层窗口句柄。
#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
pub(crate) fn overlay_for(owner: HWND) -> Option<HWND> {
    pin_window::overlay_hwnd_for(owner as usize).map(|raw| raw as HWND)
}
