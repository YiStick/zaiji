// 验证非最大化窗口 16:9 客户区几何判定、尺寸换算、拖边回正及最大化铺满不回退。
use super::*;
#[cfg(feature = "win32-desktop-tests")]
use crate::{multi_test_window::Fixture, multi_window_aspect_preference};
#[cfg(feature = "win32-desktop-tests")]
use std::sync::Mutex;
#[cfg(feature = "win32-desktop-tests")]
use windows_sys::Win32::UI::WindowsAndMessaging::{IsZoomed, SW_MAXIMIZE, SW_RESTORE, ShowWindow};

// 串行化修改全局 16:9 开关的测试，避免并发测试相互覆盖进程内偏好状态。
#[cfg(feature = "win32-desktop-tests")]
static PREF_LOCK: Mutex<()> = Mutex::new(());

// 退出测试作用域时自动恢复 16:9 全局开关为默认开启态。
#[cfg(feature = "win32-desktop-tests")]
struct AspectGuard(bool);
#[cfg(feature = "win32-desktop-tests")]
impl Drop for AspectGuard {
    fn drop(&mut self) {
        multi_window_aspect_preference::publish(self.0);
    }
}

#[test]
fn is_client_16_9_checks_exact_and_tolerance() {
    assert!(is_client_16_9(1280, 720));
    assert!(is_client_16_9(1920, 1080));
    assert!(is_client_16_9(356, 200));
    // 容许非高 DPI ±1px 量化偏差（|9*1280 - 16*721| = 16 <= 16）。
    assert!(is_client_16_9(1280, 721));
    assert!(!is_client_16_9(1280, 700));
    assert!(!is_client_16_9(1276, 673));
    assert!(!is_client_16_9(0, 720));
    assert!(!is_client_16_9(-1280, 720));
}

#[test]
fn fit_client_16_9_clamps_to_min_max_and_minimizes_jump() {
    // 拖边时外框按 16:9 扣掉标题栏导致客户区偏扁（1276×673），应优先补回高度至 1276×718。
    assert_eq!(fit_client_16_9(1276, 673, 1920, 1000), Some((1276, 718)));
    // 超出显示器工作区扣框上限时，应严格钳制在工作区最大 16:9 客户区内（1778×1000）。
    let clamped = fit_client_16_9(2200, 1200, 1920, 1000).unwrap();
    assert_eq!(clamped, (1778, 1000));
    assert!(is_client_16_9(clamped.0, clamped.1));
    // 过小拖动结果抬升至最小合法 16:9 客户区（356×200）。
    assert_eq!(fit_client_16_9(200, 150, 1920, 1000), Some((356, 200)));
    // 工作区本身放不下最小 16:9 客户区时返回 None。
    assert_eq!(fit_client_16_9(800, 500, 300, 150), None);
    // 极端 i32::MIN / i32::MAX 拖拽宽高不得发生曼哈顿距离 i32 减法溢出。
    assert_eq!(
        fit_client_16_9(i32::MIN, i32::MIN, 1920, 1080),
        Some((356, 200))
    );
    assert_eq!(
        fit_client_16_9(i32::MAX, i32::MAX, 1920, 1080),
        Some((1920, 1080))
    );
}

#[cfg(feature = "win32-desktop-tests")]
#[test]
fn snap_window_now_corrects_non_16_9_normal_window_and_skips_when_disabled() {
    let _serial = PREF_LOCK.lock().unwrap();
    let _guard = AspectGuard(multi_window_aspect_preference::enabled());
    let fixture = Fixture::new();
    let _dpi = DpiScope::new().unwrap();
    // 先将离屏测试窗设为明显偏离 16:9 的客户区尺寸 800×520。
    crate::multi_window_resize::exact(fixture.hwnd, 800, 520, false, Default::default()).unwrap();
    multi_window_aspect_preference::publish(true);
    assert!(snap_window_now(fixture.hwnd).unwrap());
    let after = multi_window_bounds::bounds(fixture.hwnd).unwrap();
    let (w, h) = after.client_size();
    assert!(
        is_client_16_9(w, h),
        "回正后客户区应满足 16:9，实际 {w}x{h}"
    );
    let recorded = crate::multi_window_maximize::snapshot(fixture.hwnd).unwrap();
    assert_eq!((recorded.client_width, recorded.client_height), (w, h));
    // 关闭 16:9 开关后，非 16:9 尺寸不再被回正。
    multi_window_aspect_preference::publish(false);
    crate::multi_window_resize::exact(fixture.hwnd, 800, 520, false, Default::default()).unwrap();
    assert!(!snap_window_now(fixture.hwnd).unwrap());
    let untouched = multi_window_bounds::bounds(fixture.hwnd).unwrap();
    assert_eq!(untouched.client_size(), (800, 520));
}

#[cfg(feature = "win32-desktop-tests")]
#[test]
fn snap_window_now_never_shrinks_maximized_window() {
    let _serial = PREF_LOCK.lock().unwrap();
    let _guard = AspectGuard(multi_window_aspect_preference::enabled());
    let fixture = Fixture::new();
    let _dpi = DpiScope::new().unwrap();
    multi_window_aspect_preference::publish(true);
    // SAFETY: fixture.hwnd 由本测试独占创建与销毁。
    unsafe { ShowWindow(fixture.hwnd, SW_MAXIMIZE) };
    std::thread::sleep(Duration::from_millis(60));
    assert_ne!(unsafe { IsZoomed(fixture.hwnd) }, 0);
    let before = multi_window_bounds::bounds(fixture.hwnd).unwrap();
    assert!(!snap_window_now(fixture.hwnd).unwrap());
    let after = multi_window_bounds::bounds(fixture.hwnd).unwrap();
    assert_ne!(unsafe { IsZoomed(fixture.hwnd) }, 0);
    assert_eq!(after.visible.left, before.visible.left);
    assert_eq!(after.visible.right, before.visible.right);
    assert_eq!(after.visible.top, before.visible.top);
    assert_eq!(after.visible.bottom, before.visible.bottom);
    unsafe { ShowWindow(fixture.hwnd, SW_RESTORE) };
}
