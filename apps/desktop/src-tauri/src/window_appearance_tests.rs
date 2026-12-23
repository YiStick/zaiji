// 验证主窗口最小尺寸钳制、断屏防丢失居中、跨 DPI 截断与原生背景色 hex 解析边界。
use super::{WindowBoundsSnapshot, WorkAreaRect, compute_clamped_geometry, parse_hex_rgb};

#[test]
fn parses_valid_hex_rgb_and_rejects_malformed_values() {
    assert_eq!(parse_hex_rgb("#f3f5f9").unwrap(), (0xf3, 0xf5, 0xf9));
    assert_eq!(parse_hex_rgb("  #141923 ").unwrap(), (0x14, 0x19, 0x23));
    assert!(parse_hex_rgb("f3f5f9").is_err());
    assert!(parse_hex_rgb("#fff").is_err());
    assert!(parse_hex_rgb("#12345g").is_err());
    assert!(parse_hex_rgb("#12345678").is_err());
}

#[test]
fn enlarges_too_small_saved_window_to_minimum_and_keeps_inside_monitor() {
    let monitors = [WorkAreaRect {
        x: 0,
        y: 0,
        width: 1920,
        height: 1040,
        scale_factor: 1.0,
    }];
    let snap = WindowBoundsSnapshot {
        outer_x: 1400,
        outer_y: 650,
        inner_width: 600,
        inner_height: 400,
        chrome_width: 16,
        chrome_height: 39,
    };
    let clamped = compute_clamped_geometry(snap, false, &monitors);
    assert_eq!(clamped.inner_size, Some((960, 620)));
    // 扩大至 976x659 外框后，坐标须回推至 [0..944, 0..381] 避免右侧/底部超出工作区。
    assert_eq!(clamped.outer_position, Some((944, 381)));
}

#[test]
fn relocates_offscreen_unplugged_monitor_window_to_primary_center() {
    let monitors = [WorkAreaRect {
        x: 0,
        y: 0,
        width: 1920,
        height: 1040,
        scale_factor: 1.0,
    }];
    let snap = WindowBoundsSnapshot {
        outer_x: 2400,
        outer_y: 120,
        inner_width: 1280,
        inner_height: 720,
        chrome_width: 16,
        chrome_height: 39,
    };
    let clamped = compute_clamped_geometry(snap, false, &monitors);
    assert_eq!(clamped.inner_size, None);
    assert_eq!(clamped.outer_position, Some((312, 140)));
}

#[test]
fn leaves_valid_in_bounds_and_maximized_windows_untouched() {
    let monitors = [WorkAreaRect {
        x: 0,
        y: 0,
        width: 1920,
        height: 1040,
        scale_factor: 1.0,
    }];
    let snap = WindowBoundsSnapshot {
        outer_x: 100,
        outer_y: 80,
        inner_width: 1280,
        inner_height: 720,
        chrome_width: 16,
        chrome_height: 39,
    };
    let normal = compute_clamped_geometry(snap, false, &monitors);
    assert_eq!(normal.inner_size, None);
    assert_eq!(normal.outer_position, None);

    let tiny_maximized = WindowBoundsSnapshot {
        outer_x: -32000,
        outer_y: -32000,
        inner_width: 300,
        inner_height: 200,
        chrome_width: 16,
        chrome_height: 39,
    };
    let max_res = compute_clamped_geometry(tiny_maximized, true, &monitors);
    assert_eq!(max_res.inner_size, None);
    assert_eq!(max_res.outer_position, None);

    let iconic = WindowBoundsSnapshot {
        outer_x: -32000,
        outer_y: -32000,
        inner_width: 0,
        inner_height: 0,
        chrome_width: 0,
        chrome_height: 0,
    };
    let iconic_res = compute_clamped_geometry(iconic, false, &monitors);
    assert_eq!(iconic_res.inner_size, None);
    assert_eq!(iconic_res.outer_position, None);
}

#[test]
fn caps_minimum_size_to_small_work_area_on_high_dpi_laptop() {
    let monitors = [WorkAreaRect {
        x: 0,
        y: 0,
        width: 1366,
        height: 728,
        scale_factor: 1.5,
    }];
    let snap = WindowBoundsSnapshot {
        outer_x: 50,
        outer_y: 30,
        inner_width: 800,
        inner_height: 500,
        chrome_width: 16,
        chrome_height: 39,
    };
    // 150% DPI 下 960x620 逻辑像素为 1440x930 物理像素，须被工作区上限安全截断。
    let clamped = compute_clamped_geometry(snap, false, &monitors);
    assert_eq!(clamped.inner_size, Some((1350, 689)));
    assert_eq!(clamped.outer_position, Some((0, 0)));
}
