// 原生初始化并发门：窗口出现等待始终并行，只限制后续尺寸确认；许可释放不依赖前端。
use std::{
    collections::VecDeque,
    sync::{Condvar, Mutex},
    time::{Duration, Instant},
};

// 门只用于最多五十窗的一轮操作，排队保持FIFO并有两分钟上限。
const QUEUE_BUDGET: Duration = Duration::from_secs(120);
pub struct InitializationGate {
    // limit是本批许可上限；state短锁配合changed唤醒等待，不跨系统调用持锁。
    limit: usize,
    state: Mutex<GateState>,
    changed: Condvar,
}
#[derive(Default)]
struct GateState {
    // active为已发许可，next为递增票号，queue保持等待FIFO顺序。
    active: usize,
    next: u64,
    queue: VecDeque<u64>,
}
// 许可持有期间计入活跃数；成功、报错和提前返回都自动移交许可。
pub struct Permit<'a>(&'a InitializationGate);
impl InitializationGate {
    /// limit 是已校验的1至50并发数。
    pub fn new(limit: usize) -> Self {
        Self {
            limit,
            state: Mutex::default(),
            changed: Condvar::new(),
        }
    }

    /// live 核实原进程仍存活；只有获得许可后才执行尺寸初始化。
    pub fn acquire(&self, live: impl Fn() -> Result<bool, String>) -> Result<Permit<'_>, String> {
        let began = Instant::now();
        let mut state = self.state.lock().map_err(|_| "初始化队列不可用。")?;
        let ticket = state.next;
        state.next += 1;
        state.queue.push_back(ticket);
        loop {
            if state.queue.front() == Some(&ticket) && state.active < self.limit {
                state.queue.pop_front();
                state.active += 1;
                self.changed.notify_all();
                return Ok(Permit(self));
            }
            drop(state);
            let valid = live();
            state = self.state.lock().map_err(|_| "初始化队列不可用。")?;
            if began.elapsed() >= QUEUE_BUDGET || valid != Ok(true) {
                state.queue.retain(|item| *item != ticket);
                self.changed.notify_all();
                return Err(valid
                    .err()
                    .unwrap_or_else(|| "窗口已退出或初始化排队超时。".into()));
            }
            state = self
                .changed
                .wait_timeout(state, Duration::from_millis(250))
                .map_err(|_| "初始化队列不可用。")?
                .0;
        }
    }
}
impl Drop for Permit<'_> {
    fn drop(&mut self) {
        if let Ok(mut state) = self.0.state.lock() {
            state.active = state.active.saturating_sub(1);
            self.0.changed.notify_all();
        }
    }
}

#[cfg(test)]
#[path = "multi_startup_gate_tests.rs"]
mod tests;
