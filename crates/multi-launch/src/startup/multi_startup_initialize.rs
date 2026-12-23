// 提前定位与尺寸确认共用观察区间，所有位置收尾完成后才允许贴边，避免异步旧请求争写。
use crate::{
    multi_layout::ResizeOutcome,
    multi_startup_protocol::StartupInput,
    multi_startup_trace::{PositionTrace, Trace},
};
use windows_sys::Win32::Foundation::HWND;

pub(crate) struct Initialization {
    // 实际定位及尺寸结果分别保留；诊断失败不能伪造物理就绪。
    pub placed: bool,
    pub trace: Option<PositionTrace>,
    pub resize: Result<ResizeOutcome, String>,
}

/// hwnd是原进程已核实主窗口，调用者持有本轮互斥和图钉暂停；input固定本轮策略。
pub(crate) fn initialize(hwnd: HWND, input: &StartupInput) -> Initialization {
    let asynchronous = input.asynchronous_movement.unwrap_or(true);
    let mut trace = Some(Trace::begin(hwnd, asynchronous));
    let mut placed = false;
    let mut position_failure = None;
    let stage = std::cell::Cell::new("placement-prepare");
    let mut confirmation = crate::multi_window_confirmation::Confirmation::new(
        input.confirmation_ms.unwrap_or(750),
        false,
        std::rc::Rc::new(std::cell::Cell::new(false)),
    );
    let result = (|| {
        // movement在首次尺寸读取前提交，生命周期覆盖完整确认，不另开线程或重复提交。
        let mut movement = crate::multi_startup_placement::begin(
            hwnd,
            input.width,
            input.height,
            input.placement.as_ref(),
            asynchronous,
        )
        .map_err(|failure| {
            position_failure = Some(failure.report);
            failure.message
        })?;
        let overlap = input.overlap_placement.unwrap_or(true) && input.tuning.adaptive;
        let mut timing = None;
        let mut positioned = if movement.is_none() {
            current_point(hwnd)
        } else {
            None
        };
        if !overlap {
            if let Some(batch) = movement.take() {
                match batch.finish() {
                    Ok(report) => {
                        timing = Some(report);
                        placed = true;
                    }
                    Err(failure) => {
                        let recoverable = failure.report.code == "position-timeout";
                        position_failure = Some(failure.report);
                        if !recoverable {
                            return Err(failure.message);
                        }
                    }
                }
            }
            positioned = if placed { current_point(hwnd) } else { None };
        }
        confirmation = crate::multi_window_confirmation::Confirmation::new(
            input.confirmation_ms.unwrap_or(750),
            movement.is_some() || placed,
            std::rc::Rc::new(std::cell::Cell::new(placed)),
        );
        stage.set("size-confirmation");
        let resized = crate::multi_window_sizing::resize_configured(
            hwnd,
            (input.width, input.height),
            true,
            input.tuning,
            &mut trace,
            &mut confirmation,
            |finishing| {
                if finishing {
                    if let Some(batch) = movement.take() {
                        stage.set("position-confirmation");
                        match batch.finish() {
                            Ok(report) => {
                                timing = Some(report);
                                placed = true;
                                positioned = current_point(hwnd);
                            }
                            Err(failure) => {
                                let recoverable = failure.report.code == "position-timeout";
                                position_failure = Some(failure.report);
                                placed = false;
                                if !recoverable {
                                    return Err(failure.message);
                                }
                                return Ok(false);
                            }
                        }
                    }
                } else if let Some(batch) = &mut movement {
                    let done = match batch.observe_during_resize() {
                        Ok(done) => done,
                        Err(failure) => {
                            let recoverable = failure.report.code == "position-timeout";
                            position_failure = Some(failure.report);
                            placed = false;
                            movement = None;
                            if !recoverable {
                                return Err(failure.message);
                            }
                            return Ok(false);
                        }
                    };
                    placed = done;
                    positioned = if done { current_point(hwnd) } else { None };
                    return Ok(done);
                }
                Ok(position_failure.is_none())
            },
        );
        if let Some(trace) = &mut trace {
            trace.report.after_placement = trace.relative(positioned);
            trace.report.placement = timing;
        }
        resized
    })();
    if let Some(trace) = &mut trace {
        trace.report.stage = if result.is_ok() {
            if position_failure.is_some() {
                "position-fallback"
            } else {
                "complete"
            }
        } else if position_failure.is_some() {
            "position-confirmation"
        } else if trace.report.stage == "initial" {
            stage.get()
        } else {
            trace.report.stage
        };
        trace.report.size_confirmed |= result.is_ok();
        trace.report.position_confirmed = placed;
        trace.report.last_client = crate::multi_window_bounds::bounds(hwnd).ok().map(|actual| {
            [
                actual.client.right - actual.client.left,
                actual.client.bottom - actual.client.top,
            ]
        });
        trace.report.position_failure = position_failure;
        trace.report.confirmation = Some(confirmation.report);
    }
    Initialization {
        placed,
        trace: trace.map(|trace| trace.report),
        resize: result,
    }
}

/// 仅保存当前物理点到本轮内存，序列化前转换成相对初始位移。
fn current_point(hwnd: HWND) -> Option<(i32, i32)> {
    crate::multi_window_bounds::bounds(hwnd)
        .ok()
        .map(|actual| (actual.visible.left, actual.visible.top))
}
