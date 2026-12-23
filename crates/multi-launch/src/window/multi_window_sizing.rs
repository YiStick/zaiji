// 在已经核实的主窗口上完成尺寸与末尾贴边，同一原生任务可直接衔接窗口等待。
use crate::{
    multi_layout::{DpiScope, ResizeOutcome},
    multi_window_resize::ResizeTuning,
};
use std::time::Instant;
use windows_sys::Win32::Foundation::HWND;

/// hwnd是已核实主窗口，宽高为物理客户区；整个操作持有窗口所有权并保留完整稳定确认。
pub(crate) fn resize_known(
    hwnd: HWND,
    width: i32,
    height: i32,
    starting: bool,
    tuning: ResizeTuning,
) -> Result<ResizeOutcome, String> {
    resize_recorded(hwnd, width, height, starting, tuning, &mut None)
}

/// trace仅记录完整确认与贴边前后差异，不缩短或跳过稳定确认。
pub(crate) fn resize_recorded(
    hwnd: HWND,
    width: i32,
    height: i32,
    starting: bool,
    tuning: ResizeTuning,
    trace: &mut Option<crate::multi_startup_trace::Trace>,
) -> Result<ResizeOutcome, String> {
    resize_progress(hwnd, width, height, starting, tuning, trace, |_| Ok(true))
}

/// progress在每次尺寸读取前推进位置；完成完整尺寸确认后先收尾定位再贴边，避免两者争写。
pub(crate) fn resize_progress(
    hwnd: HWND,
    width: i32,
    height: i32,
    starting: bool,
    tuning: ResizeTuning,
    trace: &mut Option<crate::multi_startup_trace::Trace>,
    progress: impl FnMut(bool) -> Result<bool, String>,
) -> Result<ResizeOutcome, String> {
    let mut confirmation = crate::multi_window_confirmation::Confirmation::new(
        750,
        false,
        std::rc::Rc::new(std::cell::Cell::new(false)),
    );
    resize_configured(
        hwnd,
        (width, height),
        starting,
        tuning,
        trace,
        &mut confirmation,
        progress,
    )
}

/// confirmation为本轮策略；只有显式测试才允许600ms，默认调用继续750ms。
pub(crate) fn resize_configured(
    hwnd: HWND,
    size: (i32, i32),
    starting: bool,
    tuning: ResizeTuning,
    trace: &mut Option<crate::multi_startup_trace::Trace>,
    confirmation: &mut crate::multi_window_confirmation::Confirmation,
    mut progress: impl FnMut(bool) -> Result<bool, String>,
) -> Result<ResizeOutcome, String> {
    let (width, height) = size;
    let began = Instant::now();
    let _dpi = DpiScope::new()?;
    // _operation 覆盖尺寸确认及末尾贴边；其他尺寸、排列和拖动不能同时写同一窗口。
    let _operation = crate::multi_window_operation::WindowOperation::claim(hwnd)?;
    // 调整尺寸前先还原最小化或最大化态，避免在非常规窗口态直接设置客户区宽高。
    crate::multi_layout_prepare::restore_normal(hwnd)?;
    crate::multi_window_frame::prepare(hwnd)?;
    if let Some(trace) = trace {
        trace.report.stage = "size-confirmation";
    }
    let mut measured = crate::multi_window_resize::exact_strategy(
        hwnd,
        (width, height),
        starting,
        tuning,
        || progress(false),
        confirmation,
    )?;
    if let Some(trace) = trace {
        trace.report.size_confirmed = true;
        trace.report.stage = "position-confirmation";
    }
    let positioned = progress(true)?;
    crate::multi_window_caption::refresh(hwnd);
    // 收尾后的真实测量也参与快速资格核实，不能只检查确认循环内的样本。
    let mut after = crate::multi_window_bounds::bounds(hwnd)?;
    let changed = after.client_size() != size;
    if (!positioned || changed) && confirmation.report.used_ms == Some(600) {
        confirmation.invalidate(if changed {
            "size-changed"
        } else {
            "position-unconfirmed"
        });
        if let Some(trace) = trace {
            trace.report.size_confirmed = false;
            trace.report.stage = "size-confirmation";
        }
        let previous = measured.timing;
        measured = crate::multi_window_resize::exact_strategy(
            hwnd,
            (width, height),
            starting,
            tuning,
            || progress(false),
            confirmation,
        )?;
        measured.timing.absorb(previous);
        if let Some(trace) = trace {
            trace.report.size_confirmed = true;
            trace.report.stage = "position-confirmation";
        }
        progress(true)?;
        after = crate::multi_window_bounds::bounds(hwnd)?;
    }
    if let Some(trace) = trace {
        trace.report.stage = "final-geometry";
        trace.report.after_confirmation = trace.sample(hwnd);
    }
    // 位置收尾可能晚于最后一次尺寸样本，贴边必须读取当前事实而非重放旧坐标。
    if after.client_size() != size {
        return Err("完整确认后游戏画面尺寸又发生变化。".into());
    }
    let mut native_timing = measured.timing;
    let work = crate::multi_monitors::work_for_window(hwnd)?;
    let visible_width = after.visible.right - after.visible.left;
    let visible_height = after.visible.bottom - after.visible.top;
    let frame = crate::multi_window_bounds::frame(hwnd, &after);
    let (left, right, top, bottom) =
        crate::multi_window_limits::limits(work, visible_width, visible_height, frame, 0)
            .ok_or("画面已调整，但窗口大于显示器工作区；请减小画面尺寸。")?;
    let x = crate::multi_layout_edges::snap_x(work, visible_width, frame, after.visible.left)
        .clamp(left, right);
    let y = after.visible.top.clamp(top, bottom);
    if x != after.visible.left || y != after.visible.top {
        // move_began 只测量尺寸设置后的工作区贴边，不包含启动尺寸重试。
        let move_began = std::time::Instant::now();
        let movement = crate::multi_position_batch::place(
            &[(hwnd, x, y, after)],
            trace.as_ref().is_none_or(|trace| trace.asynchronous),
        )?;
        if let Some(trace) = trace {
            trace.report.clamp = Some(movement);
        }
        native_timing.position_ms = move_began.elapsed().as_secs_f64() * 1000.0;
        after = crate::multi_window_bounds::bounds(hwnd)?;
        if after.client_size() != size {
            return Err("贴边后游戏画面尺寸发生变化，请重新应用窗口尺寸。".into());
        }
    }
    if let Some(trace) = trace {
        trace.report.after_clamp = trace.sample(hwnd);
    }
    native_timing.operation_ms = began.elapsed().as_secs_f64() * 1000.0;
    // 记录稳定后的常规态客户区与可见位置，供后续最大化后还原精确恢复。
    crate::multi_window_maximize::record_normal_measured(hwnd, &after);
    // 返回最后一轮测量结果，位置收尾前的尺寸不用于界面。
    let (client_width, client_height) = after.client_size();
    Ok(ResizeOutcome {
        client_width,
        client_height,
        native_timing,
    })
}

#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
#[path = "multi_window_sizing_tests.rs"]
mod tests;
