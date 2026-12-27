// 批量将指定多开方案下运行中的托管游戏窗口恢复并置前，同时保持既有置顶样式与最大化态不变。
use crate::{multi_caption_pin_zorder::is_topmost, multi_launch::LaunchState};
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use windows_sys::Win32::{
    Foundation::HWND,
    UI::WindowsAndMessaging::{
        AllowSetForegroundWindow, GetWindowThreadProcessId, HWND_NOTOPMOST, HWND_TOPMOST, IsIconic,
        IsWindow, IsWindowVisible, IsZoomed, SET_WINDOW_POS_FLAGS, SW_RESTORE, SWP_ASYNCWINDOWPOS,
        SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSENDCHANGING, SWP_NOSIZE, SetForegroundWindow,
        SetWindowPos, ShowWindow, ShowWindowAsync,
    },
};

/// 单次批量置前允许处理的唯一实例上限，与几何查询和布局目标解析保持一致。
const MAX_FRONT_INSTANCES: usize = 50;

/// 抬升窗口 Z 序时的固定选项：保留原位置和原尺寸，跳过 WM_WINDOWPOSCHANGING 以免游戏截断宽度。
const RAISE_WINDOW_FLAGS: SET_WINDOW_POS_FLAGS =
    SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOSENDCHANGING;

/// 批量置前命令的汇总结果，向前端明确区分成功置前、最小化恢复与未找到窗口的数量。
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BringToFrontResult {
    /// 成功提到前台的运行中窗口数量。
    pub brought: usize,
    /// 其中从最小化状态恢复的窗口数量。
    pub restored: usize,
    /// 未找到存活可见窗口的标识数量。
    pub missing: usize,
}

/// 去除空白并按首次出现顺序去重实例标识，保留前端传入的前景优先顺序。
/// ids 为原始实例标识列表；返回非空且不重复的标识序列。
pub(crate) fn dedupe_ids(ids: Vec<String>) -> Vec<String> {
    // seen 记录小写归一化后的已保留标识，unique 按首次出现顺序保存归一化结果。
    let mut seen = HashSet::with_capacity(ids.len());
    let mut unique = Vec::with_capacity(ids.len());
    for raw in ids {
        let normalized = raw.trim().to_ascii_lowercase();
        if normalized.is_empty() {
            continue;
        }
        if seen.insert(normalized.clone()) {
            unique.push(normalized);
        }
    }
    unique
}

/// 核实目标窗口仍存活且处于可见或最小化态；不可见且未最小化的隐藏窗口不参与置前。
fn is_bringable_window(hwnd: HWND) -> bool {
    if hwnd.is_null() {
        return false;
    }
    // SAFETY: IsWindow/IsWindowVisible/IsIconic 允许任意句柄并仅执行只读状态查询。
    unsafe { IsWindow(hwnd) != 0 && (IsWindowVisible(hwnd) != 0 || IsIconic(hwnd) != 0) }
}

/// 在不改变窗口原有 WS_EX_TOPMOST 置顶属性的前提下，将窗口抬升至所属 Z 序带顶部。
/// hwnd 为已核实的存活目标窗口；成功返回真，句柄失效或系统拒绝时返回假。
fn raise_window_preserving_band(hwnd: HWND, responsive: bool) -> bool {
    let flags = if responsive {
        RAISE_WINDOW_FLAGS
    } else {
        RAISE_WINDOW_FLAGS | SWP_ASYNCWINDOWPOS
    };
    if is_topmost(hwnd) {
        // SAFETY: hwnd 已核实为存活且已置顶窗口；仅在置顶带内抬升，保留用户既有的置顶样式。
        return unsafe { SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0, flags) != 0 };
    }
    // 普通窗口跨进程直接传 HWND_TOP 会受 Windows 前台锁限制而静默忽略；
    // 先借 HWND_TOPMOST 跨过遮挡窗再立即 HWND_NOTOPMOST 落回常规带顶，既确保置前又不残留置顶。
    // SAFETY: hwnd 已核实为存活普通窗口；仅调整所属带内 Z 序，不改动尺寸、位置与焦点。
    unsafe {
        if SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0, flags) == 0 {
            return false;
        }
        if SetWindowPos(hwnd, HWND_NOTOPMOST, 0, 0, 0, 0, flags) != 0 {
            return true;
        }
        // 若首次回落常规带因瞬态竞争失败，立即补调一次，确保绝不把普通窗锁成置顶。
        SetWindowPos(hwnd, HWND_NOTOPMOST, 0, 0, 0, 0, flags) != 0
    }
}

/// 尝试将前台焦点移交给方案首窗；系统因前台锁拒绝时静默保留已完成的 Z 序抬升。
fn focus_primary_window(hwnd: HWND) {
    // owner_pid 为首窗所属游戏进程编号，用于在当前进程拥有前台权限时显式放行聚焦。
    let mut owner_pid = 0_u32;
    // SAFETY: hwnd 已核实存活，owner_pid 为本次同步调用期间有效的可写缓冲区。
    unsafe {
        GetWindowThreadProcessId(hwnd, &mut owner_pid);
        if owner_pid != 0 {
            AllowSetForegroundWindow(owner_pid);
        }
        SetForegroundWindow(hwnd);
    }
}

/// 按给定优先顺序恢复最小化窗口、逆序抬升 Z 序、聚焦首窗并刷新标题栏图钉浮层。
/// targets 按期望前后顺序排列（targets[0] 最终位于最前）；返回本次置前、恢复与缺失统计。
pub(crate) fn bring_windows_to_front(targets: &[HWND]) -> BringToFrontResult {
    // prepared 保存通过存活校验的句柄及其是否刚从最小化恢复；missing 累计失效或隐藏目标。
    let mut prepared = Vec::with_capacity(targets.len());
    let mut missing = 0_usize;
    for &hwnd in targets {
        if !is_bringable_window(hwnd) {
            missing += 1;
            continue;
        }
        let responsive = crate::multi_window_responsive::is_responsive_window(hwnd);
        // SAFETY: hwnd 已通过 is_bringable_window 校验，IsIconic 仅读取最小化标志。
        let was_iconic = unsafe { IsIconic(hwnd) != 0 };
        if was_iconic {
            // SAFETY: 响应中窗口同步恢复，挂起窗口改用 ShowWindowAsync 防阻塞调用线程。
            unsafe {
                if responsive {
                    ShowWindow(hwnd, SW_RESTORE);
                } else {
                    ShowWindowAsync(hwnd, SW_RESTORE);
                }
            }
        }
        prepared.push((hwnd, was_iconic, responsive));
    }

    // brought 与 restored 仅统计 Z 序抬升成功的窗口；raised 记录需同步刷新图钉与最大化核验的句柄。
    let mut brought = 0_usize;
    let mut restored = 0_usize;
    let mut raised = Vec::with_capacity(prepared.len());
    // primary 记录成功抬升且优先级最高的可响应窗口，逆序遍历结束后即对应最靠前的目标。
    let mut primary = None;
    for &(hwnd, was_iconic, responsive) in prepared.iter().rev() {
        if raise_window_preserving_band(hwnd, responsive) {
            brought += 1;
            if was_iconic {
                restored += 1;
            }
            raised.push((hwnd, was_iconic, responsive));
            if responsive {
                primary = Some(hwnd);
            }
        } else {
            missing += 1;
        }
    }

    if let Some(first) = primary {
        focus_primary_window(first);
    }
    for &(hwnd, was_iconic, responsive) in raised.iter().rev() {
        if responsive && was_iconic && unsafe { IsIconic(hwnd) == 0 && IsZoomed(hwnd) != 0 } {
            crate::multi_window_maximize::on_maximized(hwnd);
        }
        crate::multi_window_caption::refresh(hwnd);
    }

    BringToFrontResult {
        brought,
        restored,
        missing,
    }
}

/// 使用调用方提供的窗口解析器解析去重后的实例标识并执行批量置前，便于单元与离屏测试复用。
/// ids 为原始实例标识列表，resolve 接收去重且非空的标识切片并返回存活主窗映射。
pub(crate) fn bring_resolved_instances<F>(
    ids: Vec<String>,
    resolve: F,
) -> Result<BringToFrontResult, String>
where
    F: FnOnce(&[String]) -> Result<HashMap<String, HWND>, String>,
{
    let unique_ids = dedupe_ids(ids);
    if unique_ids.is_empty() {
        return Ok(BringToFrontResult::default());
    }
    if unique_ids.len() > MAX_FRONT_INSTANCES {
        return Err("窗口数量超出限制。".into());
    }
    let resolved = resolve(&unique_ids)?;
    // targets 保持去重后的原始顺序；seen_hwnds 防止异常映射导致同一句柄被重复抬升。
    let mut targets = Vec::with_capacity(unique_ids.len());
    let mut seen_hwnds = HashSet::with_capacity(unique_ids.len());
    let mut missing = 0_usize;
    for id in &unique_ids {
        match resolved.get(id).copied() {
            Some(hwnd) if is_bringable_window(hwnd) => {
                if seen_hwnds.insert(hwnd.addr()) {
                    targets.push(hwnd);
                }
            }
            _ => {
                missing += 1;
            }
        }
    }
    let mut result = bring_windows_to_front(&targets);
    result.missing += missing;
    Ok(result)
}

/// 通过托管进程状态核实每个实例的真实主窗口并批量置前，同时支持普通多开与绑定账号实例。
pub fn bring_instances_to_front(
    ids: Vec<String>,
    state: &LaunchState,
) -> Result<BringToFrontResult, String> {
    bring_resolved_instances(ids, |unique_ids| {
        crate::multi_layout_targets::resolve(unique_ids, state)
    })
}

#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
#[path = "multi_window_front_tests.rs"]
mod tests;
