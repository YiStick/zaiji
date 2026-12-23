// 未运行窗口按同屏装饰补齐完整占位；提示只影响计划矩形，运行窗口仍以实时测量为准。
use crate::multi_layout_math::{FrameInsets, WindowSize};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

// 与前端装饰校验相同的物理像素上限：总增量和可重叠单边细边框。
const MAX_DECORATION_PIXELS: i32 = 512;
const MAX_SHARED_BORDER_PIXELS: i32 = 16;

// 前端缓存或按目标屏 DPI 估算的可见外框增量，单位为物理像素；旧调用方可以完全不提供提示。
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowFrameHint {
    // 外框相对客户区的宽、高增量，高度包含标题栏。
    pub extra_width: i32,
    pub extra_height: i32,
    // 可共享的四边细边框，不包含标题区域。
    pub border_left: i32,
    pub border_right: i32,
    pub border_top: i32,
    pub border_bottom: i32,
}

/// 在原生排列前补齐未运行矩形；成功返回空值，提示无效返回错误且不移动真实窗口。
/// windows 保留客户区输入，active 是实时窗口标识；hints 为同屏装饰提示，frames 与 windows 等长并接收细边框。
pub fn apply(
    windows: &mut [WindowSize],
    active: &HashSet<String>,
    hints: &HashMap<String, WindowFrameHint>,
    frames: &mut [FrameInsets],
) -> Result<(), String> {
    apply_with_pure(
        windows,
        active,
        hints,
        frames,
        crate::multi_window_pure_preference::enabled(),
    )
}

/// 按显式 pure_mode 开关补齐未运行矩形；纯享模式下未运行槽位始终使用零装饰占位。
pub fn apply_with_pure(
    windows: &mut [WindowSize],
    active: &HashSet<String>,
    hints: &HashMap<String, WindowFrameHint>,
    frames: &mut [FrameInsets],
    pure_mode: bool,
) -> Result<(), String> {
    // index 与 window 指向同一配置和边框槽位；hint 为该配置的装饰估算。
    for (index, window) in windows.iter_mut().enumerate() {
        if let Some(hint) = hints.get(&window.id) {
            // frame 先验证外部提示；运行窗口的边界稍后由实时测量覆盖。
            let frame = hint.frame()?;
            if !active.contains(&window.id) {
                if !crate::multi_layout_math::valid_size(window.width, window.height) {
                    return Err("窗口宽高超出允许范围。".into());
                }
                if pure_mode {
                    frames[index] = FrameInsets::default();
                } else {
                    window.width += hint.extra_width;
                    window.height += hint.extra_height;
                    frames[index] = frame;
                }
            }
        }
    }
    Ok(())
}

/// 当前同屏实际装饰优先作为缺失提示的兜底；own保留各未运行窗口自己的缓存。
/// monitor_id是目标显示器稳定标识，samples与handles/frames同序；没有同屏测量时沿用cached。
pub fn fill_missing(
    monitor_id: &str,
    windows: &[WindowSize],
    handles: &[(usize, windows_sys::Win32::Foundation::HWND)],
    samples: &[crate::multi_window_bounds::WindowBounds],
    frames: &[FrameInsets],
    own: &HashMap<String, WindowFrameHint>,
    cached: Option<WindowFrameHint>,
) -> Result<HashMap<String, WindowFrameHint>, String> {
    fill_missing_with_pure(
        monitor_id,
        windows,
        handles,
        samples,
        frames,
        own,
        cached,
        crate::multi_window_pure_preference::enabled(),
    )
}

/// 按显式 pure_mode 补齐未运行提示；纯享模式下全部槽位强制返回零边框，避免叠加虚拟标题栏。
#[allow(clippy::too_many_arguments)]
pub fn fill_missing_with_pure(
    monitor_id: &str,
    windows: &[WindowSize],
    handles: &[(usize, windows_sys::Win32::Foundation::HWND)],
    samples: &[crate::multi_window_bounds::WindowBounds],
    frames: &[FrameInsets],
    own: &HashMap<String, WindowFrameHint>,
    cached: Option<WindowFrameHint>,
    pure_mode: bool,
) -> Result<HashMap<String, WindowFrameHint>, String> {
    if pure_mode {
        return Ok(windows
            .iter()
            .map(|window| (window.id.clone(), WindowFrameHint::ZERO))
            .collect());
    }
    let mut hints = own.clone();
    // 所有未运行占位已有自身提示时无需额外查询显示器；全运行批次直接命中此路径。
    if windows.iter().enumerate().all(|(index, window)| {
        own.contains_key(&window.id) || handles.iter().any(|(active, _)| *active == index)
    }) {
        return Ok(hints);
    }
    let mut fallback = cached;
    for ((index, hwnd), sample) in handles.iter().zip(samples) {
        if crate::multi_monitors::id_for_window(*hwnd)? != monitor_id {
            continue;
        }
        let frame = frames[*index];
        let hint = WindowFrameHint {
            extra_width: (sample.visible.right - sample.visible.left)
                - (sample.client.right - sample.client.left),
            extra_height: (sample.visible.bottom - sample.visible.top)
                - (sample.client.bottom - sample.client.top),
            border_left: frame.left,
            border_right: frame.right,
            border_top: frame.top,
            border_bottom: frame.bottom,
        };
        hint.frame()?;
        fallback = Some(hint);
    }
    if fallback.is_none() {
        // 无同屏实测与前端缓存时，按目标显示器真实 DPI 估算标题栏与边框，避免未启动槽位漏算高度。
        fallback = crate::multi_monitors::estimated_frame(monitor_id)
            .ok()
            .flatten();
    }
    if let Some(hint) = fallback {
        hint.frame()?;
        for window in windows {
            hints.entry(window.id.clone()).or_insert(hint);
        }
    }
    Ok(hints)
}

impl WindowFrameHint {
    /// 纯享无边框模式使用的全零装饰提示，外框宽高与客户区完全一致。
    pub const ZERO: Self = Self {
        extra_width: 0,
        extra_height: 0,
        border_left: 0,
        border_right: 0,
        border_top: 0,
        border_bottom: 0,
    };

    /// 校验 self 的物理像素装饰并返回可共享边框；越界提示在真实窗口移动前返回错误。
    pub fn frame(self) -> Result<FrameInsets, String> {
        if !(0..=MAX_DECORATION_PIXELS).contains(&self.extra_width)
            || !(0..=MAX_DECORATION_PIXELS).contains(&self.extra_height)
            || [
                self.border_left,
                self.border_right,
                self.border_top,
                self.border_bottom,
            ]
            .iter()
            .any(|value| !(0..=MAX_SHARED_BORDER_PIXELS).contains(value))
            || self.border_left + self.border_right > self.extra_width
            || self.border_top + self.border_bottom > self.extra_height
        {
            return Err("窗口装饰尺寸无效，请重新测量窗口。".into());
        }
        Ok(FrameInsets {
            left: self.border_left,
            right: self.border_right,
            top: self.border_top,
            bottom: self.border_bottom,
        })
    }
}

#[cfg(test)]
#[path = "multi_layout_frames_tests.rs"]
mod tests;
