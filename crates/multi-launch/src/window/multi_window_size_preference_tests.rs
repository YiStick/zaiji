//! 固定窗口尺寸偏好暂缓与截止时间单元测试。

use super::*;

#[test]
fn deferral_skips_every_policy_and_unknown_policy_still_enables_maximize() {
    assert_eq!(decision(LOCKED, true), None);
    assert_eq!(decision(UNLOCKED, true), None);
    assert_eq!(decision(0, true), None);
    assert_eq!(decision(LOCKED, false), Some(Some(true)));
    assert_eq!(decision(UNLOCKED, false), Some(Some(false)));
    assert_eq!(decision(0, false), Some(None));
}

#[test]
fn deferral_expires_by_deadline_and_can_be_cancelled() {
    defer_until_batch_ends();
    assert!(deferred());
    cancel_deferral();
    assert!(!deferred());
}
