// 离线验证整齐网格三模式（均分列槽/紧凑集中/自适应网格）在 1080P/2K/4K/带鱼屏/竖屏/负坐标副屏及多 DPI 下的精确坐标。
use super::{GridAlign, GridOptions, GridStyle, autofit_client_size, grid_positions};
use crate::multi_layout_math::{FrameInsets, WindowSize};
use windows_sys::Win32::Foundation::RECT;

fn rect(left: i32, top: i32, width: i32, height: i32) -> RECT {
    RECT {
        left,
        top,
        right: left + width,
        bottom: top + height,
    }
}

fn win(id: &str, width: i32, height: i32) -> WindowSize {
    WindowSize {
        id: id.into(),
        width,
        height,
        x: 0,
        y: 0,
    }
}

fn insets(left: i32, top: i32, right: i32, bottom: i32) -> FrameInsets {
    FrameInsets {
        left,
        top,
        right,
        bottom,
    }
}

fn grid_opts(
    style: GridStyle,
    align_x: GridAlign,
    align_y: GridAlign,
    keep_aspect: bool,
) -> GridOptions {
    GridOptions {
        style,
        align_x,
        align_y,
        keep_aspect,
    }
}

#[test]
fn columns_mode_splits_work_area_evenly_and_keeps_incomplete_last_row_in_column_order() {
    let work = rect(0, 0, 3840, 2088);
    let f = insets(2, 0, 2, 2);
    let windows = vec![
        win("1", 1284, 767),
        win("2", 1284, 767),
        win("3", 1284, 767),
    ];
    let pts = grid_positions(
        work,
        &windows,
        &[f; 3],
        2,
        0,
        0,
        grid_opts(
            GridStyle::Columns,
            GridAlign::Center,
            GridAlign::Start,
            true,
        ),
    )
    .unwrap();
    // 2 列每列 1920，可见宽 1280，居中可见起点为 320 与 2240，扣除 2px 左细框得 318 与 2238。
    assert_eq!(pts[0], (318, 0));
    assert_eq!(pts[1], (2238, 0));
    // 第 3 窗按列序号落回第 1 列；top=0 时上下共享 min(2, 0)=0，零侵占下方标题栏（767）。
    assert_eq!(pts[2], (318, 767));
}

#[test]
fn compact_mode_supports_right_dock_and_centered_cluster_with_last_row_aligned() {
    let work = rect(0, 0, 3840, 2088);
    let windows = vec![
        win("1", 1280, 750),
        win("2", 1280, 750),
        win("3", 1280, 750),
    ];
    let frames = vec![FrameInsets::default(); 3];

    let right_top = grid_positions(
        work,
        &windows,
        &frames,
        2,
        0,
        0,
        GridOptions {
            style: GridStyle::Compact,
            align_x: GridAlign::End,
            align_y: GridAlign::Start,
            keep_aspect: true,
        },
    )
    .unwrap();
    assert_eq!(right_top, vec![(1280, 0), (2560, 0), (2560, 750)]);

    let centered = grid_positions(
        work,
        &windows,
        &frames,
        2,
        0,
        0,
        GridOptions {
            style: GridStyle::Compact,
            align_x: GridAlign::Center,
            align_y: GridAlign::Center,
            keep_aspect: true,
        },
    )
    .unwrap();
    // 总高 1500，垂直居中起点 (2088 - 1500)/2 = 294；第 2 行单窗水平居中 (3840 - 1280)/2 = 1280。
    assert_eq!(centered, vec![(640, 294), (1920, 294), (1280, 1044)]);
}

#[test]
fn autofit_respects_dpi_titlebars_aspect_ratio_and_multi_monitor_geometries() {
    // 1080P 100% DPI (标题栏 31px，top=0 不可向上重叠)，4 窗 2 列，保持 16:9。
    let f100 = insets(7, 0, 7, 7);
    let (cw, ch) =
        autofit_client_size(rect(0, 0, 1920, 1040), 4, 0, 2, 0, 0, 14, 38, f100, true).unwrap();
    assert_eq!((cw, ch), (857, 482));

    // 4K 150% DPI (标题栏 47px)，6 窗 3 列，保持 16:9 精准贴合 1280x720。
    let f150 = insets(10, 0, 10, 10);
    let (cw4k, ch4k) =
        autofit_client_size(rect(0, 0, 3840, 2088), 6, 0, 3, 0, 0, 20, 57, f150, true).unwrap();
    assert_eq!((cw4k, ch4k), (1280, 720));

    // 21:9 带鱼屏 3440x1400，3 窗 3 列，保持 16:9 不拉扁。
    let (cw_uw, ch_uw) =
        autofit_client_size(rect(0, 0, 3440, 1400), 3, 0, 3, 0, 0, 14, 38, f100, true).unwrap();
    assert_eq!((cw_uw, ch_uw), (1146, 645));

    // 负坐标竖屏副屏 left=-1080，3 窗 1 列（f100.top=0 行间不侵入标题栏，单格高 626-38=588）。
    let portrait = rect(-1080, 0, 1080, 1880);
    let (cw_p, ch_p) = autofit_client_size(portrait, 3, 0, 1, 0, 0, 14, 38, f100, true).unwrap();
    assert_eq!((cw_p, ch_p), (1045, 588));
    let pts = grid_positions(
        portrait,
        &[win("1", cw_p + 14, ch_p + 38)],
        &[f100],
        1,
        0,
        0,
        GridOptions {
            style: GridStyle::Autofit,
            align_x: GridAlign::Center,
            align_y: GridAlign::Center,
            keep_aspect: true,
        },
    )
    .unwrap();
    assert!(pts[0].0 >= portrait.left - f100.left && pts[0].1 >= portrait.top);
}

#[test]
fn columns_clamps_oversized_windows_and_autofit_rejects_too_small_cells() {
    // 1080P 2 列但窗口 1280 宽：不缩窗且第 2 列钳制在右边界内不出屏。
    let work = rect(80, 0, 1840, 1080); // 模拟左侧 80px 任务栏。
    let windows = vec![win("1", 1280, 720), win("2", 1280, 720)];
    let frames = vec![FrameInsets::default(); 2];
    let pts = grid_positions(
        work,
        &windows,
        &frames,
        2,
        0,
        0,
        GridOptions {
            style: GridStyle::Columns,
            align_x: GridAlign::Start,
            align_y: GridAlign::Start,
            keep_aspect: true,
        },
    )
    .unwrap();
    assert_eq!(pts[0].0, 80);
    assert_eq!(pts[1].0, 80 + 1840 - 1280);

    // 极端拥挤单元格应明确报错。
    let err = autofit_client_size(
        rect(0, 0, 800, 600),
        9,
        0,
        3,
        0,
        0,
        0,
        32,
        FrameInsets::default(),
        true,
    );
    assert!(err.is_err());
}
