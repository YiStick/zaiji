// 根据每个实例的尺寸在选中显示器工作区排列新启动或核实恢复的窗口。
use crate::{
    multi_launch::{LaunchState, normalize_id},
    multi_layout_math::valid_size,
    multi_window::verified_main_window,
};
use serde::Serialize;
use windows_sys::Win32::{
    Foundation::{HWND, RECT},
    UI::{
        HiDpi::{DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2, SetThreadDpiAwarenessContext},
        WindowsAndMessaging::{IsIconic, IsZoomed, SPI_GETWORKAREA, SystemParametersInfoW},
    },
};

// 主显示器工作区的尺寸，供界面按比例预览布局。
#[derive(Serialize)]
pub struct WorkArea {
    pub width: i32,
    pub height: i32,
}

// 窗口坐标操作期间使用逐显示器 DPI 感知，并在返回时恢复线程原状态。
pub struct DpiScope(*mut std::ffi::c_void);
impl DpiScope {
    pub fn new() -> Result<Self, String> {
        let previous =
            unsafe { SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2) };
        if previous.is_null() {
            return Err("无法设置 DPI 坐标模式，暂不能准确调整窗口。".into());
        }
        Ok(Self(previous))
    }
}
impl Drop for DpiScope {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe {
                SetThreadDpiAwarenessContext(self.0);
            }
        }
    }
}

// 查询主显示器可用工作区，不改变系统显示设置。
pub fn get_layout_work_area() -> Result<WorkArea, String> {
    let _dpi = DpiScope::new()?;
    let mut work = RECT::default();
    if unsafe { SystemParametersInfoW(SPI_GETWORKAREA, 0, (&mut work as *mut RECT).cast(), 0) } == 0
    {
        return Err("无法获取主显示器工作区。".into());
    }
    Ok(WorkArea {
        width: work.right - work.left,
        height: work.bottom - work.top,
    })
}

// 返回游戏最终接受的画面尺寸；窗口可能按自身比例调整。
#[derive(Serialize)]
pub struct ResizeOutcome {
    pub client_width: i32,
    pub client_height: i32,
    // 成功窗口的阶段耗时，仅供本机性能诊断，不包含身份或路径。
    pub native_timing: crate::multi_window_resize::ResizeTiming,
}

// 用户输入是游戏画面尺寸，starting 区分新启动与手动调整；标题栏和边框单独计算。
pub fn resize_instance(
    id: String,
    width: i32,
    height: i32,
    starting: bool,
    tuning: crate::multi_window_resize::ResizeTuning,
    state: &LaunchState,
) -> Result<Option<ResizeOutcome>, String> {
    let _dpi = DpiScope::new()?;
    if !valid_size(width, height) {
        return Err("窗口宽高超出允许范围。".into());
    }
    let Some((hwnd, _)) = verified_main_window(&id, state)? else {
        return Ok(None);
    };
    Ok(Some(crate::multi_window_sizing::resize_known(
        hwnd, width, height, starting, tuning,
    )?))
}

#[path = "multi_layout_arrange.rs"]
mod arrange;
pub use arrange::{arrange_instances, arrange_instances_with_grid};

// 松手后读取真实邻窗并校正同排接缝，禁止接管未登记或其他显示器的窗口。
pub fn move_instance(
    id: String,
    monitor_id: String,
    x: i32,
    y: i32,
    snap_ids: Option<Vec<String>>,
    state: &LaunchState,
) -> Result<crate::multi_drag_layout::MoveOutcome, String> {
    let _dpi = DpiScope::new()?;
    if !crate::multi_layout_math::valid_coord(x, y) {
        return Err("窗口目标坐标超出允许范围。".into());
    }
    let primary_id = normalize_id(&id)?;
    let work = crate::multi_monitors::work_area(&monitor_id)?;
    let candidates = snap_ids.unwrap_or_default();
    if candidates.len() > 50 {
        return Err("邻窗数量超出限制。".into());
    }
    let mut ids = vec![primary_id.clone()];
    for candidate in candidates {
        let norm = normalize_id(&candidate)?;
        if !ids.contains(&norm) {
            ids.push(norm);
        }
    }
    if ids.len() > 50 {
        return Err("邻窗数量超出限制。".into());
    }
    let mut inputs = Vec::new();
    for candidate in ids {
        let hwnd = verified_main_window(&candidate, state)?.map(|(h, _)| h);
        if candidate == primary_id && hwnd.is_none() {
            return Ok(crate::multi_drag_layout::MoveOutcome {
                moved: false,
                positions: Vec::new(),
            });
        }
        // 被拖窗口允许从最小化/最大化/跨屏恢复；邻窗候选跳过最小化与最大化窗口以免误参接缝校正。
        if let Some(hwnd) = hwnd
            && (candidate == primary_id
                || (is_normal_snap_neighbor(hwnd)
                    && crate::multi_monitors::id_for_window(hwnd)? == monitor_id))
        {
            inputs.push((candidate, hwnd));
        }
    }
    crate::multi_drag_layout::apply(work, &monitor_id, &inputs, x, y)
}

/// 仅常规窗口态可作为拖动吸附邻窗；最小化或最大化邻窗跳过，避免误改其放大或隐藏状态。
pub(crate) fn is_normal_snap_neighbor(hwnd: HWND) -> bool {
    // SAFETY: hwnd 来自本轮托管窗口枚举，仅查询最小化与最大化标志。
    unsafe { IsIconic(hwnd) == 0 && IsZoomed(hwnd) == 0 }
}
