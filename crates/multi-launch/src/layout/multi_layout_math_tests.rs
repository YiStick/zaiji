// 验证物理边框、工作区边缘及不同排列方式的坐标规则。
use super::*;
// 不同尺寸不重叠，超出工作区时拒绝操作。
#[test]
fn grid_stays_in_work_area() {
    let work = RECT {
        left: 10,
        top: 20,
        right: 1290,
        bottom: 740,
    };
    let window = |width, height, x, y| WindowSize {
        id: String::new(),
        width,
        height,
        x,
        y,
    };
    let windows = [
        window(640, 360, 0, 0),
        window(320, 200, 700, 0),
        window(320, 200, 400, 300),
    ];
    assert_eq!(
        positions(work, &windows, "grid", 2, 0, 0).unwrap(),
        vec![(10, 20), (650, 20), (10, 380)]
    );
    assert_eq!(
        positions(work, &windows[..2], "custom", 2, 0, 0).unwrap(),
        vec![(10, 20), (710, 20)]
    );
    assert_eq!(
        positions(work, &windows[..2], "cascade", 2, 0, 0).unwrap(),
        vec![(10, 20), (42, 52)]
    );
    assert!(
        positions(
            work,
            &[window(640, 360, 0, 0), window(640, 360, 0, 0)],
            "grid",
            2,
            1,
            0
        )
        .is_err()
    );
    assert!(positions(work, &[window(320, 200, -1, 0)], "custom", 1, 0, 0).is_err());
    assert!(
        positions(
            work,
            &[window(640, 360, 0, 0), window(640, 360, 0, 0)],
            "grid",
            2,
            0,
            1
        )
        .is_err()
    );
}

// 左侧副屏的负坐标仍应相对于所选工作区计算。
#[test]
fn lays_out_on_monitor_with_negative_origin() {
    let work = RECT {
        left: -1920,
        top: -120,
        right: 0,
        bottom: 960,
    };
    let window = |x, y| WindowSize {
        id: String::new(),
        width: 640,
        height: 360,
        x,
        y,
    };
    assert_eq!(
        positions(work, &[window(0, 0), window(700, 20)], "custom", 2, 0, 0).unwrap(),
        vec![(-1920, -120), (-1220, -100)]
    );
    assert_eq!(
        positions(work, &[window(0, 0), window(0, 0)], "grid", 2, 20, 10).unwrap(),
        vec![(-1910, -110), (-1250, -110)]
    );
}

// 工作区不包含任务栏，超出底部的坐标自动贴靠任务栏上方。
#[test]
fn custom_position_cannot_cover_taskbar() {
    let work = RECT {
        left: 0,
        top: 0,
        right: 3840,
        bottom: 2088,
    };
    let window = |y| WindowSize {
        id: String::new(),
        width: 1183,
        height: 711,
        x: 0,
        y,
    };
    assert!(positions(work, &[window(1377)], "custom", 1, 0, 0).is_ok());
    assert_eq!(
        positions(work, &[window(1378)], "custom", 1, 0, 0).unwrap(),
        vec![(0, 1377)]
    );
}

// 未启动窗口越界不能阻止已启动窗口按方案定位。
#[test]
fn inactive_window_does_not_block_running_window() {
    let work = RECT {
        left: 0,
        top: 0,
        right: 3840,
        bottom: 2088,
    };
    let windows = [
        WindowSize {
            id: "running".into(),
            width: 1183,
            height: 711,
            x: 0,
            y: 1377,
        },
        WindowSize {
            id: "pending".into(),
            width: 1280,
            height: 720,
            x: 1183,
            y: 1377,
        },
    ];
    let active = HashSet::from(["running".to_string()]);
    assert_eq!(
        positions_for_active(work, &windows, "custom", 2, 0, 0, &active, &[]).unwrap()[0],
        (0, 1377)
    );
}

// 左右只共用一层细边框，末端只允许非内容边框超出工作区。
#[test]
fn three_windows_fit_with_border_compensation() {
    let work = RECT {
        left: 0,
        top: 0,
        right: 3840,
        bottom: 2088,
    };
    let windows: Vec<_> = (0..3)
        .map(|id| WindowSize {
            id: id.to_string(),
            width: 1284,
            height: 767,
            x: 0,
            y: 0,
        })
        .collect();
    let active = HashSet::from(["0".into(), "1".into(), "2".into()]);
    let borders = vec![
        FrameInsets {
            left: 2,
            top: 2,
            right: 2,
            bottom: 2
        };
        3
    ];
    assert_eq!(
        positions_for_active(work, &windows, "grid", 3, 0, 0, &active, &borders).unwrap(),
        vec![(-2, 0), (1278, 0), (2558, 0)]
    );
}

// 只允许细边框位于屏幕外，不允许游戏内容或标题栏越过边界。
#[test]
fn screen_edges_only_clip_non_content_frames() {
    let work = RECT {
        left: 0,
        top: 0,
        right: 3840,
        bottom: 2088,
    };
    let window = WindowSize {
        id: "edge".into(),
        width: 1282,
        height: 767,
        x: 0,
        y: 0,
    };
    let frame = FrameInsets {
        left: 2,
        top: 2,
        right: 2,
        bottom: 2,
    };
    assert!(inside(work, &window, frame, (-2, 0), 0));
    assert!(!inside(work, &window, frame, (-3, 0), 0));
    assert!(!inside(work, &window, frame, (-2, -1), 0));
    assert!(inside(work, &window, frame, (2560, 0), 0));
    assert!(!inside(work, &window, frame, (2561, 0), 0));
}
