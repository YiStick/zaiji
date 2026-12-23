// 补充验证逢魔浮窗极窄工作区、超大浮窗尺寸、无桌崽偏移回退与回声清除等纯算法边界。
use super::{
    AreaRect, DOCK_GAP, FengmoFollowState, POPUP_HEIGHT_COLLAPSED, POPUP_HEIGHT_EXPANDED,
    POPUP_WIDTH, clamp_popup_height, dock_position, follow_position, popup_physical_size,
    resize_anchored_position,
};

/// 构造测试用物理工作区或窗口矩形。
fn area(left: i32, top: i32, width: i32, height: i32) -> AreaRect {
    AreaRect {
        left,
        top,
        width,
        height,
    }
}

#[test]
fn geometry_constants_match_bubble_layout_contract() {
    assert_eq!(POPUP_WIDTH, 300.0);
    assert_eq!(POPUP_HEIGHT_COLLAPSED, 86.0);
    assert_eq!(POPUP_HEIGHT_EXPANDED, 324.0);
    assert_eq!(DOCK_GAP, -72.0);
}

#[test]
fn dock_and_follow_handle_popup_larger_than_work_area_without_panic() {
    // 当显示器工作区窄于或矮于浮窗自身尺寸时，安全钳制到工作区左上角，不触发 clamp panic。
    let tiny_work = area(100, 50, 200, 60);
    assert_eq!(dock_position(tiny_work, None, (300, 324), 10), (100, 50));
    assert_eq!(
        dock_position(tiny_work, Some(area(120, 60, 100, 40)), (300, 324), -72),
        (100, 50)
    );
    assert_eq!(
        follow_position(
            tiny_work,
            Some(area(120, 60, 100, 40)),
            (300, 324),
            10,
            Some((500, 500)),
        ),
        (100, 50)
    );
}

#[test]
fn follow_position_clamps_extreme_offsets_on_negative_secondary_monitor_and_none_pet() {
    let secondary = area(-1920, -1080, 1920, 1040);
    let pet = area(-1000, -500, 544, 340);

    // 极大负偏移钳制到副屏左上角；极大正偏移钳制到副屏右下合法边界。
    assert_eq!(
        follow_position(secondary, Some(pet), (300, 86), 10, Some((-5000, -5000))),
        (-1920, -1080)
    );
    assert_eq!(
        follow_position(secondary, Some(pet), (300, 86), 10, Some((5000, 5000))),
        (-300, -126)
    );

    // 即使携带 custom_offset，在桌崽不可用（pet = None）时仍应回退到工作区居中停靠。
    assert_eq!(
        follow_position(secondary, None, (300, 86), 10, Some((100, 100))),
        (-1110, -603)
    );
}

#[test]
fn record_user_move_clears_mismatched_programmatic_pos_and_handles_missing_pet() {
    let mut state = FengmoFollowState {
        follow_pet: true,
        expanded: false,
        popup_height: POPUP_HEIGHT_COLLAPSED,
        custom_offset: Some((10, 20)),
        last_programmatic_pos: Some((400, 300)),
    };

    // 非程序回声且未提供 pet_pos 时，只清除回声标记，保留原手调偏移。
    state.record_user_move((410, 305), None);
    assert_eq!(state.last_programmatic_pos, None);
    assert_eq!(state.custom_offset, Some((10, 20)));

    // 非程序回声且有 pet_pos 时，清除回声标记并刷新相对偏移。
    state.last_programmatic_pos = Some((400, 300));
    state.record_user_move((450, 340), Some((800, 300)));
    assert_eq!(state.last_programmatic_pos, None);
    assert_eq!(state.custom_offset, Some((-350, 40)));
}

#[test]
fn resize_anchored_position_handles_negative_work_area_and_oversized_height() {
    let secondary = area(-1920, -1080, 1920, 1040);
    // 副屏 work_bottom = -40；当前 y = -150 展开 324 后底边 174 > -40，向上钳制到 -364。
    assert_eq!(
        resize_anchored_position(secondary, (-900, -150), (300, 324)),
        (-900, -364)
    );
    // 工作区高度小于展开高度时钳制到 work.top，且横坐标保持不动。
    let short_work = area(0, 120, 1920, 200);
    assert_eq!(
        resize_anchored_position(short_work, (640, 150), (300, 324)),
        (640, 120)
    );
}

#[test]
fn clamp_popup_height_clamps_bounds_and_handles_non_finite_and_none() {
    // 缺省高度与非有限浮点均回退到展开/收起默认高度；有效数值钳制在 [86.0, 324.0]。
    assert_eq!(clamp_popup_height(false, None), POPUP_HEIGHT_COLLAPSED);
    assert_eq!(clamp_popup_height(true, None), POPUP_HEIGHT_EXPANDED);
    assert_eq!(clamp_popup_height(true, Some(185.0)), 185.0);
    assert_eq!(clamp_popup_height(true, Some(20.0)), POPUP_HEIGHT_COLLAPSED);
    assert_eq!(
        clamp_popup_height(true, Some(-10.0)),
        POPUP_HEIGHT_COLLAPSED
    );
    assert_eq!(clamp_popup_height(true, Some(520.0)), POPUP_HEIGHT_EXPANDED);
    assert_eq!(
        clamp_popup_height(true, Some(f64::NAN)),
        POPUP_HEIGHT_EXPANDED
    );
    assert_eq!(
        clamp_popup_height(false, Some(f64::NAN)),
        POPUP_HEIGHT_COLLAPSED
    );
    assert_eq!(
        clamp_popup_height(true, Some(f64::INFINITY)),
        POPUP_HEIGHT_EXPANDED
    );
    assert_eq!(
        clamp_popup_height(false, Some(f64::NEG_INFINITY)),
        POPUP_HEIGHT_COLLAPSED
    );
}

#[test]
fn follow_state_update_layout_tracks_dynamic_height_and_skips_noops() {
    let mut state = FengmoFollowState::default();
    assert_eq!(state.popup_height(), POPUP_HEIGHT_COLLAPSED);
    assert_eq!(state.update_layout(false, Some(86.2)), None);

    assert_eq!(state.update_layout(true, Some(185.0)), Some(185.0));
    assert!(state.expanded);
    assert_eq!(state.popup_height(), 185.0);
    assert_eq!(state.update_layout(true, Some(185.4)), None);

    assert_eq!(
        state.update_layout(true, Some(520.0)),
        Some(POPUP_HEIGHT_EXPANDED)
    );
    assert_eq!(state.popup_height(), POPUP_HEIGHT_EXPANDED);

    assert_eq!(
        state.update_layout(false, None),
        Some(POPUP_HEIGHT_COLLAPSED)
    );
    assert!(!state.expanded);
    assert_eq!(state.popup_height(), POPUP_HEIGHT_COLLAPSED);
}

#[test]
fn popup_physical_size_ceils_height_on_fractional_dpi() {
    // 125% / 175% DPI 下物理高度向上取整，防止被截短 1px 引发虚滚动条。
    assert_eq!(popup_physical_size(149.0, 1.25), (375, 187));
    assert_eq!(popup_physical_size(183.0, 1.75), (525, 321));
    assert_eq!(popup_physical_size(86.0, 1.0), (300, 86));
    assert_eq!(popup_physical_size(324.0, 1.5), (450, 486));
}
