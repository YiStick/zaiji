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

#[test]
fn normalizes_mixed_case_ids_and_rejects_extreme_custom_coordinates() {
    let mut mixed = request();
    mixed.selected_ids[0] = mixed.selected_ids[0].to_ascii_uppercase();
    assert!(mixed.validate().is_ok());
    assert_eq!(planned(mixed.windows.clone(), &mixed.selected_ids).len(), 2);

    // 大小写不同的重复窗口 ID 必须在校验期拒绝。
    let mut dup = request();
    let mut upper_copy = dup.windows[0].clone();
    upper_copy.id = upper_copy.id.to_ascii_uppercase();
    dup.windows.push(upper_copy);
    assert!(dup.validate().is_err());

    // 自定义布局坐标越出 ±65536 边界必须在校验期拒绝。
    let mut out_of_bounds = request();
    out_of_bounds.mode = "custom".into();
    out_of_bounds.windows[0].x = 70_000;
    assert!(out_of_bounds.validate().is_err());
}
