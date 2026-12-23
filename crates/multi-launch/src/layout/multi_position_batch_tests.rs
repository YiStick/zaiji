// 使用测试拥有的延迟消息窗口验证批量异步请求、真实观察和失效窗口的整批拒绝。
use super::*;
use crate::multi_window_bounds::bounds;
use crate::{multi_layout::DpiScope, multi_test_window::Fixture};

#[test]
fn delayed_native_windows_are_observed_after_one_request_each() {
    for asynchronous in [false, true] {
        let first = Fixture::with_initial_delay(Duration::from_millis(180));
        let second = Fixture::with_initial_delay(Duration::from_millis(180));
        let _dpi = DpiScope::new().unwrap();
        let requests: Vec<_> = [first.hwnd, second.hwnd]
            .iter()
            .enumerate()
            .map(|(index, hwnd)| {
                let actual = bounds(*hwnd).unwrap();
                (
                    *hwnd,
                    actual.visible.left + 20 + index as i32,
                    actual.visible.top + 25,
                    actual,
                )
            })
            .collect();
        let report = place(&requests, asynchronous).unwrap();
        assert_eq!(report.requests, 2);
        assert!(report.samples >= 4);
        for (hwnd, x, y, before) in &requests {
            let actual = bounds(*hwnd).unwrap();
            assert_eq!((actual.visible.left, actual.visible.top), (*x, *y));
            assert_eq!(
                actual.client.right - actual.client.left,
                before.client.right - before.client.left
            );
        }
    }
}

#[test]
fn an_invalid_member_rejects_the_whole_batch_before_any_position_submission() {
    let first = Fixture::new();
    let second = Fixture::new();
    let _dpi = DpiScope::new().unwrap();
    let initial = bounds(first.hwnd).unwrap();
    let other = bounds(second.hwnd).unwrap();
    let dead = second.hwnd;
    drop(second);
    assert!(
        place(
            &[
                (
                    first.hwnd,
                    initial.visible.left + 20,
                    initial.visible.top,
                    initial
                ),
                (dead, other.visible.left + 20, other.visible.top, other)
            ],
            true
        )
        .is_err()
    );
    let after = bounds(first.hwnd).unwrap();
    assert_eq!(
        (initial.visible.left, initial.visible.top),
        (after.visible.left, after.visible.top)
    );
}
