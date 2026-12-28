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

/// 订阅替换前置判定结果，确保 `Watch::new` 与旧 `Watch::drop` 均在 `WATCHES` 借用外执行。
enum TrackPlan {
    AlreadyLive,
    Blocked(Option<Watch>),
    Replace(Option<Watch>),
}

/// 在 `WATCHES` 借用外插入已构建的 `Watch`，任何被替换或因容量超限未能插入的实例均在借用外析构。
#[rustfmt::skip]
fn try_insert_watch_outside_borrow(owner: usize, watch: Watch, latch: &AtomicBool) -> bool {
    if latch.load(Ordering::SeqCst) { drop(watch); return false; }
    let mut leftover = None;
    let inserted = WATCHES.with(|watches| {
        let Ok(mut w) = watches.try_borrow_mut() else { leftover = Some(watch); return false; };
        if w.len() >= 128 && !w.contains_key(&owner) { leftover = Some(watch); return false; }
        leftover = w.insert(owner, watch);
        true
    });
    drop(leftover);
    inserted
}

/// 排空积压队列、在 `RefCell` 借用外析构全部订阅并清空浮层；`terminal` 为真时闭合停机门闩。
#[rustfmt::skip]
fn drain_and_clear_all(ack: mpsc::Sender<()>, receiver: &mpsc::Receiver<Request>, latch: &AtomicBool, terminal: bool) {
    if terminal { latch.store(true, Ordering::SeqCst); }
    let mut acks = vec![ack];
    while let Ok(pending) = receiver.try_recv() {
        match pending {
            Request::Track(..) => {}
            Request::Shutdown(extra) => { latch.store(true, Ordering::SeqCst); acks.push(extra); }
            Request::ClearAll(extra) => acks.push(extra),
            #[cfg(test)] #[cfg(feature = "win32-desktop-tests")]
            Request::Ready(_, sender) => { let _ = sender.send(false); }
            #[cfg(test)] #[cfg(feature = "win32-desktop-tests")]
            Request::Untrack(_, extra) => acks.push(extra),
        }
    }
    SCHEDULE.with(|items| { if let Ok(mut s) = items.try_borrow_mut() { s.clear(); } });
    let drained = WATCHES.with(|w| w.try_borrow_mut().ok().map(|mut m| std::mem::take(&mut *m)).unwrap_or_default());
    drop(drained);
    pin_window::clear_all();
    let mut msg = MSG::default();
    super::drain_thread_messages(&mut msg);
    for pending_ack in acks { let _ = pending_ack.send(()); }
}

/// 处理来自工作线程的订阅、退出清理及测试查询请求（绑定进程全局停机门闩）。
pub(super) fn accept(request: Request, receiver: &mpsc::Receiver<Request>) {
    accept_with_latch(request, receiver, &SHUTTING_DOWN);
}

/// 使用指定停机门闩受理单条请求（绝不跨 Win32 创建/销毁调用持 `RefCell` 借用，便于单测隔离验证）。
pub(super) fn accept_with_latch(
    request: Request,
    receiver: &mpsc::Receiver<Request>,
    latch: &AtomicBool,
) {
    match request {
        Request::Track(owner, pid, dirty) => {
            if latch.load(Ordering::SeqCst) {
                return;
            }
            let plan = WATCHES.with(|watches| {
                let Ok(mut w) = watches.try_borrow_mut() else {
                    return TrackPlan::Blocked(None);
                };
                if w.get(&owner)
                    .is_some_and(|cur| cur.pid == pid && cur.live())
                {
                    return TrackPlan::AlreadyLive;
                }
                let old = w.remove(&owner);
                if w.len() >= 128 {
                    TrackPlan::Blocked(old)
                } else {
                    TrackPlan::Replace(old)
                }
            });
            let (was_live, active) = match plan {
                TrackPlan::AlreadyLive => (true, true),
                TrackPlan::Blocked(old) => {
                    drop(old);
                    (false, false)
                }
                TrackPlan::Replace(old) => {
                    drop(old);
                    let ok = !latch.load(Ordering::SeqCst)
                        && Watch::new(owner as HWND, pid)
                            .is_some_and(|w| try_insert_watch_outside_borrow(owner, w, latch));
                    (false, ok)
                }
            };
            if !latch.load(Ordering::SeqCst) && active && (!was_live || dirty) {
                SCHEDULE.with(|items| {
                    if let Ok(mut s) = items.try_borrow_mut() {
                        s.arm_refresh(owner);
                    }
                });
            }
        }
        Request::Shutdown(ack) => drain_and_clear_all(ack, receiver, latch, true),
        Request::ClearAll(ack) => drain_and_clear_all(ack, receiver, latch, false),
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
            let removed =
                WATCHES.with(|w| w.try_borrow_mut().ok().and_then(|mut m| m.remove(&owner)));
            drop(removed);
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

#[cfg(test)]
#[path = "multi_caption_shutdown_tests.rs"]
mod shutdown_latch_tests;
