// 仅用测试拥有的七个原生窗口验证重叠排列、重复收尾和只排列勾选项，不接触游戏。
use super::*;
use crate::{multi_layout::DpiScope, multi_test_window::Fixture};

#[test]
fn seven_overlapping_windows_keep_saved_positions_and_actual_sizes() {
    // fixtures 独占各自的窗口和消息线程；work、monitor_id 来自测试窗口所在显示器。
    let fixtures: Vec<_> = (0..7).map(|_| Fixture::new()).collect();
    let _dpi = DpiScope::new().unwrap();
    for window in &fixtures {
        crate::multi_window_resize::exact(window.hwnd, 320, 200, false, Default::default())
            .unwrap();
    }
    let work = crate::multi_monitors::work_for_window(fixtures[0].hwnd).unwrap();
    let monitor_id = crate::multi_monitors::id_for_window(fixtures[0].hwnd).unwrap();
    // inputs 是互相重叠的保存位置，handles 只包含测试拥有的句柄。
    let inputs: Vec<_> = (0..7)
        .map(|index| WindowSize {
            id: index.to_string(),
            width: 320,
            height: 200,
            x: 100 + index * 24,
            y: 100 + index * 16,
        })
        .collect();
    let handles: Vec<_> = fixtures
        .iter()
        .enumerate()
        .map(|(index, window)| (index, window.hwnd))
        .collect();
    // repeat 区分首次与重复收尾；report 为同一排列引擎的最终真实结果。
    for repeat in [false, true] {
        let report = arrange(
            work,
            &mut inputs.clone(),
            &handles,
            "custom",
            2,
            0,
            0,
            &HashMap::new(),
            None,
            true,
            &monitor_id,
        )
        .unwrap();
        assert_eq!(report.count, 7);
        if repeat {
            assert_eq!(report.timing.moved, 0);
            assert_eq!(report.timing.unchanged, 7);
        }
        // input/window 为保存位置与本测试对应窗口，actual 为操作后的物理边界。
        for (input, window) in inputs.iter().zip(&fixtures) {
            let actual = multi_window_bounds::bounds(window.hwnd).unwrap();
            assert_eq!(actual.visible.left, work.left + input.x);
            assert_eq!(actual.visible.top, work.top + input.y);
            assert_eq!(actual.client.right - actual.client.left, 320);
            assert_eq!(actual.client.bottom - actual.client.top, 200);
        }
    }
    // subset 模拟只排列偶数下标窗口；changed 仅修改其目标位置，report 保存实际结果。
    let subset: Vec<_> = handles.iter().copied().step_by(2).collect();
    let mut changed = inputs.clone();
    for (index, _) in &subset {
        changed[*index].y += 80;
    }
    let report = arrange(
        work,
        &mut changed,
        &subset,
        "custom",
        2,
        0,
        0,
        &HashMap::new(),
        None,
        true,
        &monitor_id,
    )
    .unwrap();
    assert_eq!(report.count, 4);
    // index/window 对应全部测试窗口，未勾选项的 actual 必须仍是原坐标。
    for (index, window) in fixtures.iter().enumerate() {
        let actual = multi_window_bounds::bounds(window.hwnd).unwrap();
        assert_eq!(actual.visible.left, work.left + changed[index].x);
        assert_eq!(actual.visible.top, work.top + changed[index].y);
    }
}
