//! 扫码绑定后台任务的进程内核句柄保活、可中断 `Condvar` 取消信号、加锁读档与去重键 RAII 守卫。

use crate::{
    multi_account_store::{self as store, AccountFile},
    runtime::MultiServices,
};
use std::{
    collections::HashMap,
    sync::{Arc, Condvar, Mutex},
    thread::JoinHandle,
    time::{Duration, Instant},
};
use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
use windows_sys::Win32::System::Threading::{OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};

/// 两次连续读取同一稳定身份后才落盘完成绑定，避免读取初始化中的暂态对象。
#[derive(Default)]
pub(crate) struct StableRole {
    previous: Option<(u64, u64)>,
    count: u8,
}

impl StableRole {
    pub fn observe(&mut self, role: Option<&crate::multi_account_store::AccountRole>) -> bool {
        let identity = role.map(|role| (role.server_id, role.short_id));
        if identity.is_some() && identity == self.previous {
            self.count = self.count.saturating_add(1);
        } else {
            self.previous = identity;
            self.count = u8::from(identity.is_some());
        }
        self.count >= 2
    }
}

/// 按规范锁序加锁读取 `accounts.json`，消除与并发保存的 `os error 5/32` 竞争。
#[rustfmt::skip]
pub(super) fn load_accounts_locked(services: &MultiServices) -> Result<AccountFile, String> {
    let _guard = services.account.0.lock().map_err(|_| "账号档案暂不可用。")?;
    let root = store::root(&services.paths);
    let _lock = store::lock(&root)?;
    store::load(&root)
}

/// 跨线程可中断取消信号，替代不可唤醒的固定 `thread::sleep(60s / 2s)`。
#[derive(Default)]
pub(crate) struct CancelSignal {
    stopped: Mutex<bool>,
    changed: Condvar,
}

impl CancelSignal {
    pub(crate) fn cancel(&self) {
        if let Ok(mut guard) = self.stopped.lock() {
            *guard = true;
            self.changed.notify_all();
        }
    }

    pub(crate) fn is_cancelled(&self) -> bool {
        self.stopped.lock().map(|g| *g).unwrap_or(true)
    }

    #[rustfmt::skip]
    pub(crate) fn wait_for(&self, duration: Duration) -> bool {
        let deadline = Instant::now() + duration;
        let Ok(mut guard) = self.stopped.lock() else { return true; };
        while !*guard {
            let Some(rem) = deadline.checked_duration_since(Instant::now()).filter(|d| !d.is_zero()) else {
                return false;
            };
            let Ok((next, _)) = self.changed.wait_timeout(guard, rem) else { return true; };
            guard = next;
        }
        true
    }
}

/// RAII 去重键与提醒取消守卫：无论正常结束还是 panic 展开均确保清理任务键并唤醒提醒线程。
pub(super) struct WatchKeyGuard {
    pub(super) services: MultiServices,
    pub(super) key: String,
    pub(super) reminder_cancel: Arc<CancelSignal>,
}

impl Drop for WatchKeyGuard {
    fn drop(&mut self) {
        self.reminder_cancel.cancel();
        self.services.binding_watch.unregister(&self.key);
    }
}

/// 持有目标绑定游戏进程的只读内核句柄，确保监控存续期内 Windows 内核绝不将该 PID 分配给新进程。
pub(crate) struct PinnedProcessHandle(HANDLE);

// SAFETY: Win32 进程内核句柄为进程级句柄表索引，跨线程只读持有与单次 `CloseHandle` 线程安全。
unsafe impl Send for PinnedProcessHandle {}

impl PinnedProcessHandle {
    pub(crate) fn open_readonly(pid: u32) -> Option<Self> {
        // SAFETY: 仅申请只读 `PROCESS_QUERY_LIMITED_INFORMATION | SYNCHRONIZE`，对游戏运行零副作用。
        let handle =
            unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | 0x0010_0000, 0, pid) };
        (!handle.is_null()).then_some(Self(handle))
    }
}

impl Drop for PinnedProcessHandle {
    fn drop(&mut self) {
        if !self.0.is_null() {
            // SAFETY: `self.0` 由 `open_readonly` 非空校验后独占持有，析构时仅关闭一次。
            unsafe { CloseHandle(self.0) };
        }
    }
}

#[rustfmt::skip]
struct TaskSignals { task: Arc<CancelSignal>, reminder: Arc<CancelSignal> }

#[derive(Default)]
struct WatchRegistry {
    shutting_down: bool,
    tasks: HashMap<String, TaskSignals>,
    handles: Vec<JoinHandle<()>>,
}

/// 管理所有活跃扫码绑定后台监听任务的去重键、主取消信号、60s 提醒取消信号与线程句柄。
#[derive(Default)]
pub struct BindingWatchState(Mutex<WatchRegistry>);

impl BindingWatchState {
    #[rustfmt::skip]
    pub(crate) fn try_register(&self, key: String) -> Option<(Arc<CancelSignal>, Arc<CancelSignal>)> {
        let mut reg = self.0.lock().unwrap_or_else(|e| e.into_inner());
        reg.handles.retain(|h| !h.is_finished());
        if reg.shutting_down || reg.tasks.contains_key(&key) { return None; }
        let (task, reminder) = (Arc::new(CancelSignal::default()), Arc::new(CancelSignal::default()));
        reg.tasks.insert(key, TaskSignals { task: task.clone(), reminder: reminder.clone() });
        Some((task, reminder))
    }

    pub(crate) fn push_handle(&self, handle: JoinHandle<()>) {
        let mut reg = self.0.lock().unwrap_or_else(|e| e.into_inner());
        reg.handles.retain(|h| !h.is_finished());
        reg.handles.push(handle);
    }

    pub(crate) fn unregister(&self, key: &str) {
        if let Some(sigs) = self
            .0
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .tasks
            .remove(key)
        {
            sigs.task.cancel();
            sigs.reminder.cancel();
        }
    }

    /// 判断指定 `(account_id, window_id)` 是否存在正在运行中的后台扫码绑定监听任务。
    pub(crate) fn is_watching(&self, account_id: &str, window_id: &str) -> bool {
        let norm = crate::multi_launch::normalize_id;
        let (Ok(acct), Ok(wid)) = (norm(account_id), norm(window_id)) else {
            return false;
        };
        let reg = self.0.lock().unwrap_or_else(|e| e.into_inner());
        !reg.shutting_down && reg.tasks.contains_key(&format!("{acct}:{wid}"))
    }

    /// 判断指定 `account_id` 是否有任何在途后台扫码绑定监听任务。
    pub(crate) fn is_watching_account(&self, account_id: &str) -> bool {
        let Ok(acct) = crate::multi_launch::normalize_id(account_id) else {
            return false;
        };
        let (prefix, reg) = (
            format!("{acct}:"),
            self.0.lock().unwrap_or_else(|e| e.into_inner()),
        );
        !reg.shutting_down && reg.tasks.keys().any(|k| k.starts_with(&prefix))
    }

    /// 广播取消全部后台绑定监听与 60s 提醒等待线程，并回收已唤醒的线程句柄。
    pub fn shutdown(&self) {
        let handles = {
            let mut reg = self.0.lock().unwrap_or_else(|e| e.into_inner());
            reg.shutting_down = true;
            for sigs in reg.tasks.values() {
                sigs.task.cancel();
                sigs.reminder.cancel();
            }
            reg.tasks.clear();
            std::mem::take(&mut reg.handles)
        };
        let current_id = std::thread::current().id();
        for handle in handles {
            if handle.thread().id() != current_id {
                let _ = handle.join();
            }
        }
    }
}

impl Drop for BindingWatchState {
    fn drop(&mut self) {
        let reg = self.0.lock().unwrap_or_else(|e| e.into_inner());
        for sigs in reg.tasks.values() {
            sigs.task.cancel();
            sigs.reminder.cancel();
        }
    }
}
