// 启动任务持有短期工作预算，经事件出口发送忙闲状态，临时降低非必要绘制。
use crate::runtime::MultiEventSink;
use std::{
    cell::{Cell, RefCell},
    sync::{
        Arc, Mutex,
        atomic::{AtomicUsize, Ordering},
    },
};

type NotifyFn = Arc<dyn Fn(bool) + Send + Sync>;

static ACTIVE: AtomicUsize = AtomicUsize::new(0);
// 计数更新短锁与跨线程顺序发射锁分离；同线程回调重入通过线程局部标记防自死锁。
static COUNT_LOCK: Mutex<()> = Mutex::new(());
static EMIT_LOCK: Mutex<bool> = Mutex::new(false);

thread_local! {
    static EMITTING: Cell<bool> = const { Cell::new(false) };
    static REENTRANT_NOTIFY: RefCell<Option<NotifyFn>> = const { RefCell::new(None) };
}

struct EmitGuard;
impl Drop for EmitGuard {
    fn drop(&mut self) {
        EMITTING.with(|flag| flag.set(false));
        REENTRANT_NOTIFY.with(|slot| {
            slot.borrow_mut().take();
        });
    }
}

/// 在计数锁外按最新原子状态顺序发射忙闲变化；若回调同线程重入创建或销毁 Workload，由外层统一收敛发送。
fn dispatch_transition(notify: &NotifyFn) {
    if EMITTING.with(Cell::get) {
        REENTRANT_NOTIFY.with(|slot| {
            *slot.borrow_mut() = Some(Arc::clone(notify));
        });
        return;
    }
    let mut last_emitted = EMIT_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    EMITTING.with(|flag| flag.set(true));
    let _guard = EmitGuard;
    let mut current_fn = Arc::clone(notify);
    loop {
        let now_busy = ACTIVE.load(Ordering::Acquire) != 0;
        if *last_emitted == now_busy {
            break;
        }
        *last_emitted = now_busy;
        current_fn(now_busy);
        if let Some(next_fn) = REENTRANT_NOTIFY.with(|slot| slot.borrow_mut().take()) {
            current_fn = next_fn;
        }
    }
}

// 通知回调隔离窗口运行时，预算可独立验证，不要求库测试持有完整桌面应用对象。
pub struct Workload(NotifyFn);
impl Workload {
    /// events 为宿主事件出口；多个窗口任务共用预算，最后一个退出时才恢复绘制。
    pub fn begin(events: &Arc<dyn MultiEventSink>) -> Self {
        let sink = Arc::clone(events);
        Self::new(Arc::new(move |busy| {
            sink.on_workload_changed(busy);
        }))
    }

    /// notify只发送本客户端忙闲变化；原子计数覆盖跨任务重叠，锁外触发回调避免重入死锁。
    fn new(notify: NotifyFn) -> Self {
        let crossed = {
            let _guard = COUNT_LOCK.lock().unwrap_or_else(|e| e.into_inner());
            ACTIVE.fetch_add(1, Ordering::AcqRel) == 0
        };
        if crossed {
            dispatch_transition(&notify);
        }
        Self(notify)
    }
}
impl Drop for Workload {
    fn drop(&mut self) {
        let crossed = {
            let _guard = COUNT_LOCK.lock().unwrap_or_else(|e| e.into_inner());
            ACTIVE.fetch_sub(1, Ordering::AcqRel) == 1
        };
        if crossed {
            dispatch_transition(&self.0);
        }
    }
}
/// 返回本客户端当前是否有启动任务，供晚挂载的视图同步，不涉及游戏状态。
pub fn get_launch_workload() -> bool {
    ACTIVE.load(Ordering::Acquire) != 0
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Arc, Mutex};

    #[test]
    fn nested_jobs_emit_only_the_outer_busy_and_final_idle() {
        let events = Arc::new(Mutex::new(Vec::new()));
        let begin = || {
            let events = events.clone();
            Workload::new(Arc::new(move |busy| events.lock().unwrap().push(busy)))
        };
        let batch = begin();
        let window = begin();
        assert!(get_launch_workload());
        drop(window);
        assert_eq!(*events.lock().unwrap(), vec![true]);
        assert!(get_launch_workload());
        drop(batch);
        assert!(!get_launch_workload());
        assert_eq!(*events.lock().unwrap(), vec![true, false]);
    }

    #[test]
    fn reentrant_workload_inside_callback_does_not_deadlock() {
        let events = Arc::new(Mutex::new(Vec::new()));
        let events_cb = events.clone();
        let outer = Workload::new(Arc::new(move |busy| {
            events_cb.lock().unwrap().push(busy);
            if busy {
                let inner = Workload::new(Arc::new(|_| {}));
                assert!(get_launch_workload());
                drop(inner);
            }
        }));
        drop(outer);
        assert!(!get_launch_workload());
        assert_eq!(*events.lock().unwrap(), vec![true, false]);
    }
}
