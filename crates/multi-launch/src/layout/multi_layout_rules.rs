// 窗口尺寸合法性、边框接缝共享、工作区边界包含与排列参数基础校验规则。
use super::{FrameInsets, WindowSize};
use windows_sys::Win32::Foundation::RECT;

/// 虚拟桌面窗口相对或绝对物理像素坐标安全边界（±65536），防止极端坐标触发 i32 算术溢出。
pub const COORD_LIMIT: i32 = 65_536;
/// 多显示器工作区物理像素矩形安全上界（±262144，可覆盖 32 台 8K 显示器拼接且杜绝 i32 算术回绕）。
pub const WORK_COORD_LIMIT: i32 = 262_144;

/// 将 `i64` 中间坐标安全饱和收敛回 `i32` 域。
pub(crate) fn clamp_i32(value: i64) -> i32 {
    value.clamp(i64::from(i32::MIN), i64::from(i32::MAX)) as i32
}

/// 校验显示器工作区矩形非空、未倒置且四边均处于合法虚拟桌面物理像素范围内。
pub fn valid_work_rect(work: RECT) -> bool {
    work.right > work.left
        && work.bottom > work.top
        && (-WORK_COORD_LIMIT..=WORK_COORD_LIMIT).contains(&work.left)
        && (-WORK_COORD_LIMIT..=WORK_COORD_LIMIT).contains(&work.right)
        && (-WORK_COORD_LIMIT..=WORK_COORD_LIMIT).contains(&work.top)
        && (-WORK_COORD_LIMIT..=WORK_COORD_LIMIT).contains(&work.bottom)
}

/// 验证用户请求的游戏画面尺寸，实际带标题栏外框另行验证。
pub fn valid_size(width: i32, height: i32) -> bool {
    (320..=7680).contains(&width) && (200..=4320).contains(&height)
}

/// 验证窗口目标或自定义坐标位于合理的虚拟桌面物理像素范围内。
pub fn valid_coord(x: i32, y: i32) -> bool {
    (-COORD_LIMIT..=COORD_LIMIT).contains(&x) && (-COORD_LIMIT..=COORD_LIMIT).contains(&y)
}

/// 左右零间距重叠双方完整透明细边框（确保 4K 3×1280 严丝合缝铺满）；非零间距不重叠。
pub fn shared_border(first: i32, second: i32, gap: i32) -> i32 {
    if gap == 0 {
        (i64::from(first) + i64::from(second)).clamp(0, i64::from(i32::MAX)) as i32
    } else {
        0
    }
}

/// 上下零间距仅共享 1 层透明细边框（取双方较小值），确保 0px 侵占邻窗画面与标题栏；非零间距不重叠。
pub fn shared_vertical_border(first: i32, second: i32, gap: i32) -> i32 {
    if gap == 0 {
        first.min(second).max(0)
    } else {
        0
    }
}

/// 计算自适应网格单元格在水平方向可隐藏（显示器外沿）或共享（列间零间距）的透明细边框像素。
pub fn autofit_horizontal_insets(
    col: usize,
    cols: usize,
    frame: FrameInsets,
    gap: i32,
    margin: i32,
) -> (i32, i32) {
    let left = if col > 0 {
        if gap == 0 { frame.left.max(0) } else { 0 }
    } else if margin == 0 {
        frame.left.max(0)
    } else {
        0
    };
    let right = if col.saturating_add(1) < cols {
        if gap == 0 { frame.right.max(0) } else { 0 }
    } else if margin == 0 {
        frame.right.max(0)
    } else {
        0
    };
    (left, right)
}

/// 计算自适应网格单元格在垂直方向可共享（行间 1 层透明细边框）或隐藏（底边藏出工作区）的像素。
/// 顶边始终保持 visible.top >= work.top + margin，不将顶部透明边框推至工作区上方。
pub fn autofit_vertical_inset(
    row: usize,
    rows: usize,
    frame: FrameInsets,
    gap: i32,
    margin: i32,
) -> i32 {
    if row.saturating_add(1) < rows {
        shared_vertical_border(frame.bottom, frame.top, gap)
    } else if margin == 0 {
        frame.bottom.max(0)
    } else {
        0
    }
}

/// 允许左、右、下细边框越出工作区；游戏内容和标题栏不能被裁切。
pub fn inside(
    work: RECT,
    window: &WindowSize,
    frame: FrameInsets,
    point: (i32, i32),
    margin: i32,
) -> bool {
    crate::multi_window_limits::limits(work, window.width, window.height, frame, margin)
        .is_some_and(|(left, right, top, bottom)| {
            (left..=right).contains(&point.0) && (top..=bottom).contains(&point.1)
        })
}

/// 先按当前模式验证生效参数，避免无关的禁用参数阻断错落或自定义排列。
pub fn validate_layout(
    count: usize,
    mode: &str,
    columns: usize,
    gap: i32,
    margin: i32,
) -> Result<(), String> {
    if !(1..=50).contains(&count) {
        return Err("请检查窗口数量、列数或间距。".into());
    }
    match mode {
        "grid" => {
            if !(1..=50).contains(&columns)
                || !(0..=200).contains(&gap)
                || !(0..=500).contains(&margin)
            {
                return Err("请检查窗口数量、列数或间距。".into());
            }
        }
        "cascade" => {
            if !(0..=200).contains(&gap) || !(0..=500).contains(&margin) {
                return Err("请检查窗口数量、列数或间距。".into());
            }
        }
        "custom" => {}
        _ => return Err("未知的排列方式。".into()),
    }
    Ok(())
}
