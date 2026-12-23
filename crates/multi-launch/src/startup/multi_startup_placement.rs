// 仅在同屏和实测外框与缓存计划完全一致时提前提交位置，观察可复用完整尺寸确认区间。
use serde::Deserialize;
use windows_sys::Win32::Foundation::HWND;

/// 预计算的工作区相对位置和可见外框；未知尺寸或冲突计划不由前端提交。
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Placement {
    // 目标显示器标识、相对工作区坐标及可见外框宽高，均需当前窗口复核。
    pub monitor_id: String,
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

/// hwnd 为原进程主窗口；目标客户区和完整外框均精确匹配才移动，条件不符回退最终排列。
#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
pub(crate) fn apply(
    hwnd: HWND,
    width: i32,
    height: i32,
    placement: Option<&Placement>,
) -> Result<bool, String> {
    apply_recorded(hwnd, width, height, placement, true).map(|result| result.is_some())
}

/// 返回实际提交和观察诊断；缓存不适用返回None，最终排列仍使用本轮固定版本。
#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
pub(crate) fn apply_recorded(
    hwnd: HWND,
    width: i32,
    height: i32,
    placement: Option<&Placement>,
    asynchronous: bool,
) -> Result<Option<crate::multi_position_batch::PositionTiming>, String> {
    begin(hwnd, width, height, placement, asynchronous)?
        .map(|batch| batch.finish())
        .transpose()
        .map_err(String::from)
}

/// 只提交缓存已复核的位置，观察可与完整尺寸确认共用同一工作线程。
pub(crate) fn begin(
    hwnd: HWND,
    width: i32,
    height: i32,
    placement: Option<&Placement>,
    asynchronous: bool,
) -> Result<
    Option<crate::multi_position_batch::PositionBatch>,
    crate::multi_position_failure::PositionFailure,
> {
    let Some(plan) = placement else {
        return Ok(None);
    };
    if crate::multi_monitors::id_for_window(hwnd)? != plan.monitor_id {
        return Ok(None);
    }
    // 启动时边框偏好可能与缓存不同，应用后才核对提前定位的外框。
    crate::multi_window_frame::prepare(hwnd)?;
    let actual = crate::multi_window_bounds::bounds(hwnd)?;
    if actual.client.right - actual.client.left != width
        || actual.client.bottom - actual.client.top != height
        || actual.visible.right - actual.visible.left != plan.width
        || actual.visible.bottom - actual.visible.top != plan.height
    {
        return Ok(None);
    }
    let work = crate::multi_monitors::work_area(&plan.monitor_id)?;
    let frame = crate::multi_window_bounds::frame(hwnd, &actual);
    let x = work.left.checked_add(plan.x).ok_or("预设横坐标无效。")?;
    let y = work.top.checked_add(plan.y).ok_or("预设纵坐标无效。")?;
    let size = crate::multi_layout_math::WindowSize {
        id: String::new(),
        width: plan.width,
        height: plan.height,
        x: plan.x,
        y: plan.y,
    };
    if !crate::multi_layout_math::inside(work, &size, frame, (x, y), 0) {
        return Ok(None);
    }
    crate::multi_position_batch::PositionBatch::begin(&[(hwnd, x, y, actual)], asynchronous)
        .map(Some)
}
