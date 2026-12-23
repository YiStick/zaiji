//! Win32 进程内核句柄与 GDI/USER 图形对象只读采集器（诚实区分真实零值与系统错误）。

use crate::metrics::types::MetricValue;
use serde::{Deserialize, Serialize};
use std::io;
use windows_sys::Win32::{
    Foundation::{GetLastError, HANDLE, SetLastError},
    System::Threading::{
        GR_GDIOBJECTS, GR_GDIOBJECTS_PEAK, GR_USEROBJECTS, GR_USEROBJECTS_PEAK, GetGuiResources,
        GetProcessHandleCount,
    },
};

/// 单次采样的内核句柄与 GDI/USER 图形对象快照。
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct HandleSnapshot {
    pub kernel_handles: MetricValue<u32>,
    pub gdi_objects: MetricValue<u32>,
    pub gdi_peak: MetricValue<u32>,
    pub user_objects: MetricValue<u32>,
    pub user_peak: MetricValue<u32>,
}

/// 读取进程内核句柄、GDI 与 USER 对象计数及历史峰值，严格区分真实零值与系统错误。
pub(crate) fn read_handles(handle: HANDLE) -> HandleSnapshot {
    let mut count = 0_u32;
    // SAFETY: count 位于当前栈上，handle 已由调用方核实具备查询权限。
    let kernel_handles = if unsafe { GetProcessHandleCount(handle, &mut count) } != 0 {
        MetricValue::Measured(count)
    } else {
        let error = io::Error::last_os_error();
        MetricValue::failed(
            error.raw_os_error(),
            format!("GetProcessHandleCount 失败：{error}"),
        )
    };
    HandleSnapshot {
        kernel_handles,
        gdi_objects: read_gui_counter(handle, GR_GDIOBJECTS, "GDI"),
        gdi_peak: read_gui_counter(handle, GR_GDIOBJECTS_PEAK, "GDI_PEAK"),
        user_objects: read_gui_counter(handle, GR_USEROBJECTS, "USER"),
        user_peak: read_gui_counter(handle, GR_USEROBJECTS_PEAK, "USER_PEAK"),
    }
}

/// 遵循诚实零值护栏读取 `GetGuiResources`：仅当返回 0 且 `GetLastError() == 0` 才记为真零。
fn read_gui_counter(handle: HANDLE, flags: u32, label: &str) -> MetricValue<u32> {
    // SAFETY: 先清零线程错误码再查询 GUI 对象计数，确保返回 0 时可靠区分真零与失败。
    unsafe { SetLastError(0) };
    let count = unsafe { GetGuiResources(handle, flags) };
    if count > 0 {
        return MetricValue::Measured(count);
    }
    let last_error = unsafe { GetLastError() };
    if last_error == 0 {
        MetricValue::Measured(0)
    } else {
        MetricValue::failed(
            Some(last_error as i32),
            format!("GetGuiResources({label}) 失败，错误码 {last_error}"),
        )
    }
}
