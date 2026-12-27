// 在独立消息线程按游戏进程订阅还原、显示和位置事件，及时同步图钉；不注入或监听键鼠。
use std::{
    cell::RefCell,
    collections::HashMap,
    sync::{
        OnceLock,
        atomic::{AtomicBool, Ordering},
        mpsc,
    },
    time::{Duration, Instant},
};
use windows_sys::Win32::{
    Foundation::HWND,
    UI::{
        Accessibility::{HWINEVENTHOOK, SetWinEventHook, UnhookWinEvent},
        WindowsAndMessaging::{
            DispatchMessageW, EVENT_OBJECT_CLOAKED, EVENT_OBJECT_CREATE,
            EVENT_OBJECT_LOCATIONCHANGE, EVENT_OBJECT_SHOW, EVENT_OBJECT_UNCLOAKED,
            EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_MINIMIZEEND, EVENT_SYSTEM_MINIMIZESTART,
            EVENT_SYSTEM_MOVESIZEEND, EVENT_SYSTEM_MOVESIZESTART, GW_OWNER, GetWindow,
            GetWindowThreadProcessId, MSG, OBJID_WINDOW, PM_REMOVE, PeekMessageW, TranslateMessage,
            WINEVENT_OUTOFCONTEXT,
        },
    },
};

#[path = "multi_caption_watch_target.rs"]
mod target;
use target::Watch;
#[cfg(test)]
pub(crate) use target::is_managed_game_image;
pub(crate) use target::verify_open_window_process;

// 只传递窗口值和进程编号跨线程，原生句柄和事件钩子均由消息线程创建、释放。
enum Request {
    // 受管主窗口及刚核实的进程编号。
    Track(usize, u32, bool),
    // 客户端退出时同步清空全部订阅、销毁自绘浮层并恢复已隐藏的原游戏图钉（闭合终态门闩）。
    Shutdown(mpsc::Sender<()>),
    // 基准预热或夹具轮次收尾时同步清空当前活跃订阅与浮层，但不闭合终态停机门闩。
    ClearAll(mpsc::Sender<()>),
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
/// 停机门闩：置位后拒绝一切迟到 `track`/`refresh` 入队与受理，防止退出后重挂订阅隐藏原游戏图钉。
pub(super) static SHUTTING_DOWN: AtomicBool = AtomicBool::new(false);
thread_local! {
    // WATCHES 只保存已核实窗口；SCHEDULE 管理立即刷新、还原复查与异步落位核验。
    static WATCHES: RefCell<HashMap<usize, Watch>> = RefCell::new(HashMap::new());
    static SCHEDULE: RefCell<schedule::CaptionSchedule> = RefCell::new(schedule::CaptionSchedule::default());
}

// owner、pid 是调用方刚核实的主窗口，队列有界；后台只新增或替换实际变化的订阅。
pub(crate) fn track(owner: HWND, pid: u32) {
    enqueue(owner, pid, false);
}

/// 直接操作和窗口事件进入同一有界队列，16ms内同一窗口只同步一次。
pub(crate) fn refresh(owner: HWND, pid: u32) {
    enqueue(owner, pid, true);
}

/// 客户端退出时先闭合停机门闩，再通知后台消息线程排空队列、销毁浮层并恢复原游戏图钉。
pub(crate) fn shutdown() {
    SHUTTING_DOWN.store(true, Ordering::SeqCst);
    if let Some(Some(sender)) = SENDER.get() {
        let (tx, rx) = mpsc::channel();
        if sender.send(Request::Shutdown(tx)).is_ok() {
            let _ = rx.recv_timeout(Duration::from_millis(500));
        }
    }
}

/// 仅供离屏基准/夹具轮次收尾时清空当前活跃订阅与自绘浮层，不锁死进程终态停机门闩。
pub(crate) fn clear_all_sync() {
    if SHUTTING_DOWN.load(Ordering::SeqCst) {
        return;
    }
    if let Some(Some(sender)) = SENDER.get() {
        let (tx, rx) = mpsc::channel();
        if sender.send(Request::ClearAll(tx)).is_ok() {
            let _ = rx.recv_timeout(Duration::from_millis(500));
        }
    }
}

#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
pub(crate) use pump::{overlay_for, untrack_sync};

/// 在给定停机门闩未闭合时向有界队列投递 `Track` 请求；门闩闭合后立即拒绝入队。
fn try_enqueue_with_latch(
    latch: &AtomicBool,
    sender: &mpsc::SyncSender<Request>,
    owner: usize,
    pid: u32,
    dirty: bool,
) -> bool {
    if latch.load(Ordering::SeqCst) {
        return false;
    }
    sender.try_send(Request::Track(owner, pid, dirty)).is_ok()
}

/// owner/pid由调用方核实，dirty表示需要合并同步而非立即重入游戏线程；停机门闩闭合后静默丢弃。
fn enqueue(owner: HWND, pid: u32, dirty: bool) {
    if SHUTTING_DOWN.load(Ordering::SeqCst) {
        return;
    }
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
        let _ = try_enqueue_with_latch(&SHUTTING_DOWN, sender, owner as usize, pid, dirty);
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
