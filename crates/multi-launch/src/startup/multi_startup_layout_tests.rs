// 验证启动收尾选择、完整配置边界与未登记实例处理，不启动真实游戏。
use super::*;

// 返回独立有效请求，标识及像素仅为测试数据。
fn request() -> StartupLayoutInput {
    StartupLayoutInput {
        plan_version: None,
        asynchronous_movement: None,
        windows: (1..=4)
            .map(|index| WindowSize {
                id: format!("{index}1111111-1111-4111-8111-111111111111"),
                width: 640,
                height: 360,
                x: 0,
                y: 0,
            })
            .collect(),
        selected_ids: vec![
            "11111111-1111-4111-8111-111111111111".into(),
            "21111111-1111-4111-8111-111111111111".into(),
        ],
        mode: "grid".into(),
        columns: 2,
        gap: 0,
        margin: 0,
        grid_style: None,
        align_x: None,
        align_y: None,
        keep_aspect: None,
        monitor_id: "fixture".into(),
        frame_hints: HashMap::new(),
        fallback_hint: None,
    }
}

#[test]
fn partial_launch_keeps_inactive_selected_slots_and_excludes_unselected_windows() {
    let input = request();
    assert!(input.validate().is_ok());
    // 即使第 3 窗正在其他显示器运行，只要未勾选就不允许卷入本轮启动排列。
    let windows = planned(input.windows, &input.selected_ids);
    assert_eq!(
        windows
            .iter()
            .map(|window| window.id.as_str())
            .collect::<Vec<_>>(),
        vec![
            "11111111-1111-4111-8111-111111111111",
            "21111111-1111-4111-8111-111111111111",
        ]
    );
}

#[test]
fn validation_checks_only_active_parameters_for_cascade_and_custom_modes() {
    let mut cascade = request();
    cascade.mode = "cascade".into();
    cascade.columns = 0;
    assert!(cascade.validate().is_ok());

    let mut custom = request();
    custom.mode = "custom".into();
    custom.columns = 0;
    custom.gap = -10;
    custom.margin = 999;
    assert!(custom.validate().is_ok());
}

#[test]
fn duplicate_foreign_and_oversized_configuration_is_rejected_before_moving() {
    let mut input = request();
    input.windows.push(input.windows[0].clone());
    assert!(input.validate().is_err());
    input = request();
    input.selected_ids.push("unknown".into());
    assert!(input.validate().is_err());
    input = request();
    input.windows[0].width = 8000;
    assert!(input.validate().is_err());
    input = request();
    input.columns = 0;
    assert!(input.validate().is_err());
    input = request();
    input.windows.clear();
    assert!(input.validate().is_err());
}

#[test]
fn no_registered_visible_window_does_not_report_success() {
    let error = execute(
        request(),
        &crate::multi_launch::LaunchState::default(),
        Instant::now(),
        0.0,
    )
    .err()
    .unwrap();
    assert!(error.contains("未找到"));
}
