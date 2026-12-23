// 验证逐窗加入同一排的全部顺序，以及最终校正范围只包含真实同排邻窗。
use super::*;

#[test]
fn all_drop_orders_finish_with_equal_seams_and_preserve_other_rows() {
    let orders = [
        [0, 1, 2],
        [0, 2, 1],
        [1, 0, 2],
        [1, 2, 0],
        [2, 0, 1],
        [2, 1, 0],
    ];
    for (pass, order) in orders.iter().enumerate() {
        let work = RECT {
            left: 0,
            top: 0,
            right: 3840,
            bottom: 2088,
        };
        let windows: Vec<_> = (0..4)
            .map(|index| WindowSize {
                id: index.to_string(),
                width: 1284,
                height: 767,
                x: 0,
                y: 0,
            })
            .collect();
        let frames = vec![
            FrameInsets {
                left: 2,
                top: 2,
                right: 2,
                bottom: 2
            };
            4
        ];
        let mut points = vec![(-2, 0), (1278, 0), (2558, 0), (-2, 763)];
        for &target in order {
            let before = points.clone();
            // 故意使用左右单侧吸附候选，不能依赖前端已经给出完美中点。
            points[target] = (
                [-2, if pass % 2 == 0 { 1278 } else { 1280 }, 2558][target],
                1323,
            );
            let row = plan(work, &windows, &frames, &mut points, target).unwrap();
            for index in 0..4 {
                if !row.contains(&index) {
                    assert_eq!(points[index], before[index]);
                }
            }
            assert_eq!(points[3], (-2, 763));
        }
        assert_eq!(
            &points[..3],
            &[(-2, 1323), (1278, 1323), (2558, 1323)],
            "顺序 {order:?}"
        );
        for candidate in [1278, 1280, 1278, 1280] {
            points[1].0 = candidate;
            plan(work, &windows, &frames, &mut points, 1).unwrap();
            assert_eq!(&points[..3], &[(-2, 1323), (1278, 1323), (2558, 1323)]);
        }
        // 最后移动第四窗到上方，只能影响它自身，不能把上下两排串联。
        points[3] = (2558, 560);
        let row = plan(work, &windows, &frames, &mut points, 3).unwrap();
        assert_eq!(row, vec![3]);
        assert_eq!(&points[..3], &[(-2, 1323), (1278, 1323), (2558, 1323)]);
    }
}

/// 验证拖动邻窗筛选仅接受常规窗口态，跳过最小化与最大化邻窗。
#[cfg(feature = "win32-desktop-tests")]
#[test]
fn snap_neighbor_filter_excludes_minimized_and_maximized_windows() {
    use crate::{multi_layout::is_normal_snap_neighbor, multi_test_window::Fixture};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        SW_MAXIMIZE, SW_MINIMIZE, SW_RESTORE, ShowWindow,
    };

    let fixture = Fixture::new();
    assert!(is_normal_snap_neighbor(fixture.hwnd));
    for command in [SW_MAXIMIZE, SW_MINIMIZE] {
        // SAFETY: fixture.hwnd 由本测试独占拥有。
        unsafe { ShowWindow(fixture.hwnd, command) };
        std::thread::sleep(std::time::Duration::from_millis(40));
        assert!(!is_normal_snap_neighbor(fixture.hwnd));
        unsafe { ShowWindow(fixture.hwnd, SW_RESTORE) };
        std::thread::sleep(std::time::Duration::from_millis(40));
        assert!(is_normal_snap_neighbor(fixture.hwnd));
    }
}
