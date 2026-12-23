//! 用崽记自己创建的 Win32 窗口验证最大化按钮启用与固定边缘尺寸，不启动或查找游戏。

use super::*;
#[cfg(feature = "win32-desktop-tests")]
use crate::multi_test_window::Fixture;
#[cfg(feature = "win32-desktop-tests")]
use std::time::Duration;
#[cfg(feature = "win32-desktop-tests")]
use windows_sys::Win32::UI::WindowsAndMessaging::{SW_MAXIMIZE, SW_RESTORE, ShowWindow};

/// bounds 是实测客户区，将四边转成可直接比较的物理坐标。
#[cfg(feature = "win32-desktop-tests")]
fn client_rect(bounds: WindowBounds) -> [i32; 4] {
    let rect = bounds.client;
    [rect.left, rect.top, rect.right, rect.bottom]
}

/// 等待测试窗口进入或退出最大化态，避免跨线程消息尚未被夹具泵送完成。
#[cfg(feature = "win32-desktop-tests")]
fn wait_zoomed(hwnd: HWND, expected: bool) {
    for _ in 0..50 {
        if (unsafe { IsZoomed(hwnd) != 0 }) == expected {
            return;
        }
        std::thread::sleep(Duration::from_millis(10));
    }
    assert_eq!(unsafe { IsZoomed(hwnd) != 0 }, expected);
}

/// 固定尺寸仅关闭边缘拖动、始终保留最大化按钮与画面，并允许原生程序设置大小。
#[cfg(feature = "win32-desktop-tests")]
#[test]
fn locking_preserves_client_bounds_maximize_box_and_programmatic_resize() {
    let fixture = Fixture::new();
    let hwnd = fixture.hwnd;
    let _dpi = DpiScope::new().unwrap();
    let original = style(hwnd).unwrap();
    let before = bounds(hwnd).unwrap();
    assert_eq!(original & EDGE_RESIZE, EDGE_RESIZE);
    assert_eq!(original & WS_MAXIMIZEBOX, WS_MAXIMIZEBOX);

    apply(hwnd, true).unwrap();
    apply(hwnd, true).unwrap();
    assert_eq!(style(hwnd).unwrap(), original & !EDGE_RESIZE);
    assert_eq!(style(hwnd).unwrap() & WS_MAXIMIZEBOX, WS_MAXIMIZEBOX);
    assert_eq!(client_rect(bounds(hwnd).unwrap()), client_rect(before));

    // resized 代表崽记调用原生尺寸设置，测试确认运行中的锁不会拦截。
    let mut resized = bounds(hwnd).unwrap().outer;
    resized.right += 72;
    resized.bottom += 48;
    refresh_frame(hwnd, Some(resized)).unwrap();
    let resized_client = client_rect(bounds(hwnd).unwrap());
    let [left, top, right, bottom] = client_rect(before);
    assert_eq!(resized_client, [left, top, right + 72, bottom + 48]);

    apply(hwnd, false).unwrap();
    assert_eq!(style(hwnd).unwrap(), original);
    assert_eq!(client_rect(bounds(hwnd).unwrap()), resized_client);
}

/// 对本来无边缘缩放的标题栏窗口，解锁不凭空加 WS_THICKFRAME，但仍启用最大化按钮。
#[cfg(feature = "win32-desktop-tests")]
#[test]
fn unlocking_only_restores_edge_flags_that_were_present() {
    let fixture = Fixture::new();
    let hwnd = fixture.hwnd;
    let fixed_style = style(hwnd).unwrap() & !(EDGE_RESIZE | WS_MAXIMIZEBOX);
    write_style(hwnd, fixed_style).unwrap();
    refresh_frame(hwnd, None).unwrap();

    apply(hwnd, true).unwrap();
    assert_eq!(style(hwnd).unwrap(), fixed_style | WS_MAXIMIZEBOX);
    apply(hwnd, false).unwrap();
    assert_eq!(style(hwnd).unwrap(), fixed_style | WS_MAXIMIZEBOX);
}

/// 模拟游戏原生无 WS_MAXIMIZEBOX 样式：未锁定、未知偏好及锁定态均启用最大化并正常还原。
#[cfg(feature = "win32-desktop-tests")]
#[test]
fn enables_maximize_box_on_game_like_window_and_restores_client_size() {
    let fixture = Fixture::new();
    let hwnd = fixture.hwnd;
    let _dpi = DpiScope::new().unwrap();
    // 模拟游戏原生样式（带标题栏、系统菜单、最小化与边缘缩放，但无最大化按钮）。
    let native_like = style(hwnd).unwrap() & !WS_MAXIMIZEBOX;
    write_style(hwnd, native_like).unwrap();
    refresh_frame(hwnd, None).unwrap();
    let before = bounds(hwnd).unwrap();

    // 未知偏好与未锁定均应补启 WS_MAXIMIZEBOX 且不改变客户区。
    apply_policy(hwnd, None).unwrap();
    assert_eq!(style(hwnd).unwrap(), native_like | WS_MAXIMIZEBOX);
    assert_eq!(client_rect(bounds(hwnd).unwrap()), client_rect(before));

    // 开启固定尺寸后仍保留 WS_MAXIMIZEBOX，支持放大与还原回原尺寸。
    apply(hwnd, true).unwrap();
    assert_eq!(style(hwnd).unwrap() & EDGE_RESIZE, 0);
    assert_eq!(style(hwnd).unwrap() & WS_MAXIMIZEBOX, WS_MAXIMIZEBOX);

    // SAFETY: fixture.hwnd 由本测试独占创建与销毁。
    unsafe { ShowWindow(hwnd, SW_MAXIMIZE) };
    wait_zoomed(hwnd, true);
    unsafe { ShowWindow(hwnd, SW_RESTORE) };
    wait_zoomed(hwnd, false);
    assert_eq!(bounds(hwnd).unwrap().client_size(), before.client_size());
}

/// 不具备完整标题栏三键前提的窗口不能被凭空补加 WS_MAXIMIZEBOX。
#[test]
fn non_caption_window_does_not_gain_maximize_box() {
    let plain = WS_THICKFRAME;
    assert_eq!(target_style(plain, 0, None), WS_THICKFRAME);
    assert_eq!(target_style(plain, 0, Some(true)), 0);
}
