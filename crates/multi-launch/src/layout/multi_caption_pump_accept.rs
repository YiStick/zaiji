//! 标题栏消息泵请求受理与测试同步辅助：管理订阅增删、到期对齐及安全停机清空。

use super::*;
use crate::multi_caption_pin_window as pin_window;

/// 执行本帧已到期且未暂停受管窗口的浮层对齐，并将结果写回调度表。
pub(super) fn flush_due() {
    let now = Instant::now();
    let due = SCHEDULE.with(|items| {
        items
            .try_borrow_mut()
            .ok()
            .map(|mut s| s.take_due(now, crate::multi_caption_pause::paused))
            .unwrap_or_default()
    });
    for owner in due {
        let pid = WATCHES.with(|watches| {
            watches.try_borrow().ok().and_then(|w| {
                w.get(&owner)
                    .filter(|watch| watch.live())
                    .map(|watch| watch.pid)
            })
        });
        let Some(pid) = pid else {
            SCHEDULE.with(|items| {
                if let Ok(mut s) = items.try_borrow_mut() {
                    s.cancel(owner);
                }
            });
            continue;
        };
        let outcome = pin_window::sync_owner(owner as HWND, pid);
        SCHEDULE.with(|items| {
            if let Ok(mut s) = items.try_borrow_mut() {
                s.record(owner, outcome, Instant::now());
            }
        });
    }
}

/// 处理来自工作线程的订阅、退出清理及测试查询请求。
pub(super) fn accept(request: Request) {
    match request {
        Request::Track(owner, pid, dirty) => {
            let added = WATCHES.with(|watches| {
                let Ok(mut watches) = watches.try_borrow_mut() else {
                    return false;
                };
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
                SCHEDULE.with(|items| {
                    if let Ok(mut s) = items.try_borrow_mut() {
                        s.arm_refresh(owner);
                    }
                });
            }
        }
        Request::Shutdown(ack) => {
            SCHEDULE.with(|items| {
                if let Ok(mut s) = items.try_borrow_mut() {
                    s.clear();
                }
            });
            WATCHES.with(|watches| {
                if let Ok(mut w) = watches.try_borrow_mut() {
                    w.clear();
                }
            });
            pin_window::clear_all();
            let _ = ack.send(());
        }
        #[cfg(test)]
        #[cfg(feature = "win32-desktop-tests")]
        Request::Ready(owner, sender) => {
            let ready = WATCHES.with(|w| {
                w.try_borrow()
                    .is_ok_and(|m| m.get(&owner).is_some_and(Watch::live))
            });
            let _ = sender.send(ready);
        }
        #[cfg(test)]
        #[cfg(feature = "win32-desktop-tests")]
        Request::Untrack(owner, ack) => {
            SCHEDULE.with(|items| {
                if let Ok(mut s) = items.try_borrow_mut() {
                    s.cancel(owner);
                }
            });
            WATCHES.with(|watches| {
                if let Ok(mut w) = watches.try_borrow_mut() {
                    w.remove(&owner);
                }
            });
            let _ = ack.send(());
        }
    }
}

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
        super::drain_thread_messages(&mut msg);
        if rx.try_recv().is_ok() {
            return;
        }
        std::thread::sleep(Duration::from_millis(2));
    }
}

#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
pub(crate) fn overlay_for(owner: HWND) -> Option<HWND> {
    pin_window::overlay_hwnd_for(owner as usize).map(|raw| raw as HWND)
}
