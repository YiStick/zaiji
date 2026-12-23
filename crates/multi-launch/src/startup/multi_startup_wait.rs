// 原进程主窗口连续观察，记录真实查询、有效事件和定时兜底，事件不作为就绪证明。
use crate::{
    multi_account_process::{AccountProcess, is_running},
    multi_startup_discovery::{Observation, discover},
    multi_window::find_main_window,
    multi_window::readiness::signal::WindowSignal,
};
use std::time::{Duration, Instant};
use windows_sys::Win32::Foundation::HWND;

/// identity是原进程，timeout/interval固定本轮观察；只有再次核实的主窗口可以返回。
pub fn wait(
    identity: &AccountProcess,
    timeout: Duration,
    report: &mut WaitReport,
    interval_ms: u64,
) -> Result<HWND, String> {
    let signal = WindowSignal::subscribe(identity.pid);
    report.subscribed = signal.available();
    report.interval_ms = interval_ms;
    let mut observer = NativeObservation {
        identity,
        signal,
        report,
        began: Instant::now(),
        last_timer: false,
    };
    let timeout_ms = u64::try_from(timeout.as_millis()).map_err(|_| "窗口等待预算无效。")?;
    discover(&mut observer, timeout_ms, interval_ms).map(|hwnd| hwnd as HWND)
}

struct NativeObservation<'a> {
    // 身份是上游快照；signal只在本线程泵消息并卸载，report不包含任何身份字段。
    identity: &'a AccountProcess,
    signal: WindowSignal,
    report: &'a mut WaitReport,
    began: Instant,
    last_timer: bool,
}
impl Observation for NativeObservation<'_> {
    fn now_ms(&self) -> u64 {
        self.began.elapsed().as_millis() as u64
    }
    fn check(&mut self) -> Result<Option<usize>, String> {
        self.report.checks += 1;
        if !is_running(self.identity)? {
            return Err("原游戏进程已退出。".into());
        }
        let began = Instant::now();
        let found = find_main_window(self.identity.pid);
        self.report.query_ms += began.elapsed().as_secs_f64() * 1000.0;
        if let Some(hwnd) = found {
            if !is_running(self.identity)? {
                return Err("原游戏进程已退出。".into());
            }
            let evidence = self.signal.evidence(hwnd);
            self.report.main_events = evidence.count;
            self.report.last_event_age_ms = evidence.age_ms;
            self.report.max_event_delivery_ms = evidence.delivery_ms;
            self.report.found_after_timer = self.last_timer;
        }
        Ok(found.map(|hwnd| hwnd as usize))
    }
    fn wait(&mut self, milliseconds: u64) {
        let wake = self.signal.wait_report(milliseconds);
        self.report.event_wakes += usize::from(wake.event);
        self.report.timer_wakes += usize::from(wake.timed_out);
        self.report.wait_failures += usize::from(wake.failed);
        self.report.other_wakes += usize::from(!wake.event && !wake.timed_out && !wake.failed);
        self.last_timer = wake.timed_out;
    }
}

/// 只输出查询成本、计数和候选事件的年龄，事件生成时刻不等于主窗口已达到就绪条件。
#[derive(Default, serde::Serialize)]
pub struct WaitReport {
    // 间隔毫秒、实际枚举耗时及主窗口临时事件证据；未收到该窗口事件时年龄为空。
    pub interval_ms: u64,
    pub query_ms: f64,
    pub main_events: usize,
    pub last_event_age_ms: Option<u32>,
    pub max_event_delivery_ms: Option<u32>,
    pub found_after_timer: bool,
    // 查询/有效事件/真实超时/其他消息/系统等待失败分别计数。
    pub checks: usize,
    pub event_wakes: usize,
    pub timer_wakes: usize,
    pub other_wakes: usize,
    pub wait_failures: usize,
    pub subscribed: bool,
}
