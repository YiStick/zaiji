// 在离屏测试窗口复现满宽同排布局的客户区单像素偏差。
use super::*;
use crate::{multi_layout::DpiScope, multi_test_window::Fixture};

#[test]
fn three_column_layout_repairs_one_pixel_client_drift_before_fitting() {
    // fixtures 复现三窗各配 1280×720，中间窗口实测宽度多 1 像素的情况。
    let fixtures = [Fixture::new(), Fixture::new(), Fixture::new()];
    let _dpi = DpiScope::new().unwrap();
    let mut windows = Vec::new();
    let mut handles = Vec::new();
    for (index, fixture) in fixtures.iter().enumerate() {
        let width = if index == 1 { 1281 } else { 1280 };
        crate::multi_window_resize::exact(fixture.hwnd, width, 720, false, Default::default())
            .unwrap();
        windows.push(WindowSize {
            id: index.to_string(),
            width: 1280,
            height: 720,
            x: 0,
            y: 0,
        });
        handles.push((index, fixture.hwnd));
    }
    // work 使用离屏虚拟区域，宽度与三组设定的客户区之和完全相等。
    let work = RECT {
        left: -18000,
        top: -18000,
        right: -14160,
        bottom: -16800,
    };
    let monitor = crate::multi_monitors::id_for_window(fixtures[0].hwnd).unwrap();
    let result = arrange(
        work,
        &mut windows,
        &handles,
        "grid",
        3,
        0,
        0,
        &HashMap::new(),
        None,
        true,
        &monitor,
    )
    .unwrap();
    assert_eq!(result.count, 3);
    for (index, window) in fixtures.iter().enumerate() {
        let client = multi_window_bounds::bounds(window.hwnd).unwrap().client;
        assert_eq!(client.left, work.left + 1280 * index as i32);
        assert_eq!(client.right - client.left, 1280);
        assert_eq!(client.bottom - client.top, 720);
    }
}
