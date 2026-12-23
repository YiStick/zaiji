// 自绘标题栏图钉浮层的常驻置顶 Z 序同步、原子显示/隐藏提交与退出原图钉恢复。
use crate::multi_caption_pin_present::present_pin_window;
use windows_sys::Win32::{
    Foundation::{HWND, RECT},
    UI::WindowsAndMessaging::{
        DestroyWindow, GW_HWNDPREV, GetWindow, HWND_TOPMOST, IsIconic, IsWindow, IsWindowVisible,
        SET_WINDOW_POS_FLAGS, SW_HIDE, SW_SHOWNOACTIVATE, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
        SWP_NOZORDER, SWP_SHOWWINDOW, SetWindowPos, ShowWindow, ShowWindowAsync,
    },
};

#[path = "multi_caption_pin_occlude.rs"]
mod occlude;

#[path = "multi_caption_pin_topmost.rs"]
mod topmost;

pub(crate) use occlude::check_occluded;
pub(crate) use topmost::{
    handle_mouse_activate, is_topmost, restore_foreground_if_overlay, toggle_owner_topmost,
};

/// 向上扫描置顶 Z 序链判断浮层相对主窗位置时的最大步数上限，避免异常环路死循环。
const MAX_ZORDER_WALK_STEPS: usize = 64;

/// 仅原地原子显示浮层而不改变其 Z 序、位置、尺寸与激活焦点。
fn show_in_place(overlay: HWND, final_flags: SET_WINDOW_POS_FLAGS) {
    // SAFETY: overlay 为本线程浮层句柄，SWP_NOZORDER 仅触发显示不改层级。
    unsafe {
        SetWindowPos(
            overlay,
            std::ptr::null_mut(),
            0,
            0,
            0,
            0,
            final_flags | SWP_NOZORDER,
        );
    }
}

/// 判断常驻置顶浮层在置顶带内是否已位于同样置顶的主窗上方。
fn is_above_topmost_owner(owner: HWND, overlay: HWND) -> bool {
    // SAFETY: GetWindow 仅只读遍历 Z 序链表，句柄失效时返回空指针。
    unsafe {
        let mut cur = GetWindow(owner, GW_HWNDPREV);
        for _ in 0..MAX_ZORDER_WALK_STEPS {
            if cur.is_null() {
                return false;
            }
            if cur == overlay {
                return true;
            }
            cur = GetWindow(cur, GW_HWNDPREV);
        }
    }
    false
}

/// 保持浮层常驻 WS_EX_TOPMOST 并位于 owner 上方；show 为真时原子附带 SWP_SHOWWINDOW。
/// 浮层不降出置顶带（遮挡改由 is_rect_occluded 显隐控制），彻底消除跨进程前台锁压底与切层抖动。
pub(crate) fn sync_z_order(owner: HWND, overlay: HWND, show: bool) {
    // SAFETY: 仅对已核实主窗与本线程常驻置顶浮层做只读查询与无激活同带重排。
    unsafe {
        if IsWindow(owner) == 0 || IsWindow(overlay) == 0 {
            return;
        }
        let base_flags = SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE;
        let final_flags = if show {
            base_flags | SWP_SHOWWINDOW
        } else {
            base_flags
        };
        if !is_topmost(overlay) {
            SetWindowPos(overlay, HWND_TOPMOST, 0, 0, 0, 0, final_flags);
            return;
        }
        if is_topmost(owner) {
            if !is_above_topmost_owner(owner, overlay) {
                SetWindowPos(overlay, HWND_TOPMOST, 0, 0, 0, 0, final_flags);
            } else if show {
                show_in_place(overlay, final_flags);
            }
            return;
        }
        // 非置顶主窗天然低于常驻置顶浮层，无需任何 Z 序切换，零闪烁零抖动。
        if show {
            show_in_place(overlay, final_flags);
        }
    }
}

/// 在不持有任何可变借用的情况下提交绘制结果，并按需以单次原子 Z 序调用显示浮层。
pub(crate) fn commit_paint(paint: Option<(HWND, RECT, Vec<u8>)>, show: Option<(HWND, HWND)>) {
    if let Some((overlay, rect, pixels)) = paint {
        let _ = present_pin_window(overlay, &rect, &pixels);
    }
    if let Some((owner, overlay)) = show {
        sync_z_order(owner, overlay, true);
    }
}

/// 隐藏浮层窗口，不改变焦点与 Z 序。
pub(crate) fn hide_overlay_hwnd(overlay: HWND) {
    // SAFETY: overlay 为本线程创建的浮层句柄，失效时 ShowWindow 安全返回零。
    unsafe {
        if IsWindow(overlay) != 0 {
            ShowWindow(overlay, SW_HIDE);
        }
    }
}

/// 销毁本客户端浮层，并在所属游戏主窗仍可见且未最小化时异步恢复原游戏 Win32Window0title。
pub(crate) fn destroy_and_restore(owner: HWND, overlay: HWND, hidden_pins: Vec<HWND>) {
    // SAFETY: overlay 属于本线程；原游戏图钉通过 ShowWindowAsync 异步恢复，不阻塞外部线程。
    unsafe {
        if !overlay.is_null() && IsWindow(overlay) != 0 {
            DestroyWindow(overlay);
        }
        let restore_visible = !owner.is_null()
            && IsWindow(owner) != 0
            && IsIconic(owner) == 0
            && IsWindowVisible(owner) != 0;
        for pin in hidden_pins {
            if restore_visible && !pin.is_null() && IsWindow(pin) != 0 {
                ShowWindowAsync(pin, SW_SHOWNOACTIVATE);
            }
        }
    }
}
