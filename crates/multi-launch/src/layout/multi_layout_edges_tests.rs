// 验证多开布局对称贴边、连通排识别、左右贴齐、轻微重叠容忍与计划排超宽隔离。
use super::{connected_row, fit, fit_planned, snap_x};
use crate::multi_layout_math::{FrameInsets, WindowSize};
use std::collections::HashSet;
use windows_sys::Win32::Foundation::RECT;

/// 构造测试用标准窗口尺寸对象。
fn win(id: &str, width: i32, height: i32) -> WindowSize {
    WindowSize {
        id: id.into(),
        width,
        height,
        x: 0,
        y: 0,
    }
}

/// 构造标准细边框内边距（左右下各 7px，顶边 0）。
fn std_frame() -> FrameInsets {
    FrameInsets {
        left: 7,
        top: 0,
        right: 7,
        bottom: 7,
    }
}

/// 构造工作区矩形。
fn work_rect(left: i32, top: i32, right: i32, bottom: i32) -> RECT {
    RECT {
        left,
        top,
        right,
        bottom,
    }
}

#[test]
fn snap_x_aligns_left_right_edges_and_preserves_middle_positions() {
    let work = work_rect(0, 0, 1920, 1040);
    let frame = std_frame();
    // 靠近左边缘（偏差 <= frame.left）时贴齐内容左边界 work.left - frame.left。
    assert_eq!(snap_x(work, 800, frame, 5), -7);
    assert_eq!(snap_x(work, 800, frame, -7), -7);
    // 靠近右边缘（客户区右边界与 work.right 偏差 <= frame.right）时贴齐右侧。
    assert_eq!(snap_x(work, 800, frame, 1122), 1127);
    // 中间位置保持原横坐标不变。
    assert_eq!(snap_x(work, 800, frame, 300), 300);
    // 负坐标副屏同样准确贴齐左右边界。
    let sec = work_rect(-1920, 0, 0, 1040);
    assert_eq!(snap_x(sec, 800, frame, -1915), -1927);
    assert_eq!(snap_x(sec, 800, frame, -795), -793);
}

#[test]
fn connected_row_links_transitive_neighbors_and_excludes_staggered_or_distant() {
    let f = std_frame();
    let windows = [
        win("a", 500, 300),
        win("b", 500, 300),
        win("c", 500, 300),
        win("staggered", 500, 300),
        win("row2", 500, 300),
        win("far", 500, 300),
    ];
    let frames = [f; 6];
    let points = [
        (0, 0),
        (486, 0),    // 与 a 重叠双方细边框 14px，属于同排。
        (972, 0),    // 经 b 与 a 传递连通。
        (1460, 100), // 顶部和底部均与 c 错位超过细边框，不合并。
        (0, 310),    // 第二排无纵向重叠，不合并。
        (1600, 0),   // 横向间距远大于 2 * borders，不合并。
    ];
    let mut row = connected_row(0, &windows, &frames, &points);
    row.sort();
    assert_eq!(row, vec![0, 1, 2]);
    assert_eq!(connected_row(3, &windows, &frames, &points), vec![3]);
    assert_eq!(connected_row(4, &windows, &frames, &points), vec![4]);
}

#[test]
fn fit_aligns_left_right_and_middle_rows_and_preserves_overlapping_pairs() {
    let work = work_rect(0, 0, 1920, 1040);
    let f = std_frame();
    let windows = [win("a", 500, 300), win("b", 500, 300)];
    let active: HashSet<String> = ["a", "b"].into_iter().map(String::from).collect();

    // 1) 仅贴左边缘：左窗贴 -7，右窗接缝重叠 14px -> -7 + 500 - 14 = 479。
    let mut pts_left = [(0, 0), (500, 0)];
    fit(work, &windows, &[f, f], &active, &mut pts_left).unwrap();
    assert_eq!(pts_left, [(-7, 0), (479, 0)]);

    // 2) 仅贴右边缘：从右端反算（span = 986，right = 1920 - 500 + 7 = 1427，起始 x = 941）。
    let mut pts_right = [(930, 0), (1425, 0)];
    fit(work, &windows, &[f, f], &active, &mut pts_right).unwrap();
    assert_eq!(pts_right, [(941, 0), (1427, 0)]);

    // 3) 居中悬空同排：保持首窗 x，收紧内部接缝。
    let mut pts_mid = [(200, 0), (705, 0)];
    fit(work, &windows, &[f, f], &active, &mut pts_mid).unwrap();
    assert_eq!(pts_mid, [(200, 0), (686, 0)]);

    // 4) 已存在超过双边细边框两倍的人为叠放窗口时保留原坐标不挤开。
    let mut pts_overlap = [(100, 0), (570, 0)];
    fit(work, &windows, &[f, f], &active, &mut pts_overlap).unwrap();
    assert_eq!(pts_overlap, [(100, 0), (570, 0)]);
}

#[test]
fn fit_planned_handles_overflow_slight_overlap_and_unstarted_anchors() {
    let work = work_rect(0, 0, 1000, 800);
    let f = std_frame();
    // 两窗总宽 520 + 520 - 14 = 1026 > 工作区加双边 1014，且左右贴边。
    let windows = [win("a", 520, 300), win("b", 520, 300)];
    let planned: HashSet<String> = ["a", "b"].into_iter().map(String::from).collect();

    // 1) 轻微人为重叠（overlap = 20，介于 borders=14 与 borders*2=28 之间）容忍不报错。
    let mut pts_slight = [(-7, 0), (493, 0)];
    fit(work, &windows, &[f, f], &planned, &mut pts_slight).unwrap();
    assert_eq!(pts_slight, [(-7, 0), (493, 0)]);

    // 2) 无额外重叠（接缝正好 14px）且总宽 515+515-14=1016 > 1014，全为运行窗时返回超宽错误。
    let overflow_windows = [win("a", 515, 300), win("b", 515, 300)];
    let mut pts_overflow = [(-2, 0), (499, 0)];
    let err = fit(
        work,
        &overflow_windows,
        &[f, f],
        &planned,
        &mut pts_overflow,
    )
    .unwrap_err();
    assert!(err.contains("总宽度超出工作区"));

    // 3) 若超宽排包含未启动的计划锚点（不在 required_active 中），不阻断当前已运行窗口排列。
    let only_a: HashSet<String> = ["a".into()].into_iter().collect();
    let mut pts_partial = [(-2, 0), (499, 0)];
    fit_planned(
        work,
        &overflow_windows,
        &[f, f],
        &planned,
        &only_a,
        &mut pts_partial,
    )
    .unwrap();

    // 4) frames 切片长度短于 windows 时按默认零边框安全补齐，不越界 panic。
    let single = [win("a", 400, 300)];
    let mut pts_single = [(10, 0)];
    fit(work, &single, &[], &only_a, &mut pts_single).unwrap();
    assert_eq!(pts_single, [(10, 0)]);

    // 5) 极端 i32::MIN / i32::MAX 坐标下 snap_x、fit、custom::resolve 与 custom_point 均在 i64 域无溢出计算。
    assert_eq!(snap_x(work, 800, f, i32::MIN), i32::MIN);
    assert_eq!(snap_x(work, 800, f, i32::MAX), i32::MAX);
    let mut extreme_pts = [(i32::MIN, i32::MIN), (i32::MAX, i32::MAX)];
    fit(work, &windows, &[f, f], &planned, &mut extreme_pts).unwrap();
    crate::multi_layout_custom::resolve(work, &windows, &[f, f], &planned, &mut extreme_pts);

    let huge = WindowSize {
        id: "h1".into(),
        width: 400,
        height: 300,
        x: i32::MAX,
        y: i32::MAX,
    };
    let p1 = crate::multi_layout_math::modes::custom_point(work, &huge, f, &[]);
    let p2 = crate::multi_layout_math::modes::custom_point(work, &huge, f, &[p1]);
    assert_eq!(p1, (607, 507));
    assert_eq!(p2, (575, 475));
}
