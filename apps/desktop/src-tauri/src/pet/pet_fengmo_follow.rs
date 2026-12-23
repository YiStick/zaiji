// 逢魔查题浮窗的纯停靠定位、跟随偏移、展开钳制算法与状态模型（可脱离窗口系统单测）。

// 气泡式查题小窗的紧凑逻辑尺寸与相对桌崽的停靠间距（逻辑像素）。
// 桌崽透明画布宽 544px 两侧各有约 110~120px 展扇留白，负间距使气泡贴近角色边缘。
pub(crate) const POPUP_WIDTH: f64 = 300.0;
pub(crate) const POPUP_HEIGHT_COLLAPSED: f64 = 86.0;
pub(crate) const POPUP_HEIGHT_EXPANDED: f64 = 324.0;
pub(crate) const DOCK_GAP: f64 = -72.0;
// 视为高度无实质变化的逻辑像素阈值，避免亚像素抖动触发重复窗口缩放。
pub(crate) const POPUP_HEIGHT_EPSILON: f64 = 0.5;

/// 将请求逻辑高度钳制在收起态与最大展开态之间；缺失或非有限数值时按展开态回退。
pub(crate) fn clamp_popup_height(expanded: bool, height: Option<f64>) -> f64 {
    match height {
        Some(value) if value.is_finite() => {
            value.clamp(POPUP_HEIGHT_COLLAPSED, POPUP_HEIGHT_EXPANDED)
        }
        _ => {
            if expanded {
                POPUP_HEIGHT_EXPANDED
            } else {
                POPUP_HEIGHT_COLLAPSED
            }
        }
    }
}

/// 按显示器缩放因子计算浮窗物理像素尺寸：高度向上取整，防止 125%/175% DPI 截断引发 1px 虚滚动条。
pub(crate) fn popup_physical_size(height: f64, scale: f64) -> (i32, i32) {
    let safe_scale = scale.max(1.0);
    (
        (POPUP_WIDTH * safe_scale).round() as i32,
        (height * safe_scale).ceil() as i32,
    )
}

/// 虚拟桌面中的物理像素矩形，支持负坐标副屏与高 DPI 工作区。
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct AreaRect {
    // 相对虚拟桌面的左上角物理坐标与非负宽高。
    pub left: i32,
    pub top: i32,
    pub width: i32,
    pub height: i32,
}

/// 逢魔浮窗的跟随开关、展开态、动态高度、用户手调偏移与程序定位回声过滤状态。
#[derive(Clone, Debug, PartialEq)]
pub(crate) struct FengmoFollowState {
    // 是否实时跟随桌崽移动；默认开启。
    pub follow_pet: bool,
    // 当前是否处于检索结果展开态（具体高度由 `popup_height` 在 86~324px 间动态拟合）。
    pub expanded: bool,
    // 当前浮窗目标逻辑像素高度（钳制在收起态与最大展开态之间），供跟随停靠与越界计算复用。
    pub popup_height: f64,
    // 用户在跟随态下手动拖动浮窗后相对桌崽左上角的物理偏移。
    pub custom_offset: Option<(i32, i32)>,
    // 最近一次由程序设置的物理坐标，用于忽略自身触发的 Moved 事件。
    pub last_programmatic_pos: Option<(i32, i32)>,
}

impl Default for FengmoFollowState {
    fn default() -> Self {
        Self {
            follow_pet: true,
            expanded: false,
            popup_height: POPUP_HEIGHT_COLLAPSED,
            custom_offset: None,
            last_programmatic_pos: None,
        }
    }
}

impl FengmoFollowState {
    /// 返回当前记录并钳制后的浮窗逻辑像素高度。
    pub(crate) fn popup_height(&self) -> f64 {
        clamp_popup_height(self.expanded, Some(self.popup_height))
    }

    /// 更新展开态与动态目标高度；若展开态与高度变化均低于阈值则返回 None 以跳过重复缩放。
    pub(crate) fn update_layout(&mut self, expanded: bool, height: Option<f64>) -> Option<f64> {
        let target_height = clamp_popup_height(expanded, height);
        let unchanged = self.expanded == expanded
            && (self.popup_height - target_height).abs() < POPUP_HEIGHT_EPSILON;
        if unchanged {
            return None;
        }
        self.expanded = expanded;
        self.popup_height = target_height;
        Some(target_height)
    }

    /// 切换跟随桌崽状态；重新开启跟随时清零手调偏移以便立即吸附回桌崽旁。
    pub(crate) fn set_follow(&mut self, follow: bool) -> bool {
        self.follow_pet = follow;
        if follow {
            self.custom_offset = None;
        }
        self.follow_pet
    }

    /// 处理浮窗 `Moved` 事件：忽略程序定位回声，在跟随态下记忆用户手调相对偏移。
    pub(crate) fn record_user_move(&mut self, popup_pos: (i32, i32), pet_pos: Option<(i32, i32)>) {
        if self.last_programmatic_pos == Some(popup_pos) {
            return;
        }
        self.last_programmatic_pos = None;
        if self.follow_pet
            && let Some((pet_x, pet_y)) = pet_pos
        {
            self.custom_offset = Some((popup_pos.0 - pet_x, popup_pos.1 - pet_y));
        }
    }
}

/// 将给定物理坐标钳制在显示器工作区内，避免浮窗越出屏幕或遮挡任务栏。
fn clamp_inside_work(work: AreaRect, pos: (i32, i32), popup: (i32, i32)) -> (i32, i32) {
    let max_x = work.left.max(work.left + work.width - popup.0);
    let max_y = work.top.max(work.top + work.height - popup.1);
    (pos.0.clamp(work.left, max_x), pos.1.clamp(work.top, max_y))
}

/// 根据目标工作区与桌崽矩形计算默认停靠物理坐标：优先靠桌崽左侧，越界翻右侧，
/// 两侧均放不下或未开桌崽时在工作区内居中钳制。
pub(crate) fn dock_position(
    work: AreaRect,
    pet: Option<AreaRect>,
    popup: (i32, i32),
    gap: i32,
) -> (i32, i32) {
    let (pw, ph) = popup;
    let work_right = work.left + work.width;
    let work_bottom = work.top + work.height;
    let max_x = work.left.max(work_right - pw);
    let max_y = work.top.max(work_bottom - ph);
    let centered_x = (work.left + (work.width - pw) / 2).clamp(work.left, max_x);
    let centered_y = (work.top + (work.height - ph) / 2).clamp(work.top, max_y);
    let Some(pet) = pet else {
        return (centered_x, centered_y);
    };
    let left_x = pet.left - gap - pw;
    let right_x = pet.left + pet.width + gap;
    // 优先停靠桌崽左侧；左侧越界时尝试右侧；双侧均受限时居中钳制在工作区内。
    let x = if left_x >= work.left {
        left_x.clamp(work.left, max_x)
    } else if right_x + pw <= work_right {
        right_x.clamp(work.left, max_x)
    } else {
        centered_x
    };
    let y = (pet.top + (pet.height - ph) / 2).clamp(work.top, max_y);
    (x, y)
}

/// 计算跟随桌崽时的目标物理坐标：存在用户手调偏移时按偏移跟随并钳制，否则走智能停靠。
pub(crate) fn follow_position(
    work: AreaRect,
    pet: Option<AreaRect>,
    popup: (i32, i32),
    gap: i32,
    custom_offset: Option<(i32, i32)>,
) -> (i32, i32) {
    if let (Some(pet_rect), Some((dx, dy))) = (pet, custom_offset) {
        return clamp_inside_work(work, (pet_rect.left + dx, pet_rect.top + dy), popup);
    }
    dock_position(work, pet, popup, gap)
}

/// 展开或收起改变高度时保持当前 `x` 与顶部 `y` 稳定，仅在贴底越界时向上钳制进工作区。
pub(crate) fn resize_anchored_position(
    work: AreaRect,
    current_pos: (i32, i32),
    new_popup: (i32, i32),
) -> (i32, i32) {
    let work_bottom = work.top + work.height;
    let max_y = work.top.max(work_bottom - new_popup.1);
    let y = if current_pos.1 + new_popup.1 > work_bottom {
        max_y
    } else {
        current_pos.1
    };
    (current_pos.0, y)
}

#[cfg(test)]
#[path = "pet_fengmo_follow_tests.rs"]
mod tests;
