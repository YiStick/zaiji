// 客户区 16:9 比例判定与工作区扣框内的最接近 16:9 尺寸换算（纯计算，无系统副作用）。

// 客户区允许的最小 16:9 尺寸（356×200 满足 valid_size 且 |9*356 - 16*200| = 4 <= 16）。
pub(crate) const MIN_CLIENT_WIDTH: i32 = 356;
pub(crate) const MIN_CLIENT_HEIGHT: i32 = 200;
// 与 multi_layout_math::valid_size 一致的客户区物理像素上限。
const MAX_CLIENT_WIDTH: i32 = 7680;
const MAX_CLIENT_HEIGHT: i32 = 4320;
// 16:9 整数像素舍入与非高 DPI ±1px 量化容差（|9*w - 16*h| <= 16）。
const RATIO_TOLERANCE: i64 = 16;

/// 判定给定客户区宽高是否已满足 16:9（容许整数舍入与 ±1px 缩放偏差，防止反复抖动）。
pub fn is_client_16_9(width: i32, height: i32) -> bool {
    if width <= 0 || height <= 0 {
        return false;
    }
    (9_i64 * i64::from(width) - 16_i64 * i64::from(height)).abs() <= RATIO_TOLERANCE
}

/// 计算上限 (cap_w, cap_h) 内能容纳的最大 16:9 客户区尺寸。
fn max_fitting_16_9(cap_w: i32, cap_h: i32) -> (i32, i32) {
    // 先按最大宽度推算高度，若超出可用高度则改按最大高度反推宽度。
    let height_from_width = ((i64::from(cap_w) * 9 + 8) / 16) as i32;
    if height_from_width <= cap_h {
        (cap_w, height_from_width.max(MIN_CLIENT_HEIGHT))
    } else {
        let width_from_height = ((i64::from(cap_h) * 16 + 4) / 9) as i32;
        (width_from_height.clamp(MIN_CLIENT_WIDTH, cap_w), cap_h)
    }
}

/// 在 [356×200, (max_client_w, max_client_h)] 内将当前客户区尺寸贴合为最接近的 16:9 目标。
/// 若工作区扣框后连最小 16:9 尺寸都放不下，返回 None 放弃强制调整。
pub fn fit_client_16_9(
    current_w: i32,
    current_h: i32,
    max_client_w: i32,
    max_client_h: i32,
) -> Option<(i32, i32)> {
    let cap_w = max_client_w.min(MAX_CLIENT_WIDTH);
    let cap_h = max_client_h.min(MAX_CLIENT_HEIGHT);
    if cap_w < MIN_CLIENT_WIDTH || cap_h < MIN_CLIENT_HEIGHT {
        return None;
    }
    let limit = max_fitting_16_9(cap_w, cap_h);
    // by_width 保留拖动宽度补回被标题栏扣掉的高度；by_height 保留高度调整宽度。
    let width_a = current_w.clamp(MIN_CLIENT_WIDTH, limit.0);
    let height_a = (((i64::from(width_a) * 9 + 8) / 16) as i32).clamp(MIN_CLIENT_HEIGHT, limit.1);
    let by_width = if height_a == limit.1 && !is_client_16_9(width_a, height_a) {
        limit
    } else {
        (width_a, height_a)
    };
    let height_b = current_h.clamp(MIN_CLIENT_HEIGHT, limit.1);
    let width_b = (((i64::from(height_b) * 16 + 4) / 9) as i32).clamp(MIN_CLIENT_WIDTH, limit.0);
    let by_height = if width_b == limit.0 && !is_client_16_9(width_b, height_b) {
        limit
    } else {
        (width_b, height_b)
    };
    // 在 i64 域选取相对拖拽结果总像素跳变最小的方案，距离相同时优先保留拖动宽度。
    let dist_a = (i64::from(by_width.0) - i64::from(current_w)).abs()
        + (i64::from(by_width.1) - i64::from(current_h)).abs();
    let dist_b = (i64::from(by_height.0) - i64::from(current_w)).abs()
        + (i64::from(by_height.1) - i64::from(current_h)).abs();
    Some(if dist_a <= dist_b {
        by_width
    } else {
        by_height
    })
}
