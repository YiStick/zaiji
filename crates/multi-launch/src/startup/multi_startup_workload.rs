// 启动任务持有短期工作预算，经事件出口发送忙闲状态，临时降低非必要绘制。
use crate::runtime::MultiEventSink;
use std::sync::{
    Arc, Mutex,
    atomic::{AtomicUsize, Ordering},
};

static ACTIVE: AtomicUsize = AtomicUsize::new(0);
// 开始与结束通知按同一顺序提交，防止最后一窗退出与下一任务开始交错后留下错误空闲事件。
static TRANSITIONS: Mutex<()> = Mutex::new(());
// 通知回调隔离窗口运行时，预算可独立验证，不要求库测试持有完整桌面应用对象。
pub struct Workload(Box<dyn Fn(bool) + Send + Sync>);
impl Workload {
    /// events 为宿主事件出口；多个窗口任务共用预算，最后一个退出时才恢复绘制。
    pub fn begin(events: &Arc<dyn MultiEventSink>) -> Self {
        let sink = Arc::clone(events);
        Self::new(Box::new(move |busy| {
            sink.on_workload_changed(busy);
        }))
    }

    /// notify只发送本客户端忙闲变化；原子计数覆盖跨任务重叠，嵌套预算不重复通知。
    fn new(notify: Box<dyn Fn(bool) + Send + Sync>) -> Self {
        let _transition = TRANSITIONS
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        if ACTIVE.fetch_add(1, Ordering::AcqRel) == 0 {
            notify(true);
        }
        Self(notify)
    }
}
impl Drop for Workload {
    fn drop(&mut self) {
        let _transition = TRANSITIONS
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        if ACTIVE.fetch_sub(1, Ordering::AcqRel) == 1 {
            (self.0)(false);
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
            Workload::new(Box::new(move |busy| events.lock().unwrap().push(busy)))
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
}
