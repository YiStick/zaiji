// 每轮固定一种尺寸投递方式，避免异步请求尚未处理就混入同步请求；成功仍由精确测量确认。
use super::{
    adaptive::WaitKind,
    timing::{ResizeTiming, ResizeTracker},
};
use crate::{
    multi_window::readiness::signal::WindowSignal,
    multi_window_bounds::{WindowBounds, bounds},
};
use std::{
    cell::RefCell,
    time::{Duration, Instant},
};
use windows_sys::Win32::{
    Foundation::HWND,
    Graphics::Dwm::DwmFlush,
    UI::WindowsAndMessaging::{
        GetWindowThreadProcessId, SWP_ASYNCWINDOWPOS, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOZORDER,
        SetWindowPos,
    },
};

// 事件风暴时合并为至少 25ms 一次观察；此下限不影响固定稳定复测间隔。
const MIN_OBSERVATION_MS: u64 = 25;

// 对象只存在于单次工作线程调用中，外部 HWND 是借用，钩子由 signal 自行释放。
pub(super) struct NativeResize {
    // 经调用方核实的窗口，以及是否允许首选异步设置。
    hwnd: HWND,
    asynchronous: bool,
    // 仅自适应启动订阅事件；tracker 不影响任何窗口判定。
    signal: Option<WindowSignal>,
    tracker: RefCell<ResizeTracker>,
    // 仅600ms实验观察瞬态尺寸变化，默认750ms策略不增加这些额外读取。
    watch: Option<(i32, i32, std::rc::Rc<std::cell::Cell<bool>>)>,
}

impl NativeResize {
    /// hwnd 是已核实主窗口；adaptive、asynchronous 仅对启动生效，interval 用于基线诊断分类。
    pub fn new(
        hwnd: HWND,
        adaptive: bool,
        asynchronous: bool,
        interval: u64,
    ) -> Result<Self, String> {
        // pid 只用于限定窗口事件，无法核对所属线程时不继续修改窗口。
        let mut pid = 0;
        // SAFETY: hwnd 来自调用者核实的游戏主窗口，pid 指针在调用期间有效。
        if unsafe { GetWindowThreadProcessId(hwnd, &mut pid) } == 0 {
            return Err("游戏窗口已经失效。".into());
        }
        Ok(Self {
            hwnd,
            asynchronous,
            signal: adaptive.then(|| WindowSignal::subscribe(pid)),
            tracker: RefCell::new(ResizeTracker::new(interval)),
            watch: None,
        })
    }

    /// width/height为精确目标；changed仅接受真实客户区偏差，不以事件数判定反弹。
    pub fn watch(&mut self, width: i32, height: i32, changed: std::rc::Rc<std::cell::Cell<bool>>) {
        self.watch = Some((width, height, changed));
    }

    /// 读取当前真实物理边界并记录耗时，失败原样返回，不能使用上次请求代替。
    pub fn read(&self) -> Result<WindowBounds, String> {
        let began = Instant::now();
        let result = bounds(self.hwnd);
        if let Ok(actual) = &result {
            if let Some((width, height, changed)) = &self.watch
                && (actual.client.right - actual.client.left != *width
                    || actual.client.bottom - actual.client.top != *height)
            {
                changed.set(true);
            }
            self.tracker
                .borrow_mut()
                .read(actual, began.elapsed().as_secs_f64() * 1000.0);
        }
        result
    }

    /// width、height 是完整外框；投递方式在创建本轮操作时固定，不改变激活和位置。
    pub fn apply(&self, width: i32, height: i32) -> Result<(), String> {
        // asynchronous 是本次实际模式；flags 保留原有不移动、不激活和不改变层级边界。
        let asynchronous = self.asynchronous;
        let flags = SWP_NOMOVE
            | SWP_NOZORDER
            | SWP_NOACTIVATE
            | if asynchronous { SWP_ASYNCWINDOWPOS } else { 0 };
        let began = Instant::now();
        // SAFETY: hwnd 已核实，尺寸由上层边框范围校验；空插入句柄在 NOZORDER 下被忽略。
        let changed =
            unsafe { SetWindowPos(self.hwnd, std::ptr::null_mut(), 0, 0, width, height, flags) };
        let error = (changed == 0).then(std::io::Error::last_os_error);
        let set_ms = began.elapsed().as_secs_f64() * 1000.0;
        if let Some(error) = error {
            return Err(format!("调整窗口尺寸失败：{error}"));
        }
        // 异步投递后不等待调用方的合成队列；它不能证明外部游戏已接受尺寸。
        let mut flush_ms = 0.0;
        let mut flush_failed = false;
        if !asynchronous {
            let flush_began = Instant::now();
            // SAFETY: DwmFlush 无指针参数，只同步当前调用方的合成队列。
            flush_failed = unsafe { DwmFlush() } < 0;
            flush_ms = flush_began.elapsed().as_secs_f64() * 1000.0;
        }
        self.tracker
            .borrow_mut()
            .applied(width, height, set_ms, flush_ms, flush_failed);
        self.tracker.borrow_mut().submission(asynchronous, false);
        Ok(())
    }

    /// milliseconds 是最长响应等待或完整确认间隔，kind 显式区分；确认等待不被事件提前缩短。
    pub fn wait(
        &self,
        milliseconds: u64,
        kind: WaitKind,
        mut progress: impl FnMut() -> Result<bool, String>,
    ) -> Result<(), String> {
        let began = Instant::now();
        let mut event = false;
        if matches!(kind, WaitKind::Response) {
            if let Some(signal) = &self.signal {
                event = signal.wait(milliseconds);
            } else {
                std::thread::sleep(Duration::from_millis(milliseconds));
            }
            // 过密事件只合并观察，不能引起无等待的循环重测或重复提交。
            let minimum = Duration::from_millis(milliseconds.min(MIN_OBSERVATION_MS));
            if began.elapsed() < minimum {
                std::thread::sleep(minimum.saturating_sub(began.elapsed()));
            }
        } else {
            // 位置观察复用确认区间；完成后只睡剩余时间，绝不把250ms确认拆成多次采样。
            let duration = Duration::from_millis(milliseconds);
            while began.elapsed() < duration {
                let done = progress()?;
                let remaining = duration.saturating_sub(began.elapsed());
                if self
                    .watch
                    .as_ref()
                    .is_some_and(|(_, _, changed)| !changed.get())
                {
                    let observation = Instant::now();
                    // 事件提前触发真实复测；50ms兜底覆盖漏事件，始终保留整个确认区间。
                    let interval = remaining.min(Duration::from_millis(if done { 50 } else { 8 }));
                    if let Some(signal) = &self.signal {
                        signal.wait(interval.as_millis() as u64);
                    } else {
                        std::thread::sleep(interval);
                    }
                    self.read()?;
                    // 沿用响应观察的25ms合并下限，事件风暴不能造成密集几何读取。
                    std::thread::sleep(
                        interval
                            .min(Duration::from_millis(MIN_OBSERVATION_MS))
                            .saturating_sub(observation.elapsed())
                            .min(duration.saturating_sub(began.elapsed())),
                    );
                    continue;
                }
                if done {
                    std::thread::sleep(remaining);
                    break;
                }
                std::thread::sleep(remaining.min(Duration::from_millis(8)));
            }
        }
        self.tracker.borrow_mut().waited_kind(
            matches!(kind, WaitKind::Confirm),
            began.elapsed().as_secs_f64() * 1000.0,
            event,
        );
        Ok(())
    }

    /// 消耗当前工作线程记录器，返回数值诊断；窗口精确结果由调用方单独返回。
    pub fn finish(self) -> ResizeTiming {
        self.tracker.into_inner().finish()
    }
}
