//! 离屏真实 Win32 窗口测试：验证纯享模式样式剥离/还原、工作区回正、尺寸锁联动、最大化还原与图钉隔离。

use super::*;
use crate::{
    multi_caption_watch::{
        overlay_for,
        tests::{Fixture as CaptionFixture, wait_for},
        untrack_sync,
    },
    multi_layout_math::FrameInsets,
    multi_test_window::Fixture,
    multi_window_bounds::{WindowBounds, frame},
    multi_window_size_lock,
};
use std::time::Duration;
use windows_sys::Win32::{
    Foundation::RECT,
    UI::WindowsAndMessaging::{
        IsWindowVisible, SW_MAXIMIZE, SWP_NOACTIVATE, SWP_NOSIZE, SWP_NOZORDER, SetWindowPos,
        ShowWindow,
    },
};

/// 读取测试窗口当前的 Win32 GWL_STYLE 样式位。
fn style_bits(hwnd: HWND) -> u32 {
    win32::get_long(hwnd, GWL_STYLE).unwrap()
}

/// 将 Win32 矩形压平为四元组便于断言比较。
fn rect_tuple(rect: RECT) -> (i32, i32, i32, i32) {
    (rect.left, rect.top, rect.right, rect.bottom)
}

/// 将四边边框厚度压平为四元组便于断言比较。
fn insets_tuple(insets: FrameInsets) -> (i32, i32, i32, i32) {
    (insets.left, insets.top, insets.right, insets.bottom)
}

/// 等待测试窗口进入或退出最大化态，避免跨线程消息尚未被夹具泵送完成。
fn wait_zoomed(hwnd: HWND, expected: bool) {
    for _ in 0..50 {
        if (unsafe { IsZoomed(hwnd) != 0 }) == expected {
            return;
        }
        std::thread::sleep(Duration::from_millis(10));
    }
    assert_eq!(unsafe { IsZoomed(hwnd) != 0 }, expected);
}

/// 校验窗口已达到纯享零边框状态：外框、可见边界与客户区完全重合且四边装饰均为零。
fn assert_zero_frame(hwnd: HWND, measured: &WindowBounds) {
    assert_eq!(rect_tuple(measured.outer), rect_tuple(measured.client));
    assert_eq!(rect_tuple(measured.visible), rect_tuple(measured.client));
    assert_eq!(insets_tuple(frame(hwnd, measured)), (0, 0, 0, 0));
}

/// 开启纯享模式应剥离标题栏/可调边框/最大化键、保留任务栏必需位并精确保持客户区尺寸。
#[test]
fn pure_mode_strips_frame_preserves_client_size_and_clamps_work_area_on_restore() {
    let fixture = Fixture::new();
    let hwnd = fixture.hwnd;
    let _dpi = DpiScope::new().unwrap();
    // 未启用时关闭纯享应走快路径且不改样式。
    let original = style_bits(hwnd);
    apply_with_size_lock(hwnd, false, Some(false)).unwrap();
    assert!(!is_pure_mode_window(hwnd));
    assert_eq!(style_bits(hwnd), original);

    let before = bounds(hwnd).unwrap();
    apply_with_size_lock(hwnd, true, Some(false)).unwrap();
    assert!(is_pure_mode_window(hwnd));
    let pure_style = style_bits(hwnd);
    assert_eq!(pure_style & PURE_STRIP_STYLE, 0);
    assert_eq!(
        pure_style & (WS_SYSMENU | WS_MINIMIZEBOX),
        WS_SYSMENU | WS_MINIMIZEBOX
    );
    let pure_bounds = bounds(hwnd).unwrap();
    assert_eq!(pure_bounds.client_size(), before.client_size());
    assert_zero_frame(hwnd, &pure_bounds);

    // 将无标题栏窗口紧贴工作区顶部，关闭纯享恢复标题栏时须钳制回工作区内避免标题栏顶出屏幕。
    let work = crate::multi_monitors::work_for_window(hwnd).unwrap();
    let flags = SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE;
    unsafe {
        SetWindowPos(
            hwnd,
            std::ptr::null_mut(),
            work.left + 40,
            work.top,
            0,
            0,
            flags,
        );
    }
    apply_with_size_lock(hwnd, false, Some(false)).unwrap();
    assert!(!is_pure_mode_window(hwnd));
    let restored_style = style_bits(hwnd);
    assert_eq!(restored_style & WS_CAPTION, WS_CAPTION);
    assert_eq!(restored_style & WS_THICKFRAME, WS_THICKFRAME);
    let restored = bounds(hwnd).unwrap();
    assert_eq!(restored.client_size(), before.client_size());
    assert!(restored.visible.top >= work.top);
}

/// 验证纯享模式与固定窗口尺寸的双向组合顺序：互不破坏目标样式位。
#[test]
fn pure_mode_composes_cleanly_with_size_lock_transitions() {
    let fixture = Fixture::new();
    let hwnd = fixture.hwnd;
    let _dpi = DpiScope::new().unwrap();

    // 组合 1：固定尺寸开 -> 纯享开 -> 固定尺寸关（保持无边框）-> 纯享关（恢复 WS_THICKFRAME）。
    multi_window_size_lock::apply(hwnd, true).unwrap();
    assert_eq!(style_bits(hwnd) & WS_THICKFRAME, 0);
    apply_with_size_lock(hwnd, true, Some(true)).unwrap();
    multi_window_size_lock::apply(hwnd, false).unwrap();
    assert!(is_pure_mode_window(hwnd));
    assert_eq!(style_bits(hwnd) & PURE_STRIP_STYLE, 0);
    apply_with_size_lock(hwnd, false, Some(false)).unwrap();
    let first = style_bits(hwnd);
    assert_eq!(first & WS_CAPTION, WS_CAPTION);
    assert_eq!(first & WS_THICKFRAME, WS_THICKFRAME);

    // 组合 2：固定尺寸关 -> 纯享开 -> 固定尺寸开（跳过）-> 纯享关（恢复标题栏且保持 WS_THICKFRAME 锁定）。
    apply_with_size_lock(hwnd, true, Some(false)).unwrap();
    multi_window_size_lock::apply(hwnd, true).unwrap();
    assert!(is_pure_mode_window(hwnd));
    apply_with_size_lock(hwnd, false, Some(true)).unwrap();
    let second = style_bits(hwnd);
    assert_eq!(second & WS_CAPTION, WS_CAPTION);
    assert_eq!(second & WS_MAXIMIZEBOX, WS_MAXIMIZEBOX);
    assert_eq!(second & WS_THICKFRAME, 0);
}

/// 最大化窗口开启纯享模式时须先还原为常规态再剥离边框，避免无标题栏卡在放大态。
#[test]
fn enabling_pure_mode_on_maximized_window_restores_normal_cleanly() {
    let fixture = Fixture::new();
    let hwnd = fixture.hwnd;
    let _dpi = DpiScope::new().unwrap();
    unsafe { ShowWindow(hwnd, SW_MAXIMIZE) };
    wait_zoomed(hwnd, true);
    apply_with_size_lock(hwnd, true, Some(false)).unwrap();
    assert_eq!(unsafe { IsZoomed(hwnd) }, 0);
    assert!(is_pure_mode_window(hwnd));
    assert_eq!(style_bits(hwnd) & PURE_STRIP_STYLE, 0);
    assert_zero_frame(hwnd, &bounds(hwnd).unwrap());
}

/// 纯享模式下不显示自绘 ZaijiCaptionPin，但仍隐藏原游戏 Win32Window0title 并在退出时恢复。
#[test]
fn pure_mode_hides_native_game_pin_without_showing_overlay() {
    let fixture = CaptionFixture::new();
    let origin = bounds(fixture.owner).unwrap().outer;
    apply_with_size_lock(fixture.owner, true, Some(false)).unwrap();
    crate::multi_window_caption::track(fixture.owner);
    wait_for(|| unsafe { IsWindowVisible(fixture.pin) == 0 });
    assert!(overlay_for(fixture.owner).is_none());
    // 关闭纯享模式后恢复标题栏并放回独立离屏槽位（防并行最大化测试窗口在主屏遮挡浮层），确认浮层显示与退出恢复。
    apply_with_size_lock(fixture.owner, false, Some(false)).unwrap();
    // SAFETY: fixture.owner 由本测试独占创建，仅放回初始离屏坐标避免与其他并行测试窗口重叠。
    unsafe {
        windows_sys::Win32::UI::WindowsAndMessaging::SetWindowPos(
            fixture.owner,
            std::ptr::null_mut(),
            origin.left,
            origin.top,
            0,
            0,
            windows_sys::Win32::UI::WindowsAndMessaging::SWP_NOSIZE
                | windows_sys::Win32::UI::WindowsAndMessaging::SWP_NOZORDER
                | windows_sys::Win32::UI::WindowsAndMessaging::SWP_NOACTIVATE,
        );
    }
    wait_for(|| overlay_for(fixture.owner).is_some_and(|ov| unsafe { IsWindowVisible(ov) != 0 }));
    untrack_sync(fixture.owner);
    wait_for(|| unsafe { IsWindowVisible(fixture.pin) != 0 });
}

/// 满高窗口关闭纯享后即便总高超过工作区，仍须将顶出上方的标题栏拉回 work.top 且保持横轴钳制。
#[test]
fn clamp_visible_origin_keeps_titlebar_reachable_when_restored_window_exceeds_work_height() {
    let work = RECT {
        left: 0,
        top: 0,
        right: 1920,
        bottom: 1040,
    };
    let insets = FrameInsets {
        left: 1,
        right: 1,
        top: 1,
        bottom: 1,
    };
    // 满高纯享窗恢复 32px 标题栏后高度达 1072 > 1040 且顶部被顶至 -32，横轴同时略越右界。
    let tall = RECT {
        left: 700,
        top: -32,
        right: 1980,
        bottom: 1040,
    };
    assert_eq!(win32::clamp_visible_origin(work, tall, insets), (641, 0));
}
