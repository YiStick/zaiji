// 验证桌崽逢魔查题浮窗停靠算法、负间距贴合、手调偏移跟随、展开防越界与跟随开关状态流转。
use crate::pet_fengmo_follow::{
    AreaRect, FengmoFollowState, POPUP_HEIGHT_COLLAPSED, POPUP_HEIGHT_EXPANDED, dock_position,
    follow_position, resize_anchored_position,
};

// 构造测试用物理矩形，保持各场景坐标清晰紧凑。
fn rect(left: i32, top: i32, width: i32, height: i32) -> AreaRect {
    AreaRect {
        left,
        top,
        width,
        height,
    }
}

#[test]
fn docks_to_left_of_pet_and_flips_right_when_overflowing() {
    let work = rect(0, 0, 1920, 1040);
    // 桌崽在主屏右下角时停靠左侧，展开态底边钳制在工作区内。
    let right_pet = rect(1360, 692, 544, 340);
    assert_eq!(
        dock_position(work, Some(right_pet), (300, 324), 10),
        (1050, 700)
    );
    assert_eq!(
        dock_position(work, Some(right_pet), (300, 86), 10),
        (1050, 819)
    );

    // 桌崽靠左沿时左侧放不下，自动翻到桌崽右侧。
    let left_pet = rect(16, 300, 544, 340);
    assert_eq!(
        dock_position(work, Some(left_pet), (300, 324), 10),
        (570, 308)
    );
}

#[test]
fn docks_tightly_inside_transparent_pet_margin_with_negative_gap() {
    let work = rect(0, 0, 1920, 1040);
    // 负间距 -72 使浮窗温和探入桌崽 544px 透明展扇留白内侧，呈现自然气泡间距。
    let right_pet = rect(1360, 692, 544, 340);
    assert_eq!(
        dock_position(work, Some(right_pet), (300, 86), -72),
        (1132, 819)
    );

    // 桌崽靠左沿时左侧仍会越界，自动翻到右侧并探入右侧透明留白。
    let left_pet = rect(16, 300, 544, 340);
    assert_eq!(
        dock_position(work, Some(left_pet), (300, 86), -72),
        (488, 427)
    );

    // 负坐标副屏下负间距左翻右同样精确且保持在工作区内。
    let secondary = rect(-1920, 0, 1920, 1040);
    let sec_left_pet = rect(-1900, 200, 544, 340);
    assert_eq!(
        dock_position(secondary, Some(sec_left_pet), (300, 86), -72),
        (-1428, 327)
    );
}

#[test]
fn supports_negative_origin_secondary_monitor_and_tiny_screens() {
    let secondary = rect(-1920, -120, 1920, 1040);
    assert_eq!(
        dock_position(secondary, Some(rect(-600, 200, 544, 340)), (300, 324), 10),
        (-910, 208)
    );
    assert_eq!(
        dock_position(secondary, Some(rect(-1900, 200, 544, 340)), (300, 324), 10),
        (-1346, 208)
    );

    // 窄屏与无桌崽场景均保持在工作区内合法居中。
    let narrow = rect(0, 0, 600, 500);
    assert_eq!(
        dock_position(narrow, Some(rect(40, 80, 544, 340)), (300, 324), 10),
        (150, 88)
    );
    assert_eq!(dock_position(narrow, None, (300, 86), 10), (150, 207));
}

#[test]
fn follows_pet_with_custom_offset_and_clamps_to_work_area() {
    let work = rect(0, 0, 1920, 1040);
    // 存在手调偏移 (-320, 40) 时，随桌崽精确保持相对位置。
    assert_eq!(
        follow_position(
            work,
            Some(rect(1000, 400, 544, 340)),
            (300, 86),
            10,
            Some((-320, 40))
        ),
        (680, 440)
    );
    // 桌崽拖到屏幕边缘导致手调偏移越界时，安全钳制在工作区内。
    let edge_pet = rect(50, 980, 544, 340);
    assert_eq!(
        follow_position(work, Some(edge_pet), (300, 324), 10, Some((-320, 40))),
        (0, 716)
    );
    // 无手调偏移时回退智能左右停靠。
    assert_eq!(
        follow_position(work, Some(edge_pet), (300, 86), 10, None),
        (604, 954)
    );
}

#[test]
fn resize_anchors_top_left_and_clamps_only_when_bottom_overflows() {
    let work = rect(0, 0, 1920, 1040);
    // 中部展开时保持横坐标与顶部完全不动，避免输入时窗口跳动。
    assert_eq!(
        resize_anchored_position(work, (800, 260), (300, 324)),
        (800, 260)
    );
    // 靠近底边展开会顶出工作区时，仅向上钳制 y，x 仍保持不变。
    assert_eq!(
        resize_anchored_position(work, (800, 940), (300, 324)),
        (800, 716)
    );
    // 收起高度时保持顶部锚定不变。
    assert_eq!(
        resize_anchored_position(work, (800, 716), (300, 86)),
        (800, 716)
    );
}

#[test]
fn follow_state_defaults_records_user_drag_and_resets_offset_on_re_enable() {
    let mut state = FengmoFollowState::default();
    assert!(state.follow_pet);
    assert!(!state.expanded);
    assert_eq!(state.popup_height(), POPUP_HEIGHT_COLLAPSED);

    assert_eq!(state.update_layout(true, Some(185.0)), Some(185.0));
    assert_eq!(state.popup_height(), 185.0);
    assert_eq!(state.update_layout(true, None), Some(POPUP_HEIGHT_EXPANDED));
    assert_eq!(state.popup_height(), POPUP_HEIGHT_EXPANDED);

    // 程序自身移动回声必须忽略，不覆盖手调偏移。
    state.last_programmatic_pos = Some((500, 300));
    state.record_user_move((500, 300), Some((820, 280)));
    assert_eq!(state.custom_offset, None);

    // 用户拖动浮窗后记录相对桌崽偏移。
    state.record_user_move((540, 330), Some((820, 280)));
    assert_eq!(state.custom_offset, Some((-280, 50)));

    // 关闭跟随后不再更新手调偏移；重新开启跟随时清零偏移准备立即吸附。
    assert!(!state.set_follow(false));
    state.record_user_move((100, 100), Some((820, 280)));
    assert_eq!(state.custom_offset, Some((-280, 50)));

    assert!(state.set_follow(true));
    assert_eq!(state.custom_offset, None);
}
