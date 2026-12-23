// 用可控时钟回放600ms确认、迟到反弹、实际尺寸调整及位置未确认；不接触游戏窗口。
use crate::{multi_window_bounds::WindowBounds, multi_window_confirmation::Confirmation};
use std::{cell::Cell, rc::Rc};
use windows_sys::Win32::Foundation::RECT;

/// width为模拟客户区，外框固定装饰；位置不参与尺寸匹配。
fn sample(width: i32) -> WindowBounds {
    WindowBounds {
        client: RECT {
            left: 0,
            top: 0,
            right: width,
            bottom: 720,
        },
        outer: RECT {
            left: 0,
            top: 0,
            right: width + 22,
            bottom: 776,
        },
        visible: RECT::default(),
    }
}

/// rebound为尺寸反弹区间，initial为首次尺寸，position控制实际位置能否确认。
fn replay(
    requested: u64,
    initial: i32,
    rebound: Option<(u64, u64)>,
    position: bool,
) -> (u64, u32, Confirmation) {
    let clock = Cell::new(0);
    let requests = Cell::new(0);
    let applied = Cell::new(false);
    let mut policy = Confirmation::new(requested, true, Rc::new(Cell::new(position)));
    let result = super::adaptive::settle_strategy(
        1280,
        720,
        || {
            let changed = rebound.is_some_and(|(start, end)| (start..end).contains(&clock.get()));
            Ok(sample(if changed {
                1278
            } else if applied.get() {
                1280
            } else {
                initial
            }))
        },
        |_, _| {
            requests.set(requests.get() + 1);
            applied.set(true);
            Ok(())
        },
        |ms, _| clock.set(clock.get() + ms),
        || clock.get(),
        &mut policy,
    );
    assert!(result.is_ok());
    (clock.get(), requests.get(), policy)
}

#[test]
fn unchanged_exact_windows_use_three_two_hundred_ms_samples_only_when_enabled() {
    for (requested, expected) in [(750, 750), (600, 600)] {
        let (elapsed, requests, policy) = replay(requested, 1280, None, true);
        assert_eq!(elapsed, expected);
        assert_eq!(requests, 0);
        assert_eq!(policy.report.used_ms, Some(expected));
        assert_eq!(policy.report.fallback, None);
    }
}

#[test]
fn late_size_rebounds_permanently_restart_the_full_confirmation() {
    for change in [150, 350, 550] {
        let (elapsed, _, policy) = replay(600, 1280, Some((change, change + 200)), true);
        assert!(elapsed >= change + 200 + 750);
        assert_eq!(policy.report.used_ms, Some(750));
        assert_eq!(policy.report.fallback, Some("size-changed"));
    }
}

#[test]
fn initial_mismatch_never_reenters_the_fast_path_after_a_resize_request() {
    let (elapsed, requests, policy) = replay(600, 1136, None, true);
    assert_eq!(requests, 1);
    assert_eq!(elapsed, 750);
    assert_eq!(policy.report.used_ms, Some(750));
    assert_eq!(policy.report.fallback, Some("initial-size-mismatch"));
}

#[test]
fn an_unconfirmed_position_does_not_pass_fast_confirmation() {
    let (elapsed, requests, policy) = replay(600, 1280, None, false);
    assert_eq!(requests, 0);
    assert_eq!(elapsed, 600 + 750);
    assert_eq!(policy.report.used_ms, Some(750));
    assert_eq!(policy.report.fallback, Some("position-unconfirmed"));
}

#[test]
fn cached_or_missing_layout_cannot_enable_the_fast_path() {
    let mut policy = Confirmation::new(600, false, Rc::new(Cell::new(true)));
    policy.begin(true);
    assert_eq!(policy.interval_ms(), 250);
    assert!(policy.complete());
    assert_eq!(policy.report.used_ms, Some(750));
    assert_eq!(policy.report.fallback, Some("ineligible"));
}

#[test]
fn a_transient_rebound_between_final_samples_is_not_forgotten() {
    let clock = Cell::new(0);
    let mut policy = Confirmation::new(600, true, Rc::new(Cell::new(true)));
    let changed = policy.change_signal();
    let result = super::adaptive::settle_strategy(
        1280,
        720,
        || Ok(sample(1280)),
        |_, _| panic!("尺寸已经正确，不应重发"),
        |ms, _| {
            if clock.get() < 300 && clock.get() + ms >= 300 {
                changed.set(true);
            }
            clock.set(clock.get() + ms);
        },
        || clock.get(),
        &mut policy,
    );
    assert!(result.is_ok());
    assert_eq!(clock.get(), 400 + 750);
    assert_eq!(policy.report.used_ms, Some(750));
    assert_eq!(policy.report.fallback, Some("size-changed"));
}
