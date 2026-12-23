// 在当前工作线程订阅指定进程的窗口事件并泵消息；回调只唤醒观察，不操作游戏或跨线程传递钩子。
use std::{marker::PhantomData, rc::Rc, time::Duration};
use windows_sys::Win32::{
    Foundation::{WAIT_FAILED, WAIT_TIMEOUT},
    UI::{
        Accessibility::{HWINEVENTHOOK, SetWinEventHook, UnhookWinEvent},
        WindowsAndMessaging::{
            DispatchMessageW, EVENT_OBJECT_CREATE, EVENT_OBJECT_LOCATIONCHANGE, EVENT_OBJECT_SHOW,
            EVENT_OBJECT_UNCLOAKED, MSG, MWMO_INPUTAVAILABLE, MsgWaitForMultipleObjectsEx,
            PM_REMOVE, PeekMessageW, QS_ALLINPUT, TranslateMessage, WINEVENT_OUTOFCONTEXT,
        },
    },
};

#[path = "multi_window_signal_events.rs"]
mod events;
pub(crate) use events::Evidence;

// 单次最多清理的消息数，避免事件风暴使业务超时检查饥饿。
const MAX_PUMP_MESSAGES: usize = 128;

/// 有效事件、真实定时兜底及系统失败分别计数，普通线程消息不能冒充窗口事件。
#[derive(Default)]
pub(crate) struct Wake {
    pub event: bool,
    pub timed_out: bool,
    pub failed: bool,
}

// 钩子必须在创建它的同一工作线程等待和释放；Rc 标记禁止 Send/Sync。
pub struct WindowSignal {
    // 四类事件均限制在目标进程；失败时保留已成功的订阅并使用定时查询兜底。
    hooks: Vec<HWINEVENTHOOK>,
    listener: events::Listener,
    thread_bound: PhantomData<Rc<()>>,
}

impl WindowSignal {
    /// pid 是已核实的原进程；先订阅再检查窗口，可避免漏掉首次显示事件。
    /// 返回当前线程拥有的订阅，订阅失败不伪造成功事件，等待仍有定时兜底。
    pub fn subscribe(pid: u32) -> Self {
        // hooks 只记录需要在当前线程卸载的有效系统句柄。
        let mut hooks = Vec::new();
        let listener = events::Listener::default();
        for event in [
            EVENT_OBJECT_CREATE,
            EVENT_OBJECT_SHOW,
            EVENT_OBJECT_LOCATIONCHANGE,
            EVENT_OBJECT_UNCLOAKED,
        ] {
            // SAFETY: 回调具有系统约定和静态生命周期，不持有借用数据；事件限制在给定 PID。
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
            if !hook.is_null() {
                listener.attach(hook);
                hooks.push(hook);
            }
        }
        Self {
            hooks,
            listener,
            thread_bound: PhantomData,
        }
    }

    /// 是否至少建立一条进程事件订阅，供区分事件与纯定时兜底。
    pub fn available(&self) -> bool {
        !self.hooks.is_empty()
    }

    /// 仅对已核实的主窗口提取事件证据，事件不能替代实际就绪条件。
    pub(crate) fn evidence(&self, hwnd: windows_sys::Win32::Foundation::HWND) -> Evidence {
        self.listener.evidence(hwnd)
    }

    /// milliseconds 是本轮观察的最长等待；收到消息即可返回，调用方仍须重测真实状态。
    /// 返回是否收到消息；没有钩子或系统等待失败时按请求时长睡眠，不忙循环。
    pub fn wait(&self, milliseconds: u64) -> bool {
        self.wait_report(milliseconds).event
    }

    /// 区分真实超时、失败兜底与有效事件，计时仍由调用方独立度量。
    pub(crate) fn wait_report(&self, milliseconds: u64) -> Wake {
        if self.hooks.is_empty() {
            std::thread::sleep(Duration::from_millis(milliseconds));
            return Wake {
                timed_out: true,
                ..Default::default()
            };
        }
        let before = self.listener.count();
        // timeout 是系统接口允许的有界毫秒值；result 不代表游戏已接受请求。
        let timeout = u32::try_from(milliseconds).unwrap_or(u32::MAX - 1);
        // SAFETY: 零句柄数配合空数组合法，仅等待本线程消息；不借用外部指针。
        let result = unsafe {
            MsgWaitForMultipleObjectsEx(
                0,
                std::ptr::null(),
                timeout,
                QS_ALLINPUT,
                MWMO_INPUTAVAILABLE,
            )
        };
        if result == WAIT_FAILED {
            std::thread::sleep(Duration::from_millis(milliseconds));
            return Wake {
                timed_out: true,
                failed: true,
                event: false,
            };
        }
        // message 缓冲区在所有系统调用期间有效；消息泵使进程外 WinEvent 回调在本线程交付。
        let mut message = MSG::default();
        for _ in 0..MAX_PUMP_MESSAGES {
            // SAFETY: message 指针有效，仅读取并分发当前工作线程队列，不监听或合成输入。
            if unsafe { PeekMessageW(&mut message, std::ptr::null_mut(), 0, 0, PM_REMOVE) } == 0 {
                break;
            }
            // SAFETY: 分发刚从当前线程队列读取的系统消息，缓冲区仍存活。
            unsafe {
                TranslateMessage(&message);
                DispatchMessageW(&message);
            }
        }
        Wake {
            event: self.listener.count() > before,
            timed_out: result == WAIT_TIMEOUT,
            failed: false,
        }
    }
}

impl Drop for WindowSignal {
    // 只卸载当前对象创建的钩子；线程绑定标记确保释放与注册位于同一线程。
    fn drop(&mut self) {
        for hook in &self.hooks {
            self.listener.detach(*hook);
            // SAFETY: hook 是本对象拥有且尚未卸载的 WinEvent 钩子。
            unsafe {
                UnhookWinEvent(*hook);
            }
        }
    }
}
