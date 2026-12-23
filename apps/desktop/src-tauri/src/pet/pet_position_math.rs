// 桌崽窗口位置配置模型、五锚点物理坐标计算与多屏越界钳位（纯逻辑可脱离窗口系统单测）。
use crate::{
    desktop_pet::{PET_HEIGHT, PET_WIDTH},
    pet_fengmo_follow::AreaRect,
};
use serde::{Deserialize, Serialize};

// 桌崽贴边快捷定位时的逻辑边距（与原有右下角默认边距保持一致）。
const ANCHOR_MARGIN_X: f64 = 16.0;
const ANCHOR_MARGIN_Y: f64 = 8.0;
// 允许持久化的虚拟桌面物理坐标边界，拦截 Windows 最小化哨兵值（-32000）与损坏数据。
const MIN_VALID_COORD: i32 = -20_000;
const MAX_VALID_COORD: i32 = 32_767;

/// 桌崽在屏幕工作区中的 5 个快捷定位锚点，默认右下角。
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum PetPositionAnchor {
    TopLeft,
    TopRight,
    BottomLeft,
    #[default]
    BottomRight,
    Center,
}

/// 桌崽上次关闭或拖动后的窗口外框左上角坐标（单位：Windows 虚拟桌面物理像素）。
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PetSavedPosition {
    pub x: i32,
    pub y: i32,
}

/// 持久化的桌崽位置配置（默认右下角 + 开启记忆上次关闭位置）。
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PetPositionConfig {
    #[serde(default)]
    pub anchor: PetPositionAnchor,
    #[serde(default = "default_remember_last_position")]
    pub remember_last_position: bool,
    #[serde(default)]
    pub last_position: Option<PetSavedPosition>,
}

fn default_remember_last_position() -> bool {
    true
}

impl Default for PetPositionConfig {
    fn default() -> Self {
        Self {
            anchor: PetPositionAnchor::BottomRight,
            remember_last_position: true,
            last_position: None,
        }
    }
}

/// 单个可用显示器的工作区物理矩形、DPI 缩放因子与主屏标记。
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct MonitorWork {
    pub work: AreaRect,
    pub scale: f64,
    pub is_primary: bool,
}

/// 校验单个物理坐标点是否位于合理的虚拟桌面范围内。
pub(crate) fn is_valid_saved_position(pos: PetSavedPosition) -> bool {
    (MIN_VALID_COORD..=MAX_VALID_COORD).contains(&pos.x)
        && (MIN_VALID_COORD..=MAX_VALID_COORD).contains(&pos.y)
}

/// 规范化显示器缩放因子，拦截非正数与非有限浮点。
fn safe_scale(scale: f64) -> f64 {
    if scale.is_finite() && scale > 0.0 {
        scale
    } else {
        1.0
    }
}

/// 按显示器 DPI 缩放因子计算桌崽透明画布对应的物理像素宽高。
pub(crate) fn pet_physical_size(scale: f64) -> (i32, i32) {
    let s = safe_scale(scale);
    (
        (PET_WIDTH * s).round() as i32,
        (PET_HEIGHT * s).round() as i32,
    )
}

/// 将目标物理坐标钳制在给定工作区内，确保整个桌崽窗口不跑出屏幕外。
pub(crate) fn clamp_pet_in_work(work: AreaRect, pos: (i32, i32), pet: (i32, i32)) -> (i32, i32) {
    let max_x = work.left.max(work.left + work.width - pet.0);
    let max_y = work.top.max(work.top + work.height - pet.1);
    (pos.0.clamp(work.left, max_x), pos.1.clamp(work.top, max_y))
}

/// 根据显示器工作区、缩放因子与目标锚点计算桌崽窗口物理像素坐标。
pub(crate) fn compute_anchor_position(
    work: AreaRect,
    scale: f64,
    anchor: PetPositionAnchor,
) -> (i32, i32) {
    let s = safe_scale(scale);
    let pet = pet_physical_size(s);
    let mx = (ANCHOR_MARGIN_X * s).round() as i32;
    let my = (ANCHOR_MARGIN_Y * s).round() as i32;
    let left_x = work.left + mx;
    let right_x = work.left + work.width - pet.0 - mx;
    let top_y = work.top + my;
    let bottom_y = work.top + work.height - pet.1 - my;
    let raw = match anchor {
        PetPositionAnchor::TopLeft => (left_x, top_y),
        PetPositionAnchor::TopRight => (right_x, top_y),
        PetPositionAnchor::BottomLeft => (left_x, bottom_y),
        PetPositionAnchor::BottomRight => (right_x, bottom_y),
        PetPositionAnchor::Center => (
            work.left + (work.width - pet.0) / 2,
            work.top + (work.height - pet.1) / 2,
        ),
    };
    clamp_pet_in_work(work, raw, pet)
}

/// 计算两个矩形的物理像素交集面积，用于在多屏环境下寻找最匹配显示器。
fn intersection_area(a: AreaRect, b: AreaRect) -> i64 {
    let left = a.left.max(b.left);
    let top = a.top.max(b.top);
    let right = (a.left + a.width).min(b.left + b.width);
    let bottom = (a.top + a.height).min(b.top + b.height);
    if right <= left || bottom <= top {
        return 0;
    }
    i64::from(right - left) * i64::from(bottom - top)
}

/// 选择主显示器；若列表未标注主屏则回退第一块可用显示器。
pub(crate) fn primary_monitor_work(monitors: &[MonitorWork]) -> Option<MonitorWork> {
    monitors
        .iter()
        .copied()
        .find(|item| item.is_primary)
        .or_else(|| monitors.first().copied())
}

/// 为已保存的历史位置匹配当前仍在线的最佳显示器；若原副屏已拔出则回退主屏。
fn match_monitor_for_saved(
    saved: PetSavedPosition,
    monitors: &[MonitorWork],
) -> Option<MonitorWork> {
    if monitors.is_empty() {
        return None;
    }
    // 优先匹配包含桌崽中心点的显示器工作区，保留多屏跨屏摆放体验。
    if let Some(found) = monitors.iter().copied().find(|monitor| {
        let pet = pet_physical_size(monitor.scale);
        let cx = saved.x + pet.0 / 2;
        let cy = saved.y + pet.1 / 2;
        cx >= monitor.work.left
            && cx < monitor.work.left + monitor.work.width
            && cy >= monitor.work.top
            && cy < monitor.work.top + monitor.work.height
    }) {
        return Some(found);
    }
    // 次选与桌崽矩形交集面积最大的在线显示器，覆盖贴近任务栏或屏幕边缘的情形。
    let best_overlap = monitors
        .iter()
        .copied()
        .map(|monitor| {
            let pet = pet_physical_size(monitor.scale);
            let rect = AreaRect {
                left: saved.x,
                top: saved.y,
                width: pet.0,
                height: pet.1,
            };
            (monitor, intersection_area(rect, monitor.work))
        })
        .filter(|(_, area)| *area > 0)
        .max_by_key(|(_, area)| *area)
        .map(|(monitor, _)| monitor);
    best_overlap.or_else(|| primary_monitor_work(monitors))
}

/// 按“记忆上次位置优先 + 越界安全钳位，否则按快捷锚点定位”的规则解析开启坐标。
pub(crate) fn resolve_open_position(
    config: &PetPositionConfig,
    monitors: &[MonitorWork],
) -> Option<(i32, i32)> {
    if config.remember_last_position
        && let Some(saved) = config
            .last_position
            .filter(|pos| is_valid_saved_position(*pos))
        && let Some(target) = match_monitor_for_saved(saved, monitors)
    {
        return Some(clamp_pet_in_work(
            target.work,
            (saved.x, saved.y),
            pet_physical_size(target.scale),
        ));
    }
    let primary = primary_monitor_work(monitors)?;
    Some(compute_anchor_position(
        primary.work,
        primary.scale,
        config.anchor,
    ))
}

#[cfg(test)]
#[path = "pet_position_tests.rs"]
mod tests;
