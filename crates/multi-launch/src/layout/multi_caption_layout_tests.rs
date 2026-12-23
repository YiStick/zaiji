// 使用本机实测和不同 DPI、显示器位置的夹具，验证图钉完整避开最小化与关闭。
use super::*;

// 构造矩形；left、top 是起点，width、height 是尺寸，返回对应 RECT。
fn rect(left: i32, top: i32, width: i32, height: i32) -> RECT {
    RECT {
        left,
        top,
        right: left + width,
        bottom: top + height,
    }
}

// 实测 150% 缩放窗口中，图钉放到最小化左侧，兼容游戏初始位置及 test.9 的旧位置。
#[test]
fn moves_recorded_game_pin_to_the_left_of_all_native_buttons() {
    // outer、buttons、pin 是实际只读诊断结果，仅有窗口像素，不含账号或进程资料。
    let outer = rect(-11, 1323, 1302, 776);
    let buttons = rect(1072, 0, 220, 44);
    let pin = rect(1100, 1338, 30, 30);
    assert_eq!(pin_position(&outer, &buttons, &pin), Some((1025, 1330)));
    assert_eq!(
        pin_position(&outer, &buttons, &rect(1156, 1330, 30, 30)),
        Some((1025, 1330))
    );
    assert_eq!(
        pin_position(&outer, &buttons, &rect(1025, 1330, 30, 30)),
        Some((1025, 1330))
    );
}

// 多种缩放和负坐标屏幕下，图钉完整位于原生按钮左侧，间隔随图钉自身大小缩放。
#[test]
fn preserves_the_side_buttons_at_different_dpi_and_screen_origins() {
    for scale in [1, 2, 3] {
        for origin in [(-3840, -2160), (0, 0), (3840, 0)] {
            // outer、buttons、pin 用同比例物理坐标模拟不同缩放，不硬编码固定偏移。
            let outer = rect(origin.0, origin.1, 900 * scale, 550 * scale);
            let buttons = rect(750 * scale, 0, 138 * scale, 30 * scale);
            let pin = rect(
                origin.0 + 770 * scale,
                origin.1 + 5 * scale,
                20 * scale,
                20 * scale,
            );
            let (x, y) = pin_position(&outer, &buttons, &pin).unwrap();
            assert_eq!(x + 20 * scale, origin.0 + 746 * scale);
            assert!(y >= origin.1);
            assert!(y + 20 * scale <= origin.1 + 30 * scale);
        }
    }
}

// 复现 150% 缩放下重开的窗口落位后，已核实图钉仍停在旧坐标的情况。
#[test]
fn recovers_a_pin_left_at_the_previous_position() {
    // 坐标以主窗口外框左上角为原点，保留实测尺寸与相对偏移。
    let outer = rect(0, 0, 1302, 776);
    let buttons = rect(1072, 0, 220, 44);
    let pin = rect(-244, 682, 30, 30);
    assert_eq!(pin_position(&outer, &buttons, &pin), Some((1036, 7)));
}

// 按钮范围无效或图钉大小异常时拒绝计算目标。
#[test]
fn leaves_unknown_layouts_and_invalid_pin_sizes_untouched() {
    // outer、buttons 和 normal 是正常参照，后续逐项破坏边界输入。
    let outer = rect(0, 0, 900, 550);
    let buttons = rect(750, 0, 138, 30);
    let normal = rect(770, 5, 20, 20);
    for pin in [
        rect(770, 5, 0, 20),
        rect(770, 5, 80, 20),
        rect(770, 5, 20, 40),
    ] {
        assert_eq!(pin_position(&outer, &buttons, &pin), None);
    }
    for area in [
        rect(-2, 0, 138, 30),
        rect(750, 0, 500, 30),
        rect(750, 0, 138, 400),
        rect(750, 0, 138, 0),
    ] {
        assert_eq!(pin_position(&outer, &area, &normal), None);
    }
}

// 复现 Windows 10 2560×1440 @ 125% 下 DWM 按钮宽偏窄（147px）而真实最小化占 175px 的场景。
#[test]
fn calibrates_win10_125_percent_when_dwm_bounds_are_narrower_than_minimize() {
    // 可见窗口右缘对齐 x=1600（对应截图右缘 219 的相对布局），最小化左缘在 1600 - 175 = 1425。
    let outer = rect(-8, 0, 1616, 945);
    let visible = rect(0, 1, 1600, 937);
    let narrow_dwm = rect(1461, 0, 147, 30);
    let minimize = rect(1425, 1, 58, 37);
    let pin = rect(1435, 15, 25, 25);
    let target = pin_target(&CaptionGeometry {
        outer,
        visible: Some(visible),
        buttons: Some(narrow_dwm),
        minimize: Some(minimize),
        pin,
    })
    .unwrap();
    // 图钉 25×25 留 5px 间隔后落于 1425 - 5 - 25 = 1395，纵坐标按 37px 真实高度居中于 7。
    assert_eq!(target.button_left, 1425);
    assert_eq!((target.x, target.y), (1395, 7));
    assert!(target.x + 25 <= minimize.left);
}

// 复现跨进程 DPI-Unaware 目标窗在 150% 屏上 DWM 右缘漂移 450px，双源与可见右缘兜底均不偏移。
#[test]
fn recovers_from_dpi_unaware_dwm_drift_via_titlebar_and_visible_anchor() {
    let outer = rect(-30000, -30000, 1350, 825);
    let visible = rect(-29989, -30000, 1328, 814);
    let drifted_dwm = rect(669, 0, 220, 45);
    let minimize = rect(-28874, -29999, 71, 45);
    let pin = rect(-28800, -29990, 30, 30);
    let with_titlebar = pin_target(&CaptionGeometry {
        outer,
        visible: Some(visible),
        buttons: Some(drifted_dwm),
        minimize: Some(minimize),
        pin,
    })
    .unwrap();
    assert_eq!(with_titlebar.button_left, -28874);
    assert_eq!((with_titlebar.x, with_titlebar.y), (-28910, -29992));

    // 当 WM_GETTITLEBARINFOEX 超时不可用时，DWM 宽度应自动锚定到可见右缘 -28661 而非叠加漂移。
    let fallback = pin_target(&CaptionGeometry {
        outer,
        visible: Some(visible),
        buttons: Some(drifted_dwm),
        minimize: None,
        pin,
    })
    .unwrap();
    assert_eq!(fallback.button_left, visible.right - 220);
    assert_eq!(
        (fallback.x, fallback.y),
        (visible.right - 220 - 6 - 30, -29993)
    );
}

// 验证 100%~200% 最大化态下纵坐标裁切到可见顶边且紧贴高度不误拒。
#[test]
fn aligns_maximized_windows_across_100_to_200_dpi_without_top_clipping() {
    // 实测 150% 最大化夹具：outer.top = -11，visible.top = 0，可见按钮纵区为 [0, 33]。
    let outer_150 = rect(-11, -11, 3862, 2110);
    let visible_150 = rect(0, 0, 3840, 2088);
    let dwm_150 = rect(3630, 0, 220, 44);
    let min_150 = rect(3627, 0, 71, 33);
    let pin_150 = rect(3650, 4, 30, 30);
    let target_150 = pin_target(&CaptionGeometry {
        outer: outer_150,
        visible: Some(visible_150),
        buttons: Some(dwm_150),
        minimize: Some(min_150),
        pin: pin_150,
    })
    .unwrap();
    assert_eq!((target_150.x, target_150.y), (3583, 1));
    assert!(target_150.y >= visible_150.top);

    // 覆盖 100%/125%/150%/175%/200% 常见缩放与负坐标副屏下的最大化态（含 100% 紧贴高度）。
    for (dpi_pct, border, btn_w, vis_h, pin_sz) in [
        (100, 8, 138, 22, 24),
        (125, 9, 175, 28, 25),
        (150, 11, 220, 33, 30),
        (175, 12, 256, 39, 35),
        (200, 14, 294, 44, 40),
    ] {
        for (ox, oy) in [(0, 0), (-2560, -1400)] {
            let outer = rect(
                ox - border,
                oy - border,
                2560 + border * 2,
                1400 + border * 2,
            );
            let visible = rect(ox, oy, 2560, 1400);
            let dwm = rect(2560 + border - btn_w, 0, btn_w, vis_h + border);
            let min_btn = rect(ox + 2560 - btn_w, oy, btn_w / 3, vis_h);
            let pin = rect(ox + 2400, oy, pin_sz, pin_sz);
            let target = pin_target(&CaptionGeometry {
                outer,
                visible: Some(visible),
                buttons: Some(dwm),
                minimize: Some(min_btn),
                pin,
            })
            .unwrap_or_else(|| panic!("{dpi_pct}% 原点({ox},{oy}) 最大化态不应拒绝计算图钉目标"));
            assert!(
                target.x + pin_sz < min_btn.left,
                "{dpi_pct}% 原点({ox},{oy}) 图钉侵入最小化"
            );
            assert!(
                target.y >= visible.top,
                "{dpi_pct}% 原点({ox},{oy}) 图钉顶部出屏"
            );
        }
    }
}
