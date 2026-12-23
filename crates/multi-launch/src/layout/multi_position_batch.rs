// 位置请求拆为提交、非阻塞观察与确认返回，允许复用尺寸确认等待而不伪造完成。
use crate::multi_window_bounds::WindowBounds;
use serde::Serialize;
use std::time::{Duration, Instant};
use windows_sys::Win32::Foundation::HWND;
#[path = "multi_position_pending.rs"]
mod pending;
use crate::multi_position_failure::{PositionFailure, PositionFailureReport};
use pending::Pending;

#[derive(Default, Serialize)]
pub struct PositionTiming {
    // 数值诊断不含句柄、账号、路径或绝对屏幕坐标。
    pub submit_ms: f64,
    pub observe_ms: f64,
    pub wait_ms: f64,
    pub caption_ms: f64,
    pub requests: usize,
    pub samples: usize,
    // 跨 DPI 边框偏移变化触发的二次定位纠偏次数总计。
    pub dpi_retries: usize,
    // elapsed_ms与尺寸确认可能重叠，不能相加；overlapped明确是否共用观察区间。
    pub elapsed_ms: f64,
    pub overlapped: bool,
    pub offsets: Vec<(i32, i32)>,
}

/// 本轮拥有的原进程对象、位置状态及图钉暂停作用域，不跨任务缓存窗口。
pub struct PositionBatch {
    // deadline从提交结束算起；started涵盖准备及提交，用于诊断墙钟时间。
    pending: Vec<Pending>,
    timing: PositionTiming,
    deadline: Instant,
    started: Instant,
    _caption_pause: crate::multi_caption_pause::Pause,
}
impl PositionBatch {
    /// 先核实全批再提交，返回可观察状态；提交成功不能当作物理完成。
    pub fn begin(
        requests: &[(HWND, i32, i32, WindowBounds)],
        asynchronous: bool,
    ) -> Result<Self, PositionFailure> {
        let started = Instant::now();
        let mut timing = PositionTiming::default();
        let pause = crate::multi_caption_pause::Pause::new(
            &requests
                .iter()
                .map(|(hwnd, _, _, _)| *hwnd)
                .collect::<Vec<_>>(),
        );
        let mut pending = Vec::with_capacity(requests.len());
        for (hwnd, x, y, actual) in requests {
            pending.push(Pending::new(*hwnd, (*x, *y), actual)?);
            timing
                .offsets
                .push((actual.visible.left - x, actual.visible.top - y));
        }
        let began = Instant::now();
        for index in 0..pending.len() {
            match pending[index].submit(asynchronous) {
                Ok(submitted) => timing.requests += usize::from(submitted),
                Err(message) => {
                    return Err(PositionFailure {
                        message,
                        report: PositionFailureReport {
                            code: "position-submit",
                            samples: pending.iter().map(Pending::snapshot).collect(),
                        },
                    });
                }
            }
        }
        timing.submit_ms = began.elapsed().as_secs_f64() * 1000.0;
        Ok(Self {
            pending,
            timing,
            deadline: Instant::now() + Duration::from_secs(2),
            started,
            _caption_pause: pause,
        })
    }
    /// 尺寸每次复测前调用，只读位置不睡眠、不提交新请求；返回是否已经精确确认。
    pub fn observe_during_resize(&mut self) -> Result<bool, PositionFailure> {
        self.timing.overlapped = true;
        self.observe()
    }
    /// 统一观察一轮，保留原有像素精度和两秒位置预算。
    fn observe(&mut self) -> Result<bool, PositionFailure> {
        let began = Instant::now();
        for index in 0..self.pending.len() {
            if let Err(message) = self.pending[index].observe() {
                return Err(self.failure("position-observe", message));
            }
            self.timing.samples += 1;
        }
        self.timing.observe_ms += began.elapsed().as_secs_f64() * 1000.0;
        let done = self.pending.iter().all(|item| item.done);
        if !done && Instant::now() >= self.deadline {
            return Err(self.failure(
                "position-timeout",
                "窗口移动后未保持精确位置或尺寸；没有重放旧位置请求。".into(),
            ));
        }
        Ok(done)
    }
    /// 收尾时尚未到位才独立等候；无论是否重叠，成功均来自真实位置确认。
    pub fn finish(mut self) -> Result<PositionTiming, PositionFailure> {
        while !self.observe()? {
            let began = Instant::now();
            std::thread::sleep(Duration::from_millis(8));
            self.timing.wait_ms += began.elapsed().as_secs_f64() * 1000.0;
        }
        let began = Instant::now();
        for item in &self.pending {
            item.owner.check(item.hwnd)?;
            crate::multi_window_caption::refresh(item.hwnd);
        }
        self.timing.dpi_retries = self
            .pending
            .iter()
            .map(|item| usize::from(item.dpi_retries))
            .sum();
        self.timing.caption_ms = began.elapsed().as_secs_f64() * 1000.0;
        self.timing.elapsed_ms = self.started.elapsed().as_secs_f64() * 1000.0;
        Ok(self.timing)
    }

    /// message仅即时显示；报告只含固定代码与相对误差。
    fn failure(&self, code: &'static str, message: String) -> PositionFailure {
        PositionFailure {
            message,
            report: PositionFailureReport {
                code,
                samples: self.pending.iter().map(Pending::snapshot).collect(),
            },
        }
    }
}

/// 手动与最终排列仍连续完成，提前定位可独立使用begin和非阻塞观察。
pub fn place(
    requests: &[(HWND, i32, i32, WindowBounds)],
    asynchronous: bool,
) -> Result<PositionTiming, String> {
    PositionBatch::begin(requests, asynchronous)?
        .finish()
        .map_err(String::from)
}

#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
#[path = "multi_position_batch_tests.rs"]
mod tests;
