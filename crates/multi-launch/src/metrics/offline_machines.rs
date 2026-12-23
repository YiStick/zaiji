//! 离线虚拟状态机驱动：复用真实创建队列、窗口发现与并发门逻辑（零睡眠虚拟时钟）。

use crate::{
    launch::{
        multi_creation_protocol::CreationProgress,
        multi_creation_sequence::{Creator, run as run_creation},
        multi_launch::LaunchResult,
    },
    startup::{
        multi_startup_discovery::{Observation, discover},
        multi_startup_gate::InitializationGate,
    },
};
use std::{
    sync::{Arc, atomic::AtomicBool},
    thread,
    time::Instant,
};

/// 虚拟批量创建器：使用真实 `multi_creation_sequence::run`，零真实子进程与零睡眠。
struct MockCreator {
    existing_slots: usize,
    sleeps: u64,
}

impl Creator for MockCreator {
    fn existing(&mut self, index: usize) -> Result<Option<u32>, String> {
        if index < self.existing_slots {
            Ok(Some(10_000 + index as u32))
        } else {
            Ok(None)
        }
    }

    fn create(&mut self, index: usize) -> Result<LaunchResult, String> {
        Ok(LaunchResult::Started(20_000 + index as u32))
    }

    fn progress(&mut self, _value: CreationProgress) {}

    fn sleep(&mut self, milliseconds: u64) {
        self.sleeps = self.sleeps.saturating_add(milliseconds);
    }
}

/// 执行离线批量创建调度基准，返回本批窗口数与墙钟耗时（毫秒）。
pub fn bench_mock_batch_creation(count: usize, existing_slots: usize) -> (usize, f64) {
    let mut creator = MockCreator {
        existing_slots,
        sleeps: 0,
    };
    let cancel = AtomicBool::new(false);
    let began = Instant::now();
    let report = run_creation(&mut creator, count, 4, 40, &cancel);
    let ms = began.elapsed().as_secs_f64() * 1000.0;
    (report.entries.len(), ms)
}

/// 虚拟窗口发现时钟：复用 `multi_startup_discovery::discover` 验证事件唤醒与定时兜底。
struct MockObservation {
    now: u64,
    ready_at: u64,
    event_at: Option<u64>,
    checks: usize,
}

impl Observation for MockObservation {
    fn now_ms(&self) -> u64 {
        self.now
    }

    fn check(&mut self) -> Result<Option<usize>, String> {
        self.checks += 1;
        Ok((self.now >= self.ready_at).then_some(0x1001))
    }

    fn wait(&mut self, milliseconds: u64) {
        let next = self.now.saturating_add(milliseconds);
        if let Some(ev) = self.event_at.filter(|&t| t >= self.now && t <= next) {
            self.now = ev;
            self.event_at = None;
        } else {
            self.now = next;
        }
    }
}

/// 执行一次虚拟窗口发现轮询基准，返回 `(检查次数, 真实计算耗时毫秒)`。
pub fn bench_mock_discovery(ready_at: u64, event_at: Option<u64>, interval: u64) -> (usize, f64) {
    let mut obs = MockObservation {
        now: 0,
        ready_at,
        event_at,
        checks: 0,
    };
    let began = Instant::now();
    let _ = discover(&mut obs, 60_000, interval);
    let ms = began.elapsed().as_secs_f64() * 1000.0;
    (obs.checks, ms)
}

/// 压测 `InitializationGate` FIFO 并发门吞吐，确保无死锁与许可正确归还。
pub fn bench_gate_concurrency(limit: usize, tasks: usize) -> f64 {
    let gate = Arc::new(InitializationGate::new(limit.max(1)));
    let began = Instant::now();
    let mut handles = Vec::with_capacity(tasks);
    for _ in 0..tasks {
        let g = Arc::clone(&gate);
        handles.push(thread::spawn(move || {
            let _permit = g.acquire(|| Ok(true));
        }));
    }
    for handle in handles {
        let _ = handle.join();
    }
    began.elapsed().as_secs_f64() * 1000.0
}
