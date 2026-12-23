// 只记录窗口尺寸调整的耗时与像素响应，不含账号、窗口标题、进程号或文件路径。
use crate::multi_window_bounds::WindowBounds;
use serde::Serialize;
use std::time::Instant;

// 每次尺寸请求及等待后的真实响应，用于判断耗时来自系统调用还是游戏延迟。
#[derive(Default, Serialize)]
pub struct ResizeStep {
    // 提交给系统的物理外框宽高。
    requested_width: i32,
    requested_height: i32,
    // 等待后实测客户区宽高，不用请求值代替实际结果。
    client_width: i32,
    client_height: i32,
    // 本次窗口设置、合成同步耗时，以及得到响应时相对本轮起点的时间。
    set_pos_ms: f64,
    flush_ms: f64,
    observed_at_ms: f64,
}

// 成功操作的诊断字段；稳定校验和窗口移动逻辑独立于这些统计。
#[derive(Default, Serialize)]
pub struct ResizeTiming {
    // 独立实验确认报告，旧策略或失败时不伪造快速成功。
    pub(crate) confirmation: Option<crate::multi_window_confirmation::ConfirmationReport>,
    // 完整原生操作、尺寸收敛及末尾贴边移动的耗时。
    pub operation_ms: f64,
    pub settle_ms: f64,
    pub position_ms: f64,
    // 系统几何读取、窗口设置和 DWM 合成同步的累计耗时。
    pub read_ms: f64,
    pub set_pos_ms: f64,
    pub dwm_flush_ms: f64,
    // 实际睡眠耗时分别累计，包含系统调度引起的超出，不假定等于请求间隔。
    pub retry_wait_ms: f64,
    pub confirm_wait_ms: f64,
    // 尺寸请求、成功读取、稳定复测及合成同步失败的数量。
    pub requests: u32,
    pub reads: u32,
    pub confirm_samples: u32,
    pub flush_failures: u32,
    // 本轮实际使用的异步提交、同步回退及事件唤醒次数；供性能对照，不影响成功判定。
    pub async_requests: u32,
    pub sync_fallbacks: u32,
    pub event_wakes: u32,
    // 首次实测的客户区宽高，用于区分原本正确与需要校正的窗口。
    pub initial_width: i32,
    pub initial_height: i32,
    // 最多保留三十次请求的真实响应，避免诊断数据无限增长。
    pub steps: Vec<ResizeStep>,
}

// 单次调用内的记录器，三个测量闭包在同一工作线程上短暂借用。
impl ResizeTiming {
    /// previous为因位置失效而作废的早期确认，所有实际成本仍计入本次诊断。
    pub(crate) fn absorb(&mut self, previous: Self) {
        self.settle_ms += previous.settle_ms;
        self.read_ms += previous.read_ms;
        self.set_pos_ms += previous.set_pos_ms;
        self.dwm_flush_ms += previous.dwm_flush_ms;
        self.retry_wait_ms += previous.retry_wait_ms;
        self.confirm_wait_ms += previous.confirm_wait_ms;
        self.requests += previous.requests;
        self.reads += previous.reads;
        self.confirm_samples += previous.confirm_samples;
        self.flush_failures += previous.flush_failures;
        self.async_requests += previous.async_requests;
        self.sync_fallbacks += previous.sync_fallbacks;
        self.event_wakes += previous.event_wakes;
        self.initial_width = previous.initial_width;
        self.initial_height = previous.initial_height;
        let mut steps = previous.steps;
        steps.append(&mut self.steps);
        steps.truncate(30);
        self.steps = steps;
    }
}

// 单次调用内的记录器，三个测量闭包在同一工作线程上短暂借用。
pub struct ResizeTracker {
    // 统计起点、重试等待间隔及下一次读取需要补全的请求。
    began: Instant,
    #[cfg(test)]
    retry_interval: u64,
    pending: Option<(i32, i32, f64, f64)>,
    // 即时读取未命中时，在重试等待后的下一次读取补全同一条响应。
    refresh_retry: bool,
    // 本次成功结果中可返回给前端的诊断快照。
    timing: ResizeTiming,
}

impl ResizeTracker {
    // retry_interval 为当前策略的重试间隔；不自行设置等待或修改窗口。
    pub fn new(_retry_interval: u64) -> Self {
        Self {
            began: Instant::now(),
            #[cfg(test)]
            retry_interval: _retry_interval,
            pending: None,
            refresh_retry: false,
            timing: ResizeTiming {
                steps: Vec::with_capacity(30),
                ..Default::default()
            },
        }
    }

    // actual 来自成功系统读取；milliseconds 为该次读取的实际耗时。
    pub fn read(&mut self, actual: &WindowBounds, milliseconds: f64) {
        // width、height 只来自当前客户区，不涉及账号或游戏内容。
        let width = actual.client.right - actual.client.left;
        let height = actual.client.bottom - actual.client.top;
        if self.timing.reads == 0 {
            self.timing.initial_width = width;
            self.timing.initial_height = height;
        }
        self.timing.reads += 1;
        self.timing.read_ms += milliseconds;
        if let Some((requested_width, requested_height, set_pos_ms, flush_ms)) = self.pending.take()
        {
            if self.timing.steps.len() < 30 {
                self.timing.steps.push(ResizeStep {
                    requested_width,
                    requested_height,
                    client_width: width,
                    client_height: height,
                    set_pos_ms,
                    flush_ms,
                    observed_at_ms: self.began.elapsed().as_secs_f64() * 1000.0,
                });
            }
        } else if let Some(step) = self.timing.steps.last_mut() {
            // 复测时发生变化也记录最新响应；未变化的稳定样本不覆盖首次生效时间。
            if self.refresh_retry || step.client_width != width || step.client_height != height {
                step.client_width = width;
                step.client_height = height;
                step.observed_at_ms = self.began.elapsed().as_secs_f64() * 1000.0;
            }
        }
        self.refresh_retry = false;
    }

    // width、height 是请求外框，两个耗时分别来自系统设置及同步；flush_failed 保留失败状态。
    pub fn applied(
        &mut self,
        width: i32,
        height: i32,
        set_ms: f64,
        flush_ms: f64,
        flush_failed: bool,
    ) {
        self.timing.requests += 1;
        self.timing.set_pos_ms += set_ms;
        self.timing.dwm_flush_ms += flush_ms;
        self.timing.flush_failures += u32::from(flush_failed);
        self.pending = Some((width, height, set_ms, flush_ms));
        self.refresh_retry = false;
    }

    // requested 是策略要求的间隔，milliseconds 是实际等待；仅分类，不调整下一次等待。
    #[cfg(test)]
    pub fn waited(&mut self, requested: u64, milliseconds: f64) {
        self.waited_kind(requested != self.retry_interval, milliseconds, false);
    }

    /// confirmed 显式指示稳定复测；milliseconds 是实际等待，event 为本轮是否被事件唤醒。
    pub fn waited_kind(&mut self, confirmed: bool, milliseconds: f64, event: bool) {
        self.timing.event_wakes += u32::from(event);
        if !confirmed {
            self.timing.retry_wait_ms += milliseconds;
            self.refresh_retry = true;
        } else {
            self.timing.confirm_wait_ms += milliseconds;
            self.timing.confirm_samples += 1;
        }
    }

    /// asynchronous、fallback 记录本次真实提交模式；调用者不能把投递计数当作完成数量。
    pub fn submission(&mut self, asynchronous: bool, fallback: bool) {
        self.timing.async_requests += u32::from(asynchronous);
        self.timing.sync_fallbacks += u32::from(fallback);
    }

    // 消耗本次记录器，返回纯计时快照；完整操作和贴边耗时稍后由调用层补全。
    pub fn finish(mut self) -> ResizeTiming {
        self.timing.settle_ms = self.began.elapsed().as_secs_f64() * 1000.0;
        self.timing
    }
}

#[cfg(test)]
#[path = "multi_window_resize_timing_tests.rs"]
mod tests;
