// 只读原游戏进程的建窗阶段CPU和进程I/O；仅起止采样，不把进程I/O误称为物理磁盘。
use crate::multi_account_process::AccountProcess;
use serde::Serialize;
use std::{
    os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle},
    time::Instant,
};
use windows_sys::Win32::{
    Foundation::FILETIME,
    System::Threading::{
        GetProcessIoCounters, GetProcessTimes, IO_COUNTERS, OpenProcess,
        PROCESS_QUERY_LIMITED_INFORMATION,
    },
};

#[derive(Default, Serialize)]
pub struct ResourceReport {
    // disabled与unavailable分别表示主动关闭和系统查询失败，不伪造零负载。
    pub enabled: bool,
    pub available: bool,
    pub cpu_ms: Option<f64>,
    pub read_bytes: Option<u64>,
    pub write_bytes: Option<u64>,
    pub other_bytes: Option<u64>,
    pub sampling_ms: f64,
}

pub struct Sampler {
    // 原内核对象和起始样本仅存内存；不输出PID、路径或创建时刻。
    handle: Option<OwnedHandle>,
    start: Option<(u64, u64, u64, u64)>,
    report: ResourceReport,
}

impl Sampler {
    /// identity是登记的原进程；权限不足只关闭诊断，不能导致游戏启动失败。
    pub fn begin(identity: &AccountProcess, enabled: bool) -> Self {
        let began = Instant::now();
        let mut sampler = Self {
            handle: None,
            start: None,
            report: ResourceReport {
                enabled,
                ..Default::default()
            },
        };
        if !enabled {
            return sampler;
        }
        // SAFETY：只请求有限查询权限，不写进程，不继承句柄。
        let raw = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, identity.pid) };
        if !raw.is_null() {
            // SAFETY：本次打开的只读句柄由OwnedHandle唯一拥有。
            let handle = unsafe { OwnedHandle::from_raw_handle(raw) };
            // SAFETY：只读自持句柄，身份匹配后才接受样本。
            let valid = unsafe { crate::multi_process_identity::inspect_handle(raw) }
                .ok()
                .flatten()
                .is_some_and(|actual| actual.matches(identity.created, &identity.image));
            if valid {
                sampler.start = snapshot(&handle);
                sampler.handle = Some(handle);
            }
        }
        sampler.report.sampling_ms = began.elapsed().as_secs_f64() * 1000.0;
        sampler
    }

    /// 在找到主窗口或等待失败时结束区间；多核CPU时间可以大于墙钟时间。
    pub fn finish(mut self) -> ResourceReport {
        let began = Instant::now();
        if let Some((start, end)) = self.start.zip(self.handle.as_ref().and_then(snapshot)) {
            self.report.available = true;
            self.report.cpu_ms = Some(end.0.saturating_sub(start.0) as f64 / 10000.0);
            self.report.read_bytes = Some(end.1.saturating_sub(start.1));
            self.report.write_bytes = Some(end.2.saturating_sub(start.2));
            self.report.other_bytes = Some(end.3.saturating_sub(start.3));
        }
        self.report.sampling_ms += began.elapsed().as_secs_f64() * 1000.0;
        self.report
    }
}

/// 句柄只用于累计CPU及进程I/O查询，任一接口失败均返回未知。
fn snapshot(handle: &OwnedHandle) -> Option<(u64, u64, u64, u64)> {
    let (mut created, mut exited, mut kernel, mut user) = (
        FILETIME::default(),
        FILETIME::default(),
        FILETIME::default(),
        FILETIME::default(),
    );
    let mut io = IO_COUNTERS::default();
    // SAFETY：全部输出缓冲区有效，借用句柄保持存活且具备有限查询权限。
    if unsafe {
        GetProcessTimes(
            handle.as_raw_handle(),
            &mut created,
            &mut exited,
            &mut kernel,
            &mut user,
        )
    } == 0
        || unsafe { GetProcessIoCounters(handle.as_raw_handle(), &mut io) } == 0
    {
        return None;
    }
    let ticks =
        |time: FILETIME| (u64::from(time.dwHighDateTime) << 32) | u64::from(time.dwLowDateTime);
    Some((
        ticks(kernel).saturating_add(ticks(user)),
        io.ReadTransferCount,
        io.WriteTransferCount,
        io.OtherTransferCount,
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn disabled_or_foreign_identity_never_fabricates_resource_counters() {
        let mut identity = crate::multi_account_process::inspect(std::process::id(), String::new())
            .unwrap()
            .unwrap();
        let disabled = Sampler::begin(&identity, false).finish();
        assert!(!disabled.enabled && !disabled.available);
        assert!(disabled.cpu_ms.is_none());
        let actual = Sampler::begin(&identity, true).finish();
        assert!(actual.enabled && actual.available);
        assert!(actual.cpu_ms.is_some());
        identity.created += 1;
        let foreign = Sampler::begin(&identity, true).finish();
        assert!(foreign.enabled && !foreign.available);
        assert!(foreign.read_bytes.is_none());
    }
}
