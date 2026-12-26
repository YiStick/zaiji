// 在独立消息线程按游戏进程订阅还原、显示和位置事件，及时同步图钉；不注入或监听键鼠。
use std::{
    cell::RefCell,
    collections::HashMap,
    sync::{OnceLock, mpsc},
    time::{Duration, Instant},
};
use windows_sys::Win32::{
    Foundation::{CloseHandle, HANDLE, HWND, WAIT_TIMEOUT},
    System::Threading::{OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, WaitForSingleObject},
    UI::{
        Accessibility::{HWINEVENTHOOK, SetWinEventHook, UnhookWinEvent},
        WindowsAndMessaging::{
            DispatchMessageW, EVENT_OBJECT_CLOAKED, EVENT_OBJECT_CREATE,
            EVENT_OBJECT_LOCATIONCHANGE, EVENT_OBJECT_SHOW, EVENT_OBJECT_UNCLOAKED,
            EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_MINIMIZEEND, EVENT_SYSTEM_MINIMIZESTART,
            EVENT_SYSTEM_MOVESIZEEND, EVENT_SYSTEM_MOVESIZESTART, GW_OWNER, GetWindow,
            GetWindowThreadProcessId, IsIconic, IsWindow, IsZoomed, MSG, OBJID_WINDOW, PM_REMOVE,
            PeekMessageW, TranslateMessage, WINEVENT_OUTOFCONTEXT,
        },
    },
};

// 只传递窗口值和进程编号跨线程，原生句柄和事件钩子均由消息线程创建、释放。
enum Request {
    // 受管主窗口及刚核实的进程编号。
    Track(usize, u32, bool),
    // 客户端退出时同步清空全部订阅、销毁自绘浮层并恢复已隐藏的原游戏图钉。
    Shutdown(mpsc::Sender<()>),
    // 原生夹具等待事件订阅建立，不在用户构建中提供诊断查询。
    #[cfg(test)]
    #[cfg(feature = "win32-desktop-tests")]
    Ready(usize, mpsc::Sender<bool>),
    // 原生夹具主动解除单个窗口跟踪并等待清理完成。
    #[cfg(test)]
    #[cfg(feature = "win32-desktop-tests")]
    Untrack(usize, mpsc::Sender<()>),
}
static SENDER: OnceLock<Option<mpsc::SyncSender<Request>>> = OnceLock::new();
thread_local! {
    // WATCHES 只保存已核实窗口；SCHEDULE 管理立即刷新、还原复查与异步落位核验。
    static WATCHES: RefCell<HashMap<usize, Watch>> = RefCell::new(HashMap::new());
    static SCHEDULE: RefCell<schedule::CaptionSchedule> = RefCell::new(schedule::CaptionSchedule::default());
}

// 一个受管主窗口及其原进程句柄；进程退出后即失效，PID 重用不会继承旧订阅。
struct Watch {
    // 原主窗口和进程编号；process 保持原进程内核对象的身份。
    owner: HWND,
    pid: u32,
    process: HANDLE,
    // 独立状态机跟踪最小化、最大化与拖动切换，避免最小化误触发还原。
    zoom: crate::multi_window_maximize::ZoomTracker,
    // hooks 只订阅此进程的必要事件，必须在创建它们的消息线程卸载。
    hooks: Vec<HWINEVENTHOOK>,
}
impl Watch {
    // owner、pid 是已核实的受管主窗口；返回仍属于原进程的事件订阅。
    fn new(owner: HWND, pid: u32) -> Option<Self> {
        // SAFETY: 仅申请只读查询与 SYNCHRONIZE 等待权限，空句柄立即返回 None，有效句柄交由 Watch::drop 关闭。
        let process =
            unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | 0x00100000, 0, pid) };
        if process.is_null() {
            return None;
        }
        // SAFETY: IsZoomed 与 IsIconic 只读取主窗当前显示状态，句柄失效时返回零。
        let (iconic, zoomed) = unsafe { (IsIconic(owner) != 0, IsZoomed(owner) != 0) };
        let mut watch = Self {
            owner,
            pid,
            process,
            zoom: crate::multi_window_maximize::ZoomTracker::new(iconic, zoomed),
            hooks: Vec::new(),
        };
        if !watch.live() {
            return None;
        }
        for event in [
            EVENT_SYSTEM_FOREGROUND,
            EVENT_SYSTEM_MINIMIZESTART,
            EVENT_SYSTEM_MINIMIZEEND,
            EVENT_SYSTEM_MOVESIZESTART,
            EVENT_SYSTEM_MOVESIZEEND,
            EVENT_OBJECT_CREATE,
            EVENT_OBJECT_SHOW,
            EVENT_OBJECT_LOCATIONCHANGE,
            EVENT_OBJECT_CLOAKED,
            EVENT_OBJECT_UNCLOAKED,
        ] {
            // SAFETY: 订阅本线程进程外 WINEVENT_OUTOFCONTEXT 回调 events::changed，由 Watch::drop 在同一线程卸载。
            let hook = unsafe {
                SetWinEventHook(
                    event,
                    event,
                    std::ptr::null_mut(),
                    Some(events::changed),
                    pid,
                    0,
                    WINEVENT_OUTOFCONTEXT,
                )
            };
            if hook.is_null() {
                return None;
            }
            watch.hooks.push(hook);
        }
        if !iconic && !zoomed {
            crate::multi_window_maximize::record_normal_if_missing(owner);
        } else if !iconic && zoomed {
            // 恢复托管或订阅延迟时若窗口已处于最大化态，立即触发有界铺满检查。
            crate::multi_window_maximize::on_maximized(owner);
        }
        Some(watch)
    }

    // 委托状态机处理当前窗口事件，返回是否发生缩放态变化及需派发的后台动作。
    pub(super) fn observe_event(
        &mut self,
        event: u32,
        is_owner: bool,
    ) -> (bool, Option<crate::multi_window_maximize::ZoomAction>) {
        // SAFETY: 调用方已通过 live() 核实主窗仍存活，仅读取最小化与最大化状态。
        let (iconic, zoomed) = unsafe { (IsIconic(self.owner) != 0, IsZoomed(self.owner) != 0) };
        self.zoom.step(event, is_owner, iconic, zoomed)
    }

    // 核对原进程仍在运行、原主窗口仍存在且属于原 PID，拒绝旧窗口句柄或 PID 重用。
    fn live(&self) -> bool {
        // pid 是当前主窗口实际所属进程。
        let mut pid = 0;
        // SAFETY: self.process 为 Watch 持有的有效进程句柄，IsWindow 与 GetWindowThreadProcessId 安全容忍已销毁的 HWND。
        unsafe {
            WaitForSingleObject(self.process, 0) == WAIT_TIMEOUT
                && IsWindow(self.owner) != 0
                && GetWindowThreadProcessId(self.owner, &mut pid) != 0
                && pid == self.pid
        }
    }
}
impl Drop for Watch {
    // 消息线程清理已退出目标或结束时，销毁浮层并恢复原图钉、卸载钩子、移除快照并关闭进程句柄。
    fn drop(&mut self) {
        crate::multi_caption_pin_window::remove_owner(self.owner);
        crate::multi_window_maximize::forget(self.owner as usize);
        for hook in &self.hooks {
            // SAFETY: Watch 仅在消息泵线程内创建与析构，*hook 为有效非空的 WinEvent 钩子句柄。
            unsafe {
                UnhookWinEvent(*hook);
            }
        }
        // SAFETY: self.process 由 Watch::new 非空校验后独占持有，析构时仅关闭一次。
        unsafe {
            CloseHandle(self.process);
        }
    }
}

// owner、pid 是调用方刚核实的主窗口，队列有界；后台只新增或替换实际变化的订阅。
pub(crate) fn track(owner: HWND, pid: u32) {
    enqueue(owner, pid, false);
}

/// 直接操作和窗口事件进入同一有界队列，16ms内同一窗口只同步一次。
pub(crate) fn refresh(owner: HWND, pid: u32) {
    enqueue(owner, pid, true);
}

/// 客户端退出时通知后台消息线程同步销毁全部自绘浮层并恢复原游戏图钉，限时等待防阻塞。
pub(crate) fn shutdown() {
    if let Some(Some(sender)) = SENDER.get() {
        let (tx, rx) = mpsc::channel();
        if sender.send(Request::Shutdown(tx)).is_ok() {
            let _ = rx.recv_timeout(Duration::from_millis(500));
        }
    }
}

#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
pub(crate) use pump::{overlay_for, untrack_sync};

/// owner/pid由调用方核实，dirty表示需要合并同步而非立即重入游戏线程。
fn enqueue(owner: HWND, pid: u32, dirty: bool) {
    // sender 在首次有游戏窗口时启动唯一消息线程，后续无需为每个窗口创建线程。
    let sender = SENDER.get_or_init(|| {
        let (sender, receiver) = mpsc::sync_channel(128);
        std::thread::Builder::new()
            .name("game-caption-events".into())
            .spawn(move || pump::run(receiver))
            .ok()?;
        Some(sender)
    });
    if let Some(sender) = sender {
        let _ = sender.try_send(Request::Track(owner as usize, pid, dirty));
    }
}

#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
#[path = "multi_caption_watch_tests.rs"]
pub(crate) mod tests;

#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
#[path = "multi_caption_watch_restore_tests.rs"]
mod restore_tests;

#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
#[path = "multi_caption_watch_dpi_tests.rs"]
mod dpi_tests;

#[path = "multi_caption_events.rs"]
mod events;

#[path = "multi_caption_pump.rs"]
mod pump;

#[path = "multi_caption_schedule.rs"]
mod schedule;
