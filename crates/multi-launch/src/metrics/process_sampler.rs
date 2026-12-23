//! 后台周期采样器：在基准启动期与稳态阶段内按固定间隔采样当前进程并自动回收线程。

use crate::metrics::process_win32::{ProcessSample, sample_current_process};
use std::{
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    thread::{self, JoinHandle},
    time::{Duration, Instant},
};

/// 后台周期采样器（RAII 守卫，Drop 时自动停止线程，绝不泄漏线程或句柄）。
pub struct SteadySampler {
    stop: Arc<AtomicBool>,
    origin: Instant,
    worker: Option<JoinHandle<Vec<ProcessSample>>>,
}

impl SteadySampler {
    /// 启动周期采样线程；`interval` 限制不低于 5ms 以避免采样自扰。
    pub fn start(interval: Duration) -> Self {
        let origin = Instant::now();
        let bounded = interval.max(Duration::from_millis(5));
        let stop = Arc::new(AtomicBool::new(false));
        let flag = Arc::clone(&stop);
        let initial = sample_current_process(origin);
        let worker = thread::spawn(move || {
            let mut samples = Vec::with_capacity(64);
            samples.push(initial);
            while !flag.load(Ordering::Acquire) {
                thread::sleep(bounded);
                samples.push(sample_current_process(origin));
            }
            samples
        });
        Self {
            stop,
            origin,
            worker: Some(worker),
        }
    }

    /// 停止后台采样并追加一次终止瞬时快照，返回按时间递增的完整样本序列。
    pub fn finish(mut self) -> Vec<ProcessSample> {
        self.stop.store(true, Ordering::Release);
        let mut samples = self
            .worker
            .take()
            .and_then(|handle| handle.join().ok())
            .unwrap_or_default();
        samples.push(sample_current_process(self.origin));
        samples
    }
}

impl Drop for SteadySampler {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Release);
        if let Some(worker) = self.worker.take() {
            let _ = worker.join();
        }
    }
}
