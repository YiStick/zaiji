// 回放两窗未启动、四窗运行时的完整占位，验证前后端网格行高与边框规则一致。
use super::{WindowFrameHint, apply, apply_with_pure, fill_missing_with_pure};
use crate::multi_layout_math::{FrameInsets, WindowSize, positions_for_active};
use std::collections::{HashMap, HashSet};
use windows_sys::Win32::Foundation::RECT;

// 统一构造 150% 缩放下的四像素横框和四十七像素标题区域。
fn hint() -> WindowFrameHint {
    WindowFrameHint {
        extra_width: 4,
        extra_height: 47,
        border_left: 2,
        border_right: 2,
        border_top: 2,
        border_bottom: 2,
    }
}

#[test]
// 验证未运行矩形补齐外框后与实测窗口具有一致网格步长；无外部输入或系统副作用。
fn inactive_slots_match_measured_window_frames() {
    // windows 仍以设定客户区传入；active 中的窗口稍后模拟实时测量。
    let mut windows: Vec<WindowSize> = (0..6)
        .map(|index| WindowSize {
            id: index.to_string(),
            width: 1280,
            height: 720,
            x: 0,
            y: 0,
        })
        .collect();
    // active 是后四窗；hints 为同屏测量提示；frames 接收每个计划槽位的细边框。
    let active: HashSet<_> = (2..6).map(|index| index.to_string()).collect();
    let hints = windows
        .iter()
        .map(|window| (window.id.clone(), hint()))
        .collect();
    let mut frames = vec![FrameInsets::default(); windows.len()];
    apply(&mut windows, &active, &hints, &mut frames).unwrap();
    assert_eq!((windows[0].width, windows[0].height), (1284, 767));
    assert_eq!((windows[2].width, windows[2].height), (1280, 720));
    for index in 2..6 {
        windows[index].width = 1284;
        windows[index].height = 767;
        frames[index] = hint().frame().unwrap();
    }
    // points 是完整占位计算后的物理坐标，不执行真实窗口移动。
    let points = positions_for_active(
        RECT {
            left: 0,
            top: 0,
            right: 3840,
            bottom: 2088,
        },
        &windows,
        "grid",
        3,
        0,
        0,
        &active,
        &frames,
    )
    .unwrap();
    assert_eq!(
        points,
        vec![
            (-2, 0),
            (1278, 0),
            (2558, 0),
            (-2, 765),
            (1278, 765),
            (2558, 765)
        ]
    );
}

#[test]
// 验证负增量、过厚边框和边框总量超过装饰宽度均被拒绝；无系统副作用。
fn invalid_decoration_is_rejected_before_planning() {
    // invalid 依次覆盖三类来自未知缓存的错误提示。
    let mut invalid = hint();
    invalid.extra_height = -1;
    assert!(invalid.frame().is_err());
    invalid = hint();
    invalid.border_left = 17;
    assert!(invalid.frame().is_err());
    invalid = hint();
    invalid.extra_width = 2;
    assert!(invalid.frame().is_err());
}

#[test]
// 验证纯享模式开启时，未运行槽位的补齐与排布提示强制回退全零边框，不叠加虚拟标题栏高度。
fn pure_mode_forces_zero_frame_hints_for_stopped_windows() {
    let mut windows = vec![
        WindowSize {
            id: "a".into(),
            width: 1280,
            height: 720,
            x: 0,
            y: 0,
        },
        WindowSize {
            id: "b".into(),
            width: 1280,
            height: 720,
            x: 0,
            y: 0,
        },
    ];
    let stale = hint();
    let own = HashMap::from([("a".into(), stale)]);
    let filled = fill_missing_with_pure(
        "monitor-1",
        &windows,
        &[],
        &[],
        &[],
        &own,
        Some(stale),
        true,
    )
    .unwrap();
    assert_eq!(filled.get("a"), Some(&WindowFrameHint::ZERO));
    assert_eq!(filled.get("b"), Some(&WindowFrameHint::ZERO));

    let active = HashSet::from(["a".to_string()]);
    let mut frames = vec![FrameInsets::default(); windows.len()];
    apply_with_pure(&mut windows, &active, &own, &mut frames, true).unwrap();
    assert_eq!((windows[1].width, windows[1].height), (1280, 720));
    assert_eq!(
        (
            frames[1].left,
            frames[1].top,
            frames[1].right,
            frames[1].bottom
        ),
        (0, 0, 0, 0)
    );
}

#[test]
// 验证 4K 150% 对称 2px 透明边框下 2×2 自适应铺满仅行间共享 1 层透明边框（2px），底边藏出工作区且零越界。
fn autofit_shares_single_vertical_transparent_border_and_hides_bottom_edge() {
    use crate::multi_layout_math::{GridAlign, GridOptions, GridStyle, autofit_client_size};
    let work = RECT {
        left: 0,
        top: 0,
        right: 3840,
        bottom: 2088,
    };
    let f = hint().frame().unwrap();
    let (cw, ch) = autofit_client_size(work, 4, 0, 2, 0, 0, 4, 47, f, false).unwrap();
    let wins: Vec<_> = (0..4)
        .map(|i| WindowSize {
            id: i.to_string(),
            width: cw + 4,
            height: ch + 47,
            x: 0,
            y: 0,
        })
        .collect();
    let active: HashSet<_> = wins.iter().map(|w| w.id.clone()).collect();
    let opts = GridOptions {
        style: GridStyle::Autofit,
        align_x: GridAlign::Start,
        align_y: GridAlign::Start,
        keep_aspect: false,
    };
    let pts = crate::multi_layout_math::positions_for_active_with_grid(
        work, &wins, "grid", 2, 0, 0, &active, &[f; 4], opts,
    )
    .unwrap();
    assert_eq!(pts[0], (-2, 0));
    assert_eq!(pts[2], (-2, 1044));
    assert_eq!(pts[0].1 + wins[0].height - pts[2].1, 2);
    assert_eq!(pts[2].1 + wins[2].height, 2088 + 2);
}
