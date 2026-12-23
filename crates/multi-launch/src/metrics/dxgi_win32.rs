//! DXGI 图形适配器枚举与 `IDXGIAdapter3` 本地/非本地显存只读采集器。

use crate::metrics::types::MetricValue;
use serde::{Deserialize, Serialize};
use windows::{
    Win32::Graphics::Dxgi::{
        CreateDXGIFactory1, DXGI_ADAPTER_DESC1, DXGI_ADAPTER_FLAG_SOFTWARE, DXGI_ERROR_NOT_FOUND,
        DXGI_MEMORY_SEGMENT_GROUP, DXGI_MEMORY_SEGMENT_GROUP_LOCAL,
        DXGI_MEMORY_SEGMENT_GROUP_NON_LOCAL, DXGI_QUERY_VIDEO_MEMORY_INFO, IDXGIAdapter3,
        IDXGIFactory1,
    },
    core::Interface,
};

/// 单个 DXGI 图形适配器的硬件属性与当前进程显存占用快照。
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct GpuAdapterInfo {
    pub description: String,
    pub vendor_id: u32,
    pub device_id: u32,
    pub is_software: bool,
    pub dedicated_video_memory_bytes: u64,
    pub shared_system_memory_bytes: u64,
    pub local_usage_bytes: MetricValue<u64>,
    pub local_budget_bytes: MetricValue<u64>,
    pub non_local_usage_bytes: MetricValue<u64>,
    pub non_local_budget_bytes: MetricValue<u64>,
}

/// 枚举本机全部 DXGI 适配器并读取 `IDXGIAdapter3` 显存统计；无 DXGI 时诚实返回失败。
pub fn enumerate_dxgi_adapters() -> MetricValue<Vec<GpuAdapterInfo>> {
    // SAFETY: CreateDXGIFactory1 仅查询本机显示适配器，不创建渲染上下文。
    let factory: IDXGIFactory1 = match unsafe { CreateDXGIFactory1() } {
        Ok(factory) => factory,
        Err(error) => {
            return MetricValue::failed(
                Some(error.code().0),
                format!("CreateDXGIFactory1 不可用：{error}"),
            );
        }
    };
    let mut adapters = Vec::new();
    let mut index = 0_u32;
    loop {
        // SAFETY: 按序枚举索引直至 DXGI_ERROR_NOT_FOUND。
        let adapter = match unsafe { factory.EnumAdapters1(index) } {
            Ok(adapter) => adapter,
            Err(error) if error.code() == DXGI_ERROR_NOT_FOUND => break,
            Err(error) => {
                return MetricValue::failed(
                    Some(error.code().0),
                    format!("EnumAdapters1({index}) 失败：{error}"),
                );
            }
        };
        // SAFETY: adapter 为刚枚举得到的有效 COM 对象。
        let Ok(desc): Result<DXGI_ADAPTER_DESC1, _> = (unsafe { adapter.GetDesc1() }) else {
            index += 1;
            continue;
        };
        let is_software = (desc.Flags & (DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32)) != 0;
        let (local_usage, local_budget, non_local_usage, non_local_budget) =
            match adapter.cast::<IDXGIAdapter3>() {
                Ok(adapter3) => {
                    let (lu, lb) = query_segment(&adapter3, DXGI_MEMORY_SEGMENT_GROUP_LOCAL);
                    let (nu, nb) = query_segment(&adapter3, DXGI_MEMORY_SEGMENT_GROUP_NON_LOCAL);
                    (lu, lb, nu, nb)
                }
                Err(_) => {
                    let msg = MetricValue::unsupported("适配器不支持 IDXGIAdapter3 显存查询");
                    (msg.clone(), msg.clone(), msg.clone(), msg)
                }
            };
        adapters.push(GpuAdapterInfo {
            description: utf16_cstr(&desc.Description),
            vendor_id: desc.VendorId,
            device_id: desc.DeviceId,
            is_software,
            dedicated_video_memory_bytes: desc.DedicatedVideoMemory as u64,
            shared_system_memory_bytes: desc.SharedSystemMemory as u64,
            local_usage_bytes: local_usage,
            local_budget_bytes: local_budget,
            non_local_usage_bytes: non_local_usage,
            non_local_budget_bytes: non_local_budget,
        });
        index += 1;
    }
    MetricValue::Measured(adapters)
}

/// 提取首个硬件适配器的本地显存占用；仅软件适配器或无适配器时返回 `Unsupported`。
pub fn primary_hardware_local_vram(
    adapters: &MetricValue<Vec<GpuAdapterInfo>>,
) -> MetricValue<u64> {
    match adapters {
        MetricValue::Measured(list) => list
            .iter()
            .find(|item| !item.is_software)
            .map(|hw| hw.local_usage_bytes.clone())
            .unwrap_or_else(|| {
                MetricValue::unsupported("未检测到硬件 GPU 适配器（软件/无头环境）")
            }),
        MetricValue::NotRead => MetricValue::NotRead,
        MetricValue::Unsupported { reason } => MetricValue::unsupported(reason.clone()),
        MetricValue::ReadFailed { code, message } => MetricValue::failed(*code, message.clone()),
    }
}

/// 查询指定显存段的当前进程占用与系统预算。
fn query_segment(
    adapter: &IDXGIAdapter3,
    group: DXGI_MEMORY_SEGMENT_GROUP,
) -> (MetricValue<u64>, MetricValue<u64>) {
    let mut info = DXGI_QUERY_VIDEO_MEMORY_INFO::default();
    // SAFETY: info 位于当前栈帧，nodeindex=0 查询主节点显存段。
    match unsafe { adapter.QueryVideoMemoryInfo(0, group, &mut info) } {
        Ok(()) => (
            MetricValue::Measured(info.CurrentUsage),
            MetricValue::Measured(info.Budget),
        ),
        Err(error) => {
            let err = MetricValue::failed(
                Some(error.code().0),
                format!("QueryVideoMemoryInfo 失败：{error}"),
            );
            (err.clone(), err)
        }
    }
}

/// 将以零结尾的 UTF-16 适配器名转换为 Rust 字符串。
fn utf16_cstr(slice: &[u16]) -> String {
    let end = slice.iter().position(|&c| c == 0).unwrap_or(slice.len());
    String::from_utf16_lossy(&slice[..end])
}
