// 原生初始化并发门：窗口出现等待始终并行，只限制后续尺寸确认；许可与排号释放不依赖前端。
use std::{
    collections::VecDeque,
    sync::{Condvar, Mutex},
    time::{Duration, Instant},
};

// 门只用于最多五十窗的一轮操作，排队保持 FIFO 并有两分钟上限。
const QUEUE_BUDGET: Duration = Duration::from_secs(120);

pub struct InitializationGate {
    limit: usize,
    state: Mutex<GateState>,
    changed: Condvar,
}

#[derive(Default)]
struct GateState {
    active: usize,
    next: u64,
    queue: VecDeque<u64>,
}

/// 排队票号 RAII 退队守卫：必须声明在 `MutexGuard` 之前以确保锁先释放、守卫后析构，杜绝同线程重入锁死。
struct QueueTicketGuard<'a> {
    gate: &'a InitializationGate,
    ticket: u64,
    armed: bool,
}

impl Drop for QueueTicketGuard<'_> {
    fn drop(&mut self) {
        if self.armed
            && let Ok(mut state) = self.gate.state.lock()
        {
            state.queue.retain(|&item| item != self.ticket);
            self.gate.changed.notify_all();
        }
    }
}

// 许可持有期间计入活跃数；成功、报错和提前返回都自动移交许可。
pub struct Permit<'a>(&'a InitializationGate);

impl InitializationGate {
    /// limit 是已校验的 1 至 50 并发数。
    pub fn new(limit: usize) -> Self {
        Self {
            limit,
            state: Mutex::default(),
            changed: Condvar::new(),
        }
    }

    /// live 核实原进程仍存活；只有获得许可后才执行尺寸初始化，重获锁后立即复检避免 250ms 漏唤醒。
    pub fn acquire(&self, live: impl Fn() -> Result<bool, String>) -> Result<Permit<'_>, String> {
        let began = Instant::now();
        let mut ticket_guard = QueueTicketGuard {
            gate: self,
            ticket: 0,
            armed: false,
        };
        let mut state = self.state.lock().map_err(|_| "初始化队列不可用。")?;
        let ticket = state.next;
        state.next += 1;
        state.queue.push_back(ticket);
        ticket_guard.ticket = ticket;
        ticket_guard.armed = true;
        loop {
            if state.queue.front() == Some(&ticket) && state.active < self.limit {
                state.queue.pop_front();
                state.active += 1;
                ticket_guard.armed = false;
                self.changed.notify_all();
                return Ok(Permit(self));
            }
            drop(state);
            let valid = live();
            state = self.state.lock().map_err(|_| "初始化队列不可用。")?;
            if began.elapsed() >= QUEUE_BUDGET || valid != Ok(true) {
                state.queue.retain(|&item| item != ticket);
                ticket_guard.armed = false;
                self.changed.notify_all();
                drop(state);
                return Err(valid
                    .err()
                    .unwrap_or_else(|| "窗口已退出或初始化排队超时。".into()));
            }
            if state.queue.front() == Some(&ticket) && state.active < self.limit {
                continue;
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
