// 负责受管主窗的置顶状态查询、跨进程前景权移交置顶切换及取消点击时的焦点归还（全程 try_borrow 零阻塞）。
use crate::{
    multi_caption_pin_store::OVERLAYS,
    multi_caption_pin_theme::detect_titlebar_tone,
    multi_caption_pin_zorder::{commit_paint, sync_z_order},
};
use windows_sys::Win32::{
    Foundation::{HWND, LPARAM, LRESULT},
    UI::WindowsAndMessaging::{
        AllowSetForegroundWindow, GWL_EXSTYLE, GetForegroundWindow, GetWindowLongW,
        GetWindowThreadProcessId, HWND_NOTOPMOST, HWND_TOPMOST, IsWindow, IsWindowVisible,
        MA_ACTIVATE, MA_NOACTIVATE, SET_WINDOW_POS_FLAGS, SWP_ASYNCWINDOWPOS, SWP_NOACTIVATE,
        SWP_NOMOVE, SWP_NOSENDCHANGING, SWP_NOSIZE, SetForegroundWindow, SetWindowPos,
        WM_LBUTTONDOWN, WS_EX_TOPMOST,
    },
};

/// 切换主窗置顶状态时的公共标志：保留位置尺寸、跳过 WM_WINDOWPOSCHANGING 防游戏截断宽度。
const TOPMOST_FLAGS: SET_WINDOW_POS_FLAGS =
    SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOSENDCHANGING;

/// 查询指定窗口当前是否带有 WS_EX_TOPMOST 置顶扩展样式。
pub(crate) fn is_topmost(hwnd: HWND) -> bool {
    // SAFETY: GetWindowLongW 只读查询扩展样式，句柄失效时返回零。
    (unsafe { GetWindowLongW(hwnd, GWL_EXSTYLE) } as u32 & WS_EX_TOPMOST) != 0
}

/// 决策鼠标点击图钉时的激活策略：仅对“失焦且未置顶”主窗的左键点击放行 MA_ACTIVATE 获取前台权。
pub(crate) fn handle_mouse_activate(owner_key: usize, lparam: LPARAM) -> LRESULT {
    let trigger_msg = ((lparam >> 16) & 0xFFFF) as u32;
    let owner = owner_key as HWND;
    // SAFETY: GetForegroundWindow 仅只读获取当前前台窗口句柄。
    let fg = unsafe { GetForegroundWindow() };
    if trigger_msg == WM_LBUTTONDOWN && fg != owner && !is_topmost(owner) {
        OVERLAYS.with(|map| {
            if let Ok(mut map) = map.try_borrow_mut()
                && let Some(entry) = map.get_mut(&owner_key)
            {
                entry.prev_foreground = fg;
            }
        });
        return MA_ACTIVATE as LRESULT;
    }
    MA_NOACTIVATE as LRESULT
}

/// 若取消点击或捕获丢失时焦点仍停留在图钉浮层上，归还给原前景窗口，绝不滞留浮层焦点。
pub(crate) fn restore_foreground_if_overlay(owner_key: usize, overlay: HWND) {
    let prev = OVERLAYS.with(|map| {
        map.try_borrow_mut().ok().and_then(|mut m| {
            m.get_mut(&owner_key)
                .map(|entry| std::mem::replace(&mut entry.prev_foreground, std::ptr::null_mut()))
        })
    });
    let Some(prev) = prev else {
        return;
    };
    // SAFETY: 仅当本浮层仍是当前前景窗口且原前景窗口仍存活可见时归还焦点。
    unsafe {
        if GetForegroundWindow() == overlay
            && !prev.is_null()
            && prev != overlay
            && IsWindow(prev) != 0
            && IsWindowVisible(prev) != 0
        {
            SetForegroundWindow(prev);
        }
    }
}

/// 切换所属主窗的 WS_EX_TOPMOST 置顶状态，并在零借用状态下完成 DWM 查询后同步刷新浮层图标与 Z 序。
pub(crate) fn toggle_owner_topmost(owner_key: usize) {
    let owner = owner_key as HWND;
    // SAFETY: IsWindow 只读核实主窗句柄有效性，失效时直接返回。
    if unsafe { IsWindow(owner) == 0 } {
        return;
    }
    let (overlay_hwnd, prev_fg) = OVERLAYS.with(|map| {
        map.try_borrow_mut()
            .ok()
            .and_then(|mut m| {
                m.get_mut(&owner_key).map(|entry| {
                    (
                        entry.overlay,
                        std::mem::replace(&mut entry.prev_foreground, std::ptr::null_mut()),
                    )
                })
            })
            .unwrap_or((std::ptr::null_mut(), std::ptr::null_mut()))
    });
    let want_topmost = !is_topmost(owner);
    let target_insert = if want_topmost {
        HWND_TOPMOST
    } else {
        HWND_NOTOPMOST
    };
    if !crate::multi_window_responsive::is_responsive_within(owner, 60) {
        // SAFETY: 目标窗口消息泵暂未响应，改用 SWP_ASYNCWINDOWPOS 异步投递置顶请求，绝不挂起图钉消息线程。
        unsafe {
            SetWindowPos(
                owner,
                target_insert,
                0,
                0,
                0,
                0,
                TOPMOST_FLAGS | SWP_ASYNCWINDOWPOS,
            );
        }
        return;
    }
    // SAFETY: 激活窗与取消置顶均不改焦点；失焦窗点置顶时已由 MA_ACTIVATE 获取前景权，交还主窗后置顶。
    unsafe {
        if want_topmost {
            let mut owner_pid = 0_u32;
            GetWindowThreadProcessId(owner, &mut owner_pid);
            if owner_pid != 0 {
                AllowSetForegroundWindow(owner_pid);
            }
            if !overlay_hwnd.is_null() && GetForegroundWindow() == overlay_hwnd {
                SetForegroundWindow(owner);
            }
        }
        SetWindowPos(owner, target_insert, 0, 0, 0, 0, TOPMOST_FLAGS);
        if want_topmost && !is_topmost(owner) {
            SetForegroundWindow(owner);
            SetWindowPos(owner, HWND_TOPMOST, 0, 0, 0, 0, TOPMOST_FLAGS);
        }
        if !overlay_hwnd.is_null()
            && GetForegroundWindow() == overlay_hwnd
            && !prev_fg.is_null()
            && IsWindow(prev_fg) != 0
        {
            SetForegroundWindow(prev_fg);
        }
    }
    if !overlay_hwnd.is_null() {
        sync_z_order(owner, overlay_hwnd, false);
    }
    let actual_pinned = is_topmost(owner);
    // SAFETY: GetForegroundWindow 仅只读获取当前前台窗口句柄。
    let fg = unsafe { GetForegroundWindow() };
    let active = fg == owner || fg == overlay_hwnd;
    let tone = detect_titlebar_tone(owner, active);
    let paint = OVERLAYS.with(|map| {
        let mut map = map.try_borrow_mut().ok()?;
        let entry = map.get_mut(&owner_key)?;
        entry.pinned = actual_pinned;
        entry.active = active;
        entry.tone = tone;
        entry.prepare_paint()
    });
    commit_paint(paint, None);
}
