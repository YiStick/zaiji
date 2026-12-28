//! 验证最大化铺满工作区几何计算、缩放/最小化状态机与还原偏移判定的纯规则回归。

use super::*;
use windows_sys::Win32::{
    Foundation::RECT,
    UI::WindowsAndMessaging::{
        EVENT_OBJECT_LOCATIONCHANGE, EVENT_OBJECT_SHOW, EVENT_OBJECT_UNCLOAKED,
        EVENT_SYSTEM_MINIMIZEEND, EVENT_SYSTEM_MINIMIZESTART, EVENT_SYSTEM_MOVESIZEEND,
        EVENT_SYSTEM_MOVESIZESTART,
    },
};

/// 构造物理屏幕矩形。
fn rect(left: i32, top: i32, right: i32, bottom: i32) -> RECT {
    RECT {
        left,
        top,
        right,
        bottom,
    }
}

/// 将 RECT 转为可直接断言比较的四元组 [left, top, right, bottom]。
fn edges(r: RECT) -> [i32; 4] {
    [r.left, r.top, r.right, r.bottom]
}

/// 构造测试用窗口边界；outer/visible/client 均为物理屏幕像素矩形。
fn sample_bounds(outer: RECT, visible: RECT, client: RECT) -> WindowBounds {
    WindowBounds {
        outer,
        visible,
        client,
    }
}

/// 复现 3840×2088（150% 缩放）工作区最大化后右侧留 128px 缝隙，及已铺满与负坐标副屏。
#[test]
fn maximized_outer_rect_expands_right_gap_and_skips_aligned_windows() {
    let work = rect(0, 0, 3840, 2088);
    let clamped = sample_bounds(
        rect(-11, -11, 3723, 2099),
        rect(0, 0, 3712, 2088),
        rect(0, 44, 3712, 2088),
    );
    assert_eq!(
        maximized_outer_rect(&clamped, work).map(edges),
        Some([-11, -11, 3851, 2099])
    );

    // 已铺满工作区（含 2px 以内 DWM 舍入容差）时不应重复提交移动。
    let full = sample_bounds(
        rect(-11, -11, 3851, 2099),
        rect(0, 0, 3839, 2088),
        rect(0, 44, 3839, 2088),
    );
    assert!(maximized_outer_rect(&full, work).is_none());

    // 负坐标副屏且固定尺寸无厚框（边距 3px）右侧留缝时同样准确扩展到满工作区。
    let negative_work = rect(-2560, -1400, 0, 0);
    let negative_clamped = sample_bounds(
        rect(-2563, -1403, -97, 3),
        rect(-2560, -1400, -100, 0),
        rect(-2560, -1360, -100, 0),
    );
    assert_eq!(
        maximized_outer_rect(&negative_clamped, negative_work).map(edges),
        Some([-2563, -1403, 3, 3])
    );

    // 极端坐标（i32::MIN / i32::MAX）或倒置工作区不得发生 i32 减法溢出或 panic。
    let extreme_bounds = sample_bounds(
        rect(i32::MIN, i32::MIN, i32::MAX, i32::MAX),
        rect(i32::MIN + 1, i32::MIN + 1, i32::MAX - 1, i32::MAX - 1),
        rect(0, 0, 1280, 720),
    );
    assert_eq!(
        maximized_outer_rect(&extreme_bounds, work).map(edges),
        Some([-1, -1, 3841, 2089])
    );
    assert!(maximized_outer_rect(&clamped, rect(i32::MIN, 0, 100, 100)).is_none());
    assert!(maximized_outer_rect(&clamped, rect(100, 0, 50, 100)).is_none());
}

/// 验证状态机隔离最小化瞬态、区分还原按钮与鼠标拖下撕裂还原，以及正常拖动更新快照。
#[test]
fn zoom_tracker_distinguishes_maximize_restore_tear_off_and_minimize() {
    let mut tracker = ZoomTracker::new(false, false);

    // 常规态 -> 最大化 -> 点还原按钮。
    assert_eq!(
        tracker.step(EVENT_OBJECT_LOCATIONCHANGE, true, false, true),
        (true, Some(ZoomAction::Maximized))
    );
    assert_eq!(
        tracker.step(EVENT_OBJECT_LOCATIONCHANGE, true, false, false),
        (true, Some(ZoomAction::Restored(true)))
    );

    // 常规态 -> 最小化 -> 从任务栏还原，不应误触发最大化还原恢复。
    assert_eq!(
        tracker.step(EVENT_OBJECT_LOCATIONCHANGE, true, true, false),
        (false, None)
    );
    assert_eq!(
        tracker.step(EVENT_OBJECT_LOCATIONCHANGE, true, false, false),
        (false, None)
    );

    // 最大化 -> 最小化 -> 从任务栏恢复回最大化 -> 鼠标拖下标题栏撕裂还原。
    assert_eq!(
        tracker.step(EVENT_OBJECT_LOCATIONCHANGE, true, false, true),
        (true, Some(ZoomAction::Maximized))
    );
    assert_eq!(
        tracker.step(EVENT_OBJECT_LOCATIONCHANGE, true, true, false),
        (false, None)
    );
    assert_eq!(
        tracker.step(EVENT_OBJECT_LOCATIONCHANGE, true, false, true),
        (true, Some(ZoomAction::Maximized))
    );
    assert_eq!(
        tracker.step(EVENT_SYSTEM_MOVESIZESTART, true, false, true),
        (false, None)
    );
    assert_eq!(
        tracker.step(EVENT_OBJECT_LOCATIONCHANGE, true, false, false),
        (true, None)
    );
    assert_eq!(
        tracker.step(EVENT_SYSTEM_MOVESIZEEND, true, false, false),
        (false, Some(ZoomAction::Restored(false)))
    );

    // 常规态拖动结束后刷新快照。
    assert_eq!(
        tracker.step(EVENT_SYSTEM_MOVESIZESTART, true, false, false),
        (false, None)
    );
    assert_eq!(
        tracker.step(EVENT_SYSTEM_MOVESIZEEND, true, false, false),
        (false, Some(ZoomAction::RecordNormal))
    );
}

/// 验证客户区与可见位置偏差判定在保留位置与撕裂还原两种模式下的行为。
#[test]
fn needs_restore_checks_client_size_and_position_according_to_mode() {
    let target = NormalSnapshot {
        client_width: 1280,
        client_height: 720,
        visible_left: -2,
        visible_top: 0,
    };
    let exact = sample_bounds(
        RECT::default(),
        rect(-2, 0, 1282, 767),
        rect(0, 45, 1280, 765),
    );
    assert!(!needs_restore(&exact, &target, true));
    let shifted = sample_bounds(
        RECT::default(),
        rect(60, 40, 1344, 807),
        rect(62, 85, 1342, 805),
    );
    assert!(needs_restore(&shifted, &target, true));
    assert!(!needs_restore(&shifted, &target, false));
}

/// 验证 MINIMIZESTART 提前置位、MINIMIZEEND/MOVESIZEEND 最大化落位及已最大化自愈事件。
#[test]
fn zoom_tracker_handles_minimize_race_movesize_maximize_and_self_heal_checks() {
    let mut tracker = ZoomTracker::new(false, true);

    // MINIMIZESTART 时即使 IsIconic 尚未翻转也强制记为最小化，后续恢复必触发 Maximized。
    assert_eq!(
        tracker.step(EVENT_SYSTEM_MINIMIZESTART, true, false, true),
        (false, None)
    );
    assert_eq!(
        tracker.step(EVENT_OBJECT_LOCATIONCHANGE, true, false, true),
        (true, Some(ZoomAction::Maximized))
    );

    // 即使未观测到最小化瞬态，主窗 MINIMIZEEND 与 MOVESIZEEND 落位最大化态仍发 Maximized。
    assert_eq!(
        tracker.step(EVENT_SYSTEM_MINIMIZEEND, true, false, true),
        (true, Some(ZoomAction::Maximized))
    );
    assert_eq!(
        tracker.step(EVENT_SYSTEM_MOVESIZEEND, true, false, true),
        (true, Some(ZoomAction::Maximized))
    );

    // 已最大化主窗收到位置/显示/取消遮蔽事件发出轻量自愈核验，附属子窗不触发。
    for event in [
        EVENT_OBJECT_LOCATIONCHANGE,
        EVENT_OBJECT_SHOW,
        EVENT_OBJECT_UNCLOAKED,
    ] {
        assert_eq!(
            tracker.step(event, true, false, true),
            (false, Some(ZoomAction::CheckMaximized))
        );
        assert_eq!(tracker.step(event, false, false, true), (false, None));
    }
}
