// 用测试进程自己的离屏窗口验证跨线程异步设置与精确复测，不枚举或修改真实游戏。
use super::{ResizeTuning, exact};
use crate::{multi_layout::DpiScope, multi_test_window::Fixture};
use std::time::{Duration, Instant};

#[test]
// 同一原生夹具顺序验证候选与基线，都必须通过完整 750ms 精确复测。
fn async_and_baseline_keep_exact_size_on_owned_native_window() {
    let fixture = Fixture::new();
    let _dpi = DpiScope::new().unwrap();
    for (adaptive, width, height) in [(true, 640, 360), (false, 800, 450)] {
        let began = Instant::now();
        let measured = exact(
            fixture.hwnd,
            width,
            height,
            true,
            ResizeTuning {
                adaptive,
                asynchronous: adaptive,
            },
        )
        .unwrap();
        assert_eq!(
            measured.bounds.client.right - measured.bounds.client.left,
            width
        );
        assert_eq!(
            measured.bounds.client.bottom - measured.bounds.client.top,
            height
        );
        assert_eq!(measured.timing.confirm_samples, 3);
        assert!(measured.timing.confirm_wait_ms >= 750.0);
        assert!(began.elapsed() < Duration::from_secs(12));
        if adaptive {
            assert!(measured.timing.async_requests > 0);
            assert!(measured.timing.event_wakes > 0);
        } else {
            assert_eq!(measured.timing.async_requests, 0);
        }
    }
}
