// 读取窗口 DWM 可见外框、透明细边框厚度及不透明核心矩形，供图钉遮挡检测复用。
use windows_sys::Win32::{
    Foundation::{HWND, RECT},
    Graphics::Dwm::{
        DWMWA_BORDER_COLOR, DWMWA_EXTENDED_FRAME_BOUNDS, DWMWA_VISIBLE_FRAME_BORDER_THICKNESS,
        DwmGetWindowAttribute,
    },
    UI::WindowsAndMessaging::{GetClassNameW, GetWindowRect},
};

/// DWM 透明边框颜色常量（DWMWA_COLOR_NONE）与核心框最小内缩（左右 2px、上下 1px）。
const HIDDEN_BORDER_COLOR: u32 = 0xFFFF_FFFE;
const MIN_CORE_INSET: (i32, i32) = (2, 1);

/// 读取窗口 DWM 可见细边框厚度（物理像素，钳制至 0..=16），查询失败返回 0。
pub(super) fn dwm_border_thickness(hwnd: HWND) -> i32 {
    let mut thickness = 0_u32;
    // SAFETY: DwmGetWindowAttribute 仅只读查询窗口边框厚度。
    let hr = unsafe {
        DwmGetWindowAttribute(
            hwnd,
            DWMWA_VISIBLE_FRAME_BORDER_THICKNESS as u32,
            (&mut thickness as *mut u32).cast(),
            std::mem::size_of::<u32>() as u32,
        )
    };
    if hr >= 0 {
        (thickness as i32).clamp(0, 16)
    } else {
        0
    }
}

/// 若窗口启用了 DWM 透明边框（DWMWA_BORDER_COLOR == DWMWA_COLOR_NONE），返回其透明边框厚度。
fn transparent_border_inset(hwnd: HWND) -> i32 {
    let mut color = 0_u32;
    // SAFETY: DwmGetWindowAttribute 仅只读查询窗口边框颜色属性。
    let hr = unsafe {
        DwmGetWindowAttribute(
            hwnd,
            DWMWA_BORDER_COLOR as u32,
            (&mut color as *mut u32).cast(),
            std::mem::size_of::<u32>() as u32,
        )
    };
    if hr >= 0 && color == HIDDEN_BORDER_COLOR {
        dwm_border_thickness(hwnd)
    } else {
        0
    }
}

/// 按主窗真实透明边框厚度将图钉矩形内缩为核心检测框（左右至少 2px、上下至少 1px 且覆盖顶边透明框）。
pub(super) fn pin_core_rect(owner: HWND, r: &RECT) -> Option<RECT> {
    if r.right <= r.left || r.bottom <= r.top {
        return None;
    }
    let border = dwm_border_thickness(owner);
    let ix = MIN_CORE_INSET.0.max(border).min((r.right - r.left - 1) / 2);
    let iy = MIN_CORE_INSET.1.max(border).min((r.bottom - r.top - 1) / 2);
    Some(RECT {
        left: r.left + ix,
        top: r.top + iy,
        right: r.right - ix,
        bottom: r.bottom - iy,
    })
}

/// 计算两矩形交集中心点；不相交返回 None，用于精确定位候选遮挡窗的点击核验坐标。
pub(super) fn intersection_center(a: &RECT, b: &RECT) -> Option<(i32, i32)> {
    let (l, t) = (a.left.max(b.left), a.top.max(b.top));
    let (r, bot) = (a.right.min(b.right), a.bottom.min(b.bottom));
    (r > l && bot > t).then_some((l + (r - l) / 2, t + (bot - t) / 2))
}

/// 读取窗口可见物理外框（优先 DWMWA_EXTENDED_FRAME_BOUNDS，失败回退 GetWindowRect）。
fn visible_window_rect(hwnd: HWND) -> Option<RECT> {
    let mut r = RECT::default();
    // SAFETY: DwmGetWindowAttribute 仅只读查询可见边界。
    let hr = unsafe {
        DwmGetWindowAttribute(
            hwnd,
            DWMWA_EXTENDED_FRAME_BOUNDS as u32,
            (&mut r as *mut RECT).cast(),
            std::mem::size_of::<RECT>() as u32,
        )
    };
    if hr >= 0 && r.right > r.left && r.bottom > r.top {
        return Some(r);
    }
    // SAFETY: GetWindowRect 仅只读查询窗口外框，失败返回零。
    (unsafe { GetWindowRect(hwnd, &mut r) != 0 } && r.right > r.left && r.bottom > r.top)
        .then_some(r)
}

/// 读取候选遮挡窗的不透明区域：若对方开启 DWM 透明边框（如相邻多开游戏窗），自动剥离其透明边框。
pub(super) fn opaque_window_rect(hwnd: HWND) -> Option<RECT> {
    let r = visible_window_rect(hwnd)?;
    let tb = transparent_border_inset(hwnd);
    if tb > 0 && r.right - r.left > tb * 2 && r.bottom - r.top > tb * 2 {
        Some(RECT {
            left: r.left + tb,
            top: r.top + tb,
            right: r.right - tb,
            bottom: r.bottom - tb,
        })
    } else {
        Some(r)
    }
}

/// 读取窗口类名（UTF-16 转 UTF-8），用于识别己方图钉浮层避免兄弟浮层互相误遮挡。
pub(super) fn window_class_name(hwnd: HWND) -> String {
    let mut buf = [0_u16; 64];
    // SAFETY: GetClassNameW 仅写入本地定长缓冲区，返回拷贝的 UTF-16 单元数。
    let len = unsafe { GetClassNameW(hwnd, buf.as_mut_ptr(), buf.len() as i32) };
    if len > 0 {
        String::from_utf16_lossy(&buf[..len as usize])
    } else {
        String::new()
    }
}
