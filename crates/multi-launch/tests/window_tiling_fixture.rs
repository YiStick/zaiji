//! 与前端共享同一份物理像素排版夹具（window-tiling.json），验证 150% DPI、负坐标及留白规则。

use serde::Deserialize;
use std::{collections::HashSet, fs, path::PathBuf};
use windows_sys::Win32::Foundation::RECT;
use zaiji_multi_launch::layout::multi_layout_math::{
    FrameInsets, WindowSize, positions_for_active,
};

#[derive(Deserialize)]
struct Sample {
    // 可读案例名、工作区原点宽高、排列参数及每个窗口的尺寸位置与四边框。
    name: String,
    work: [i32; 4],
    mode: String,
    columns: usize,
    gap: i32,
    // 显式留白优先于隐藏屏幕外侧边框，旧案例默认零留白。
    #[serde(default)]
    margin: i32,
    windows: Vec<[i32; 8]>,
    expected: Vec<(i32, i32)>,
}

/// 通过单仓库相对路径读取共享前端排版夹具，不把夹具路径硬编码进业务库源码。
#[test]
fn native_and_preview_share_the_same_physical_pixel_fixtures() {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../apps/desktop/tests/fixtures/window-tiling.json");
    let text = fs::read_to_string(&path).expect("读取共享排版夹具失败");
    let samples: Vec<Sample> = serde_json::from_str(&text).unwrap();
    for sample in samples {
        let [left, top, width, height] = sample.work;
        let work = RECT {
            left,
            top,
            right: left + width,
            bottom: top + height,
        };
        let windows: Vec<_> = sample
            .windows
            .iter()
            .enumerate()
            .map(|(index, data)| WindowSize {
                id: index.to_string(),
                width: data[0],
                height: data[1],
                x: data[2],
                y: data[3],
            })
            .collect();
        let frames: Vec<_> = sample
            .windows
            .iter()
            .map(|data| FrameInsets {
                left: data[4],
                top: data[5],
                right: data[6],
                bottom: data[7],
            })
            .collect();
        let active: HashSet<_> = windows.iter().map(|window| window.id.clone()).collect();
        let actual = positions_for_active(
            work,
            &windows,
            &sample.mode,
            sample.columns,
            sample.gap,
            sample.margin,
            &active,
            &frames,
        )
        .unwrap();
        let expected: Vec<_> = sample
            .expected
            .iter()
            .map(|(x, y)| (left + x, top + y))
            .collect();
        assert_eq!(actual, expected, "{}", sample.name);
    }
}
