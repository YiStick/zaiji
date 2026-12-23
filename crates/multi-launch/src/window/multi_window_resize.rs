// 按物理像素精确调整客户区，启动期按响应自适应观察，手动调整和基线对照保留同步策略。
use crate::multi_window_bounds::WindowBounds;
use serde::Deserialize;
use std::time::Instant;
use windows_sys::Win32::Foundation::HWND;

#[path = "multi_window_resize_timing.rs"]
pub mod timing;
pub use timing::ResizeTiming;
#[path = "multi_window_resize_adaptive.rs"]
pub mod adaptive;
#[path = "multi_window_resize_baseline.rs"]
pub mod baseline;
#[path = "multi_window_resize_native.rs"]
mod native;
#[cfg(test)]
use baseline::{ResizePolicy, matches, settle};

// 启动期策略快照；缺失时使用自适应观察及首选异步提交，手动调整始终保持原同步策略。
#[derive(Clone, Copy, Deserialize)]
#[serde(default)]
pub struct ResizeTuning {
    // 是否使用响应观察状态机，以及是否允许启动期首选异步提交。
    pub adaptive: bool,
    pub asynchronous: bool,
}
impl Default for ResizeTuning {
    fn default() -> Self {
        Self {
            adaptive: true,
            asynchronous: true,
        }
    }
}

// 精确结果与诊断分开，不能使用诊断或请求值代替已经稳定的实际边界。
pub struct MeasuredResize {
    // 连续精确复测后的实际边界，以及只包含数值的本轮阶段诊断。
    pub bounds: WindowBounds,
    pub timing: ResizeTiming,
}

/// hwnd 是已核实主窗口，width、height 是物理客户区目标；starting、tuning 选择启动策略。
/// 精确稳定后返回边界和诊断；失败保留实际尺寸错误，不移动、激活或重启窗口。
pub fn exact(
    hwnd: HWND,
    width: i32,
    height: i32,
    starting: bool,
    tuning: ResizeTuning,
) -> Result<MeasuredResize, String> {
    // 单独确认尺寸时没有位置任务，继续沿用默认确认策略。
    let mut confirmation = crate::multi_window_confirmation::Confirmation::new(
        750,
        false,
        std::rc::Rc::new(std::cell::Cell::new(false)),
    );
    exact_strategy(
        hwnd,
        (width, height),
        starting,
        tuning,
        || Ok(true),
        &mut confirmation,
    )
}

/// size为真实目标，confirmation仅在本任务传递位置观察，不接受事件或缓存伪造完成。
pub fn exact_strategy(
    hwnd: HWND,
    size: (i32, i32),
    starting: bool,
    tuning: ResizeTuning,
    observe: impl FnMut() -> Result<bool, String>,
    confirmation: &mut crate::multi_window_confirmation::Confirmation,
) -> Result<MeasuredResize, String> {
    let (width, height) = size;
    // policy 保留基线复测参数；native 持有当前线程的事件订阅，began 提供单调时钟。
    let policy = if starting {
        baseline::ResizePolicy::Starting
    } else {
        baseline::ResizePolicy::Manual
    };
    let adaptive = starting && tuning.adaptive;
    let mut native = native::NativeResize::new(
        hwnd,
        adaptive,
        adaptive && tuning.asynchronous,
        policy.settings().1,
    )?;
    if adaptive && confirmation.report.requested_ms == 600 {
        native.watch(width, height, confirmation.change_signal());
    }
    let began = Instant::now();
    // progress在读与等候回调间顺序借用；失败留到下次真实读取前传播，不能伪造尺寸成功。
    let progress = std::cell::RefCell::new(observe);
    let position = confirmation.position_signal();
    let failure = std::cell::RefCell::new(None::<String>);
    let read = || {
        if let Some(error) = failure.borrow_mut().take() {
            return Err(error);
        }
        position.set(progress.borrow_mut()()?);
        native.read()
    };
    let waiting = |ms, kind| {
        if let Err(error) = native.wait(ms, kind, || progress.borrow_mut()()) {
            *failure.borrow_mut() = Some(error);
        }
    };
    let result = if adaptive {
        adaptive::settle_strategy(
            width,
            height,
            read,
            |w, h| native.apply(w, h),
            waiting,
            || began.elapsed().as_millis() as u64,
            confirmation,
        )
    } else {
        baseline::settle(
            width,
            height,
            policy,
            read,
            |w, h| native.apply(w, h),
            |ms| {
                waiting(
                    ms,
                    if ms == policy.settings().3 {
                        adaptive::WaitKind::Confirm
                    } else {
                        adaptive::WaitKind::Response
                    },
                )
            },
        )
    };
    result.map(|bounds| {
        let mut timing = native.finish();
        if !adaptive {
            confirmation.invalidate("non-adaptive");
            confirmation.complete();
        }
        timing.confirmation = Some(confirmation.report.clone());
        MeasuredResize { bounds, timing }
    })
}

#[cfg(test)]
#[path = "multi_window_resize_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "multi_window_resize_response_tests.rs"]
mod response_tests;

#[cfg(test)]
#[path = "multi_window_resize_startup_tests.rs"]
mod window_resize_startup_tests;

#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
#[path = "multi_window_resize_integration_tests.rs"]
mod integration_tests;

#[cfg(test)]
#[path = "multi_window_confirmation_tests.rs"]
mod confirmation_tests;
