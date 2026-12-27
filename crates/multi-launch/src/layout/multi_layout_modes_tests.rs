// 验证按模式校验、网格等高底边取最小值、错落折列贴边、自定义轻微重叠与小屏钳制。
use super::super::*;

// 构造测试用窗口矩形，仅保留坐标与外框宽高。
fn make_window(id: &str, width: i32, height: i32, x: i32, y: i32) -> WindowSize {
    WindowSize {
        id: id.into(),
        width,
        height,
        x,
        y,
    }
}

#[test]
fn validate_layout_only_checks_mode_effective_parameters() {
    assert!(validate_layout(2, "grid", 0, 0, 0).is_err());
    assert!(validate_layout(2, "cascade", 0, 10, 20).is_ok());
    assert!(validate_layout(2, "cascade", 0, 201, 0).is_err());
    assert!(validate_layout(2, "custom", 0, -5, 999).is_ok());
    assert!(validate_layout(2, "unknown", 2, 0, 0).is_err());
}

#[test]
fn grid_equal_height_row_uses_minimum_bottom_border() {
    let work = RECT {
        left: 0,
        top: 0,
        right: 1920,
        bottom: 1080,
    };
    let windows = [
        make_window("a", 640, 400, 0, 0),
        make_window("b", 640, 400, 0, 0),
        make_window("c", 640, 400, 0, 0),
    ];
    let frames = [
        FrameInsets {
            left: 0,
            top: 0,
            right: 0,
            bottom: 0,
        },
        FrameInsets {
            left: 0,
            top: 0,
            right: 0,
            bottom: 4,
        },
        FrameInsets {
            left: 0,
            top: 2,
            right: 0,
            bottom: 2,
        },
    ];
    let active: HashSet<String> = windows.iter().map(|w| w.id.clone()).collect();
    let points = positions_for_active(work, &windows, "grid", 2, 0, 0, &active, &frames).unwrap();
    // 首行等高窗口底边分别为 0 与 4，取 min = 0，与第二行顶边 2 共享 min(0, 2) = 0，避免侵入第一窗客户区。
    assert_eq!(points[2].1, 400);
    assert_eq!(shared_border(2, 2, 0), 4);
    assert_eq!(shared_vertical_border(2, 2, 0), 2);
    assert_eq!(shared_vertical_border(1, 2, 0), 1);
    assert_eq!(shared_vertical_border(0, 2, 0), 0);
    assert_eq!(shared_vertical_border(2, 2, 4), 0);
}

#[test]
fn cascade_wraps_columns_and_aligns_first_window_left_border() {
    let work = RECT {
        left: 0,
        top: 0,
        right: 1920,
        bottom: 1040,
    };
    let windows: Vec<_> = (0..11)
        .map(|i| make_window(&format!("w{i}"), 1284, 759, 0, 0))
        .collect();
    let frames = vec![
        FrameInsets {
            left: 2,
            top: 2,
            right: 2,
            bottom: 2,
        };
        windows.len()
    ];
    let active: HashSet<String> = windows.iter().map(|w| w.id.clone()).collect();
    let points =
        positions_for_active(work, &windows, "cascade", 0, 0, 0, &active, &frames).unwrap();
    // 零留白首窗左细边框贴边，第 10 窗（下标 9）触底后自动折到第二错落列。
    assert_eq!(points[0], (-2, 0));
    assert_eq!(points[8], (254, 256));
    assert_eq!(points[9], (286, 0));
    assert_eq!(points[10], (318, 32));
}

#[test]
fn custom_preserves_slight_overlap_and_staggers_clamped_windows_on_smaller_screen() {
    let work = RECT {
        left: 0,
        top: 0,
        right: 1920,
        bottom: 1040,
    };
    let frame = FrameInsets {
        left: 2,
        top: 2,
        right: 2,
        bottom: 2,
    };
    // 左右贴边两窗人为重叠 2px 客户区（总交叠 6px > 双边细边框 4px），不得误报超宽。
    let overlap_windows = [
        make_window("left", 965, 540, -2, 0),
        make_window("right", 965, 540, 957, 0),
    ];
    let active: HashSet<String> = overlap_windows.iter().map(|w| w.id.clone()).collect();
    let points = positions_for_active(
        work,
        &overlap_windows,
        "custom",
        0,
        0,
        0,
        &active,
        &[frame, frame],
    )
    .unwrap();
    assert_eq!(points, vec![(-2, 0), (957, 0)]);

    // 从 4K 切到 1080p 时，多个超右界窗口不再完全叠在同一个右下角，也不被推为非法负坐标。
    let clamped_windows = [
        make_window("a", 1284, 759, 0, 0),
        make_window("b", 1284, 759, 1280, 0),
        make_window("c", 1284, 759, 2560, 0),
    ];
    let active: HashSet<String> = clamped_windows.iter().map(|w| w.id.clone()).collect();
    let clamped = positions_for_active(
        work,
        &clamped_windows,
        "custom",
        0,
        0,
        0,
        &active,
        &[frame, frame, frame],
    )
    .unwrap();
    // 首窗左边框贴工作区左沿（-2），其余两窗钳制后自动错开 32px 不堆叠。
    assert_eq!(clamped[0], (-2, 0));
    assert_eq!(clamped[1], (638, 0));
    assert_eq!(clamped[2], (606, 0));
    // 单窗宽于工作区时不会因小屏钳制算出深负横坐标，并由边界校验拒绝。
    let oversized = make_window("wide", 2200, 759, 0, 0);
    assert_eq!(super::custom_point(work, &oversized, frame, &[]), (-2, 0));
    assert!(
        positions_for_active(
            work,
            &[oversized],
            "custom",
            0,
            0,
            0,
            &HashSet::from(["wide".to_string()]),
            &[frame],
        )
        .is_err()
    );
}

#[test]
#[rustfmt::skip]
fn custom_partial_active_aligns_seams_using_inactive_planned_anchor() {
    let work = RECT { left: 0, top: 0, right: 1920, bottom: 1080 };
    let frame = FrameInsets { left: 2, top: 2, right: 2, bottom: 2 };
    // 第一窗未运行占位在最左，第二窗在 2px 缝隙内，局部启动仍与完整预览对齐到 638。
    let windows = [make_window("stopped", 644, 400, -2, 0), make_window("running", 644, 400, 640, 0)];
    let active = HashSet::from(["running".to_string()]);
    let points = positions_for_active(work, &windows, "custom", 0, 0, 0, &active, &[frame, frame]).unwrap();
    assert_eq!(points[1], (638, 0));

    let extreme = RECT { left: i32::MIN, top: i32::MIN, right: i32::MAX, bottom: i32::MAX };
    assert!(positions_for_active(extreme, &windows, "cascade", 0, 0, 0, &active, &[frame, frame]).is_err());
    let mut grid_cur = super::GridCursor::new(extreme, i32::MAX);
    let _ = grid_cur.next(0, extreme, &windows[0], frame, &[frame], 1, i32::MAX, i32::MAX);
    let mut casc_cur = super::CascadeCursor::new();
    let _ = casc_cur.next(0, extreme, &windows[0], frame, i32::MAX, i32::MAX);
}
