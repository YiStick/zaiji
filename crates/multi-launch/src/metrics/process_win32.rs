//! Win32 进程级 CPU 与内存只读采集器（按 PID+创建时间+路径精准核验目标进程）。

use crate::metrics::{
    process_handles::{HandleSnapshot, read_handles},
    types::MetricValue,
};
use serde::{Deserialize, Serialize};
use std::{
    io,
    os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle},
    time::Instant,
};
use windows_sys::Win32::{
    Foundation::{FILETIME, HANDLE},
    System::{
        ProcessStatus::{
            K32GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS, PROCESS_MEMORY_COUNTERS_EX,
            PROCESS_MEMORY_COUNTERS_EX2,
        },
        SystemInformation::{GetNativeSystemInfo, SYSTEM_INFO},
        Threading::{
            GetCurrentProcess, GetProcessTimes, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION,
        },
    },
};

/// 单次采样的进程 CPU 累计时间点（100 纳秒刻与逻辑核数）。
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct CpuSnapshot {
    pub kernel_100ns: u64,
    pub user_100ns: u64,
    pub wall_ms: f64,
    pub logical_cores: u32,
}

/// 单次采样的进程内存快照（工作集、峰值工作集与 Private Bytes）。
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct MemorySnapshot {
    pub working_set_bytes: u64,
    pub peak_working_set_bytes: u64,
    pub private_bytes: u64,
    /// Win10/11 新版结构体可用时返回实测值，不支持时诚实标记 `Unsupported`。
    pub private_working_set_bytes: MetricValue<u64>,
    pub page_faults: u32,
}

/// 进程单点综合采样结果（CPU、内存与句柄/图形对象）。
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ProcessSample {
    pub elapsed_ms: f64,
    pub cpu: MetricValue<CpuSnapshot>,
    pub memory: MetricValue<MemorySnapshot>,
    pub handles: HandleSnapshot,
}

/// 读取当前主机逻辑处理器数量，确保至少返回 1 避免除零。
pub fn logical_processor_count() -> u32 {
    let mut info = SYSTEM_INFO::default();
    // SAFETY: info 为当前栈上有效结构体，GetNativeSystemInfo 仅写入硬件信息。
    unsafe { GetNativeSystemInfo(&mut info) };
    info.dwNumberOfProcessors.max(1)
}

/// 采集当前编排进程（self）的 CPU、内存与句柄/图形对象快照。
pub fn sample_current_process(origin: Instant) -> ProcessSample {
    // SAFETY: GetCurrentProcess 返回伪句柄，始终有效且无需关闭。
    let handle = unsafe { GetCurrentProcess() };
    sample_handle(handle, origin)
}

/// 按 `PID + 创建时间 + 进程路径` 精准核验后只读采集目标进程；身份不匹配时返回错误。
pub fn sample_verified_process(
    pid: u32,
    created: u64,
    image: &str,
    origin: Instant,
) -> Result<ProcessSample, String> {
    // SAFETY: 仅请求有限只读查询权限，绝不修改或干扰目标进程。
    let raw = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid) };
    if raw.is_null() {
        return Err(format!(
            "打开只读进程句柄失败：{}",
            io::Error::last_os_error()
        ));
    }
    // SAFETY: raw 由 OpenProcess 成功返回，交给 OwnedHandle RAII 释放。
    let owned = unsafe { OwnedHandle::from_raw_handle(raw) };
    // SAFETY: 借用 owned 有效只读句柄校验进程身份，防范 PID 复用误读。
    let identity = unsafe { crate::process::multi_process_identity::inspect_handle(raw) }
        .map_err(|error| format!("核验进程身份失败：{error:?}"))?
        .ok_or_else(|| "目标进程已退出。".to_string())?;
    if !identity.matches(created, image) {
        return Err("目标进程身份（创建时间或路径）不匹配，拒绝读取。".into());
    }
    Ok(sample_handle(owned.as_raw_handle(), origin))
}

/// 对已核实有效且具备查询权限的进程句柄执行单次只读采样。
fn sample_handle(handle: HANDLE, origin: Instant) -> ProcessSample {
    let elapsed_ms = origin.elapsed().as_secs_f64() * 1000.0;
    ProcessSample {
        elapsed_ms,
        cpu: read_cpu(handle, elapsed_ms),
        memory: read_memory(handle),
        handles: read_handles(handle),
    }
}

/// 读取进程内核态与用户态累计 CPU 时间。
fn read_cpu(handle: HANDLE, wall_ms: f64) -> MetricValue<CpuSnapshot> {
    let (mut created, mut exited, mut kernel, mut user) = (
        FILETIME::default(),
        FILETIME::default(),
        FILETIME::default(),
        FILETIME::default(),
    );
    // SAFETY: 四个 FILETIME 均位于当前栈帧，handle 已由调用方核实有效。
    if unsafe { GetProcessTimes(handle, &mut created, &mut exited, &mut kernel, &mut user) } == 0 {
        let error = io::Error::last_os_error();
        return MetricValue::failed(
            error.raw_os_error(),
            format!("GetProcessTimes 失败：{error}"),
        );
    }
    MetricValue::Measured(CpuSnapshot {
        kernel_100ns: filetime_to_u64(kernel),
        user_100ns: filetime_to_u64(user),
        wall_ms,
        logical_cores: logical_processor_count(),
    })
}

/// 读取进程 Working Set、Peak Working Set 与 Private Bytes，优先尝试 EX2 结构。
fn read_memory(handle: HANDLE) -> MetricValue<MemorySnapshot> {
    let mut ex2 = PROCESS_MEMORY_COUNTERS_EX2 {
        cb: std::mem::size_of::<PROCESS_MEMORY_COUNTERS_EX2>() as u32,
        ..Default::default()
    };
    // SAFETY: ex2 已按 Win32 规范填充 cb，按基础指针类型传入 K32GetProcessMemoryInfo。
    let ok_ex2 = unsafe {
        K32GetProcessMemoryInfo(
            handle,
            (&mut ex2 as *mut PROCESS_MEMORY_COUNTERS_EX2).cast::<PROCESS_MEMORY_COUNTERS>(),
            ex2.cb,
        )
    };
    if ok_ex2 != 0 {
        return MetricValue::Measured(MemorySnapshot {
            working_set_bytes: ex2.WorkingSetSize as u64,
            peak_working_set_bytes: ex2.PeakWorkingSetSize as u64,
            private_bytes: ex2.PrivateUsage as u64,
            private_working_set_bytes: MetricValue::Measured(ex2.PrivateWorkingSetSize as u64),
            page_faults: ex2.PageFaultCount,
        });
    }
    let mut ex = PROCESS_MEMORY_COUNTERS_EX {
        cb: std::mem::size_of::<PROCESS_MEMORY_COUNTERS_EX>() as u32,
        ..Default::default()
    };
    // SAFETY: EX2 不受支持时降级为标准 PROCESS_MEMORY_COUNTERS_EX 结构体读取。
    if unsafe {
        K32GetProcessMemoryInfo(
            handle,
            (&mut ex as *mut PROCESS_MEMORY_COUNTERS_EX).cast::<PROCESS_MEMORY_COUNTERS>(),
            ex.cb,
        )
    } == 0
    {
        let error = io::Error::last_os_error();
        return MetricValue::failed(
            error.raw_os_error(),
            format!("K32GetProcessMemoryInfo 失败：{error}"),
        );
    }
    MetricValue::Measured(MemorySnapshot {
        working_set_bytes: ex.WorkingSetSize as u64,
        peak_working_set_bytes: ex.PeakWorkingSetSize as u64,
        private_bytes: ex.PrivateUsage as u64,
        private_working_set_bytes: MetricValue::unsupported("当前系统不支持 EX2 私有工作集字段"),
        page_faults: ex.PageFaultCount,
    })
}

/// 将 Windows `FILETIME` 合并为 100 纳秒无符号整数。
fn filetime_to_u64(time: FILETIME) -> u64 {
    (u64::from(time.dwHighDateTime) << 32) | u64::from(time.dwLowDateTime)
}
