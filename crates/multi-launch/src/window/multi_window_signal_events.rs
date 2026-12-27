// 每个观察任务独立接收进程限定事件，只保存有界临时窗口值；回调绝不改变游戏状态。
use std::{
    cell::RefCell,
    collections::{HashMap, VecDeque},
    panic::{AssertUnwindSafe, catch_unwind},
    rc::{Rc, Weak},
};
use windows_sys::Win32::{
    Foundation::HWND,
    System::SystemInformation::GetTickCount,
    UI::{Accessibility::HWINEVENTHOOK, WindowsAndMessaging::OBJID_WINDOW},
};

type Shared = Rc<RefCell<State>>;
thread_local! {
    // 同一消息线程按钩子路由到独立任务，不把其他订阅的消息误记为本任务事件。
    static LISTENERS: RefCell<HashMap<usize, Weak<RefCell<State>>>> = RefCell::new(HashMap::new());
}
#[derive(Default)]
struct State {
    // count用于识别有效事件唤醒，history最多保留64条，不输出裸句柄。
    count: u64,
    history: VecDeque<Event>,
}
struct Event {
    // 系统事件时刻是32位毫秒，需要按回绕规则计算；delivery是回调实际执行时刻。
    hwnd: usize,
    generated: u32,
    delivery_ms: u32,
}
#[derive(Default)]
pub(crate) struct Evidence {
    // 下列是候选主窗口的事件证据，事件本身不能证明窗口在该时刻已满足就绪条件。
    pub count: usize,
    pub age_ms: Option<u32>,
    pub delivery_ms: Option<u32>,
}
#[derive(Default)]
pub(super) struct Listener {
    state: Shared,
}
impl Listener {
    /// hook由当前WindowSignal拥有，注册后同线程回调通过弱引用定位当前任务。
    pub fn attach(&self, hook: HWINEVENTHOOK) {
        LISTENERS.with(|items| {
            if let Ok(mut items) = items.try_borrow_mut() {
                items.insert(hook as usize, Rc::downgrade(&self.state));
            }
        });
    }
    /// 卸载前移除路由，晚到回调不能进入下一轮任务。
    pub fn detach(&self, hook: HWINEVENTHOOK) {
        LISTENERS.with(|items| {
            if let Ok(mut items) = items.try_borrow_mut() {
                items.remove(&(hook as usize));
            }
        });
    }
    /// 有效窗口事件累计数，不包括普通消息、控件子项或其他订阅的事件。
    pub fn count(&self) -> u64 {
        self.state.try_borrow().map_or(0, |state| state.count)
    }
    /// hwnd是已经实测符合主窗口条件的候选；只输出年龄和投递延迟，不输出事件句柄。
    pub fn evidence(&self, hwnd: HWND) -> Evidence {
        let Ok(state) = self.state.try_borrow() else {
            return Evidence::default();
        };
        let matches: Vec<_> = state
            .history
            .iter()
            .filter(|event| event.hwnd == hwnd as usize)
            .collect();
        // SAFETY：无指针，只读单调系统毫秒；wrapping_sub正确处理DWORD回绕。
        let now = unsafe { GetTickCount() };
        Evidence {
            count: matches.len(),
            age_ms: matches
                .last()
                .map(|event| now.wrapping_sub(event.generated))
                .filter(|age| *age <= 60000),
            delivery_ms: matches.iter().map(|event| event.delivery_ms).max(),
        }
    }
}

/// 系统回调只记录目标进程窗口自身的事件；全程 `try_borrow` + `catch_unwind` 防止跨 FFI 展开。
// SAFETY: 签名符合 Win32 WINEVENTPROC 调用约定，仅在注册钩子的消息线程内非阻塞访问 LISTENERS。
pub(super) unsafe extern "system" fn changed(
    hook: HWINEVENTHOOK,
    _: u32,
    hwnd: HWND,
    object: i32,
    child: i32,
    _: u32,
    time: u32,
) {
    let _ = catch_unwind(AssertUnwindSafe(|| {
        if hwnd.is_null() || object != OBJID_WINDOW || child != 0 {
            return;
        }
        let state = LISTENERS.with(|items| {
            items
                .try_borrow()
                .ok()
                .and_then(|map| map.get(&(hook as usize)).and_then(Weak::upgrade))
        });
        if let Some(state) = state
            && let Ok(mut state) = state.try_borrow_mut()
        {
            state.count = state.count.saturating_add(1);
            // SAFETY：只读系统单调时钟，过期或伪造时刻不保存成有效延迟。
            let delivery = unsafe { GetTickCount() }.wrapping_sub(time);
            if delivery > 60000 {
                return;
            }
            if state.history.len() == 64 {
                state.history.pop_front();
            }
            state.history.push_back(Event {
                hwnd: hwnd as usize,
                generated: time,
                delivery_ms: delivery,
            });
        }
    }));
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn events_are_filtered_and_detached_routes_cannot_update_a_new_task() {
        let listener = Listener::default();
        let hook = usize::MAX as HWINEVENTHOOK;
        let hwnd = 1usize as HWND;
        listener.attach(hook);
        // SAFETY：调用本模块回调，不调用系统事件分发；临时窗口值只作为相等性键。
        unsafe {
            let time = GetTickCount();
            changed(hook, 0, hwnd, -4, 0, 0, time);
            assert_eq!(listener.count(), 0);
            changed(hook, 0, hwnd, OBJID_WINDOW, 1, 0, time);
            assert_eq!(listener.count(), 0);
            for _ in 0..70 {
                changed(hook, 0, hwnd, OBJID_WINDOW, 0, 0, time);
            }
            assert_eq!(listener.count(), 70);
            assert_eq!(listener.evidence(hwnd).count, 64);
            listener.detach(hook);
            changed(hook, 0, hwnd, OBJID_WINDOW, 0, 0, time);
            assert_eq!(listener.count(), 70);
        }
    }
}
