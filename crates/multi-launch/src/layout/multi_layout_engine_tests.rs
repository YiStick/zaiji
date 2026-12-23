// 用测试拥有的原生窗口验证重复排列零位置处理、实测尺寸优先及最终一像素错误拒绝。
use super::*;
use crate::{multi_layout::DpiScope, multi_test_window::Fixture};

#[test]
fn repeated_layout_skips_unchanged_windows_and_preserves_actual_client_size() {
    let first = Fixture::new();
    let second = Fixture::new();
    let _dpi = DpiScope::new().unwrap();
    for hwnd in [first.hwnd, second.hwnd] {
        crate::multi_window_resize::exact(hwnd, 320, 200, false, Default::default()).unwrap();
    }
    let work = crate::multi_monitors::work_for_window(first.hwnd).unwrap();
    let monitor_id = crate::multi_monitors::id_for_window(first.hwnd).unwrap();
    let inputs: Vec<_> = ["first", "second"]
        .iter()
        .map(|id| WindowSize {
            id: (*id).into(),
            width: 640,
            height: 360,
            x: 0,
            y: 0,
        })
        .collect();
    let handles = [(0, first.hwnd), (1, second.hwnd)];
    let first_result = arrange(
        work,
        &mut inputs.clone(),
        &handles,
        "grid",
        2,
        0,
        0,
        &HashMap::new(),
        None,
        true,
        &monitor_id,
    )
    .unwrap();
    assert_eq!(first_result.timing.moved, 2);
    let repeated = arrange(
        work,
        &mut inputs.clone(),
        &handles,
        "grid",
        2,
        0,
        0,
        &HashMap::new(),
        None,
        true,
        &monitor_id,
    )
    .unwrap();
    assert_eq!(repeated.count, 2);
    assert_eq!(repeated.timing.moved, 0);
    assert_eq!(repeated.timing.unchanged, 2);
    let geometries = serde_json::to_value(&repeated.geometries).unwrap();
    for item in geometries.as_array().unwrap() {
        assert_eq!(item["client_width"], 320);
        assert_eq!(item["client_height"], 200);
    }
    let before = multi_window_bounds::bounds(first.hwnd).unwrap();
    assert!(
        arrange(
            work,
            &mut inputs.clone(),
            &handles,
            "grid",
            0,
            0,
            0,
            &HashMap::new(),
            None,
            true,
            &monitor_id,
        )
        .is_err()
    );
    let after = multi_window_bounds::bounds(first.hwnd).unwrap();
    assert_eq!(
        (before.visible.left, before.visible.top),
        (after.visible.left, after.visible.top)
    );
    // 首次无缓存且第一槽未启动：从当前同屏实际装饰补齐空槽，不能再次使用客户区作完整高度。
    let mut partial = vec![inputs[0].clone(), inputs[0].clone(), inputs[1].clone()];
    partial[0].id = "pending".into();
    let report = arrange(
        work,
        &mut partial,
        &[(1, first.hwnd), (2, second.hwnd)],
        "grid",
        3,
        0,
        0,
        &HashMap::new(),
        None,
        true,
        &monitor_id,
    )
    .unwrap();
    assert_eq!(report.count, 2);
    assert_eq!(partial[0].width, 640 + partial[1].width - 320);
    assert_eq!(partial[0].height, 360 + partial[1].height - 200);
}

#[test]
fn inactive_frame_fallback_does_not_borrow_a_different_monitor() {
    let window = Fixture::new();
    let _dpi = DpiScope::new().unwrap();
    let actual = multi_window_bounds::bounds(window.hwnd).unwrap();
    let windows: Vec<_> = ["pending", "active"]
        .iter()
        .map(|id| WindowSize {
            id: (*id).into(),
            width: 640,
            height: 360,
            x: 0,
            y: 0,
        })
        .collect();
    let cached = WindowFrameHint {
        extra_width: 8,
        extra_height: 60,
        border_left: 4,
        border_right: 4,
        border_top: 4,
        border_bottom: 4,
    };
    let frames = vec![FrameInsets::default(); 2];
    let hints = frames::fill_missing(
        "other-monitor",
        &windows,
        &[(1, window.hwnd)],
        &[actual],
        &frames,
        &HashMap::new(),
        Some(cached),
    )
    .unwrap();
    assert_eq!(hints["pending"].extra_height, 60);
    assert_eq!(hints["pending"].extra_width, 8);
}

#[test]
fn final_check_rejects_one_pixel_size_or_position_change() {
    let mut bounds = multi_window_bounds::WindowBounds {
        outer: RECT::default(),
        client: RECT {
            left: 0,
            top: 37,
            right: 332,
            bottom: 237,
        },
        visible: RECT {
            left: -2,
            top: 0,
            right: 334,
            bottom: 239,
        },
    };
    let size = WindowSize {
        id: "fixture".into(),
        width: 336,
        height: 239,
        x: 0,
        y: 0,
    };
    let client = bounds.client_size();
    assert!(kept_geometry(&bounds, (-2, 0), &size, client));
    bounds.client.right += 1;
    assert!(!kept_geometry(&bounds, (-2, 0), &size, client));
    bounds.client.right -= 1;
    bounds.visible.right += 1;
    assert!(!kept_geometry(&bounds, (-2, 0), &size, client));
    bounds.visible.right -= 1;
    bounds.visible.top += 1;
    assert!(!kept_geometry(&bounds, (-2, 0), &size, client));
}
