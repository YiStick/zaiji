// 一次桌面枚举为全部目标进程寻找最大可见主窗口（含最小化与最大化态），先筛PID再读取边界。
use std::collections::{HashMap, HashSet};
use windows_sys::Win32::{
    Foundation::{HWND, LPARAM, RECT},
    UI::WindowsAndMessaging::{
        EnumWindows, GW_OWNER, GetWindow, GetWindowPlacement, GetWindowRect,
        GetWindowThreadProcessId, IsIconic, IsWindowVisible, WINDOWPLACEMENT,
    },
};

// 本次枚举的目标集合和最大面积候选，不跨查询缓存未核实的窗口句柄。
struct Search {
    // pids为本轮目标集合；found保存各PID最大主窗口及面积，不跨查询复用。
    pids: HashSet<u32>,
    found: HashMap<u32, (usize, i64)>,
}

/// rect 为窗口当前外框或最小化前的常规外框；满足最小尺寸阈值时返回面积。
fn candidate_area(rect: RECT) -> Option<i64> {
    let width = i64::from(rect.right) - i64::from(rect.left);
    let height = i64::from(rect.bottom) - i64::from(rect.top);
    (width >= 320 && height >= 200).then_some(width * height)
}

/// hwnd 为本次枚举的无宿主可见顶层窗口；最小化窗口改用常规还原边界判断是否为游戏主窗。
fn main_window_area(hwnd: HWND) -> Option<i64> {
    // SAFETY: hwnd 来自当前同步枚举；IsIconic 仅读取窗口最小化标志。
    if unsafe { IsIconic(hwnd) != 0 } {
        // placement 接收系统保存的还原前常规矩形，length 必须初始化为结构体字节数。
        let mut placement = WINDOWPLACEMENT {
            length: std::mem::size_of::<WINDOWPLACEMENT>() as u32,
            ..Default::default()
        };
        // SAFETY: hwnd 来自当前枚举，placement 指向当前栈上有效缓冲区。
        if unsafe { GetWindowPlacement(hwnd, &mut placement) } == 0 {
            return None;
        }
        return candidate_area(placement.rcNormalPosition);
    }
    let mut rect = RECT::default();
    // SAFETY: 系统枚举句柄仅借用，rect 在读取期间有效。
    if unsafe { GetWindowRect(hwnd, &mut rect) } == 0 {
        return None;
    }
    candidate_area(rect)
}

// hwnd 是枚举项，data 只借用当前Search；回调不改变窗口或进程，catch_unwind 防跨 FFI 展开。
// SAFETY: 签名符合 WNDENUMPROC，由同线程 EnumWindows 同步调用且 data 指向栈上存活的 Search。
unsafe extern "system" fn visit(hwnd: HWND, data: LPARAM) -> i32 {
    std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        // SAFETY: data 指向find调用期间存活的Search，EnumWindows同步执行回调。
        let search = unsafe { &mut *(data as *mut Search) };
        let mut pid = 0;
        // SAFETY: hwnd 来自当前枚举，pid是有效输出缓冲。
        unsafe { GetWindowThreadProcessId(hwnd, &mut pid) };
        if !search.pids.contains(&pid) {
            return 1;
        }
        // SAFETY: 仅读取系统窗口可见性与宿主关系，不修改外部窗口。
        let is_top_visible =
            unsafe { IsWindowVisible(hwnd) != 0 && GetWindow(hwnd, GW_OWNER).is_null() };
        if is_top_visible
            && let Some(area) = main_window_area(hwnd)
            && search
                .found
                .get(&pid)
                .is_none_or(|(_, previous)| area > *previous)
        {
            search.found.insert(pid, (hwnd.addr(), area));
        }
        1
    }))
    .unwrap_or(1)
}

/// pids 为刚核实的目标进程；返回同轮枚举结果，缺失表示当前没有符合条件的主窗口。
pub fn find(pids: &[u32]) -> HashMap<u32, HWND> {
    let mut search = Search {
        pids: pids.iter().copied().collect(),
        found: HashMap::new(),
    };
    if !pids.is_empty() {
        // SAFETY: search仅在本次同步枚举中借用，不跨线程或存储回调数据。
        unsafe { EnumWindows(Some(visit), &mut search as *mut Search as LPARAM) };
    }
    search
        .found
        .into_iter()
        .map(|(pid, (hwnd, _))| (pid, hwnd as HWND))
        .collect()
}

#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
mod tests {
    use super::*;
    use crate::multi_test_window::Fixture;
    use windows_sys::Win32::UI::WindowsAndMessaging::{SW_MINIMIZE, ShowWindow};

    #[test]
    fn minimized_main_window_is_still_found_by_normal_bounds() {
        // fixture 为测试独占原生窗口；最小化后仍应能按常规外框被找回。
        let fixture = Fixture::new();
        let pid = std::process::id();
        // SAFETY: fixture.hwnd 在本测试作用域内有效。
        unsafe { ShowWindow(fixture.hwnd, SW_MINIMIZE) };
        std::thread::sleep(std::time::Duration::from_millis(40));
        let found = find(&[pid]);
        assert!(found.contains_key(&pid));
        assert!(
            candidate_area(RECT {
                left: -32000,
                top: -32000,
                right: -31840,
                bottom: -31972,
            })
            .is_none()
        );
    }
}
