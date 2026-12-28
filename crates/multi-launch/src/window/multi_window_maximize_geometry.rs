//! 最大化铺满工作区计算、常规态快照判定与窗口缩放/最小化状态机（纯规则，无系统副作用）。

use crate::{multi_layout_math::valid_size, multi_window_bounds::WindowBounds};
use windows_sys::Win32::{
    Foundation::RECT,
    UI::WindowsAndMessaging::{
        EVENT_OBJECT_LOCATIONCHANGE, EVENT_OBJECT_SHOW, EVENT_OBJECT_UNCLOAKED,
        EVENT_SYSTEM_MINIMIZEEND, EVENT_SYSTEM_MINIMIZESTART, EVENT_SYSTEM_MOVESIZEEND,
        EVENT_SYSTEM_MOVESIZESTART,
    },
};

// 容许 DWM 在不同缩放下产生最多 2 像素的可见边界舍入差，避免无意义重排。
const MAXIMIZE_EDGE_TOLERANCE_PX: i32 = 2;
// 单个方向不可见外框边距的合理上限（物理像素），防止异常矩形导致坐标溢出。
const MAX_INVISIBLE_PAD_PX: i32 = 64;

/// 常规窗口态下核实过的物理客户区宽高与可见左上角坐标。
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct NormalSnapshot {
    /// 物理客户区宽度与高度（不含标题栏和边框）。
    pub(crate) client_width: i32,
    pub(crate) client_height: i32,
    /// 可见外框（DWMWA_EXTENDED_FRAME_BOUNDS）左上角物理坐标。
    pub(crate) visible_left: i32,
    pub(crate) visible_top: i32,
}

impl NormalSnapshot {
    /// 从同一次物理边界测量构造快照；客户区尺寸非法时返回空。
    pub fn from_bounds(measured: &WindowBounds) -> Option<Self> {
        let (client_width, client_height) = measured.client_size();
        if !valid_size(client_width, client_height) {
            return None;
        }
        Some(Self {
            client_width,
            client_height,
            visible_left: measured.visible.left,
            visible_top: measured.visible.top,
        })
    }
}

/// 主窗最大化、自愈核验、还原及拖动结束触发的后台协调动作。
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ZoomAction {
    /// 主窗进入最大化态（或从最小化/拖动落位恢复到最大化态），需检查并铺满工作区。
    Maximized,
    /// 主窗已处于最大化态时收到位置或显示事件，快速核验是否仍铺满工作区并按需有界自愈。
    CheckMaximized,
    /// 主窗退出最大化态；参数为真时恢复放大前位置，为假表示鼠标拖下标题栏撕裂还原。
    Restored(bool),
    /// 常规态用户拖动或缩放结束，更新常规态几何快照。
    RecordNormal,
}

/// 单个受管主窗的缩放、最小化与拖动状态机，隔离最小化瞬态与鼠标拖下撕裂还原。
#[derive(Clone, Copy, Debug)]
pub struct ZoomTracker {
    /// 最近一次非最小化态的最大化标记；最小化期间保持原值，防止最小化误触发还原。
    zoomed: bool,
    /// 上一次观察到的最小化状态，用于识别从最小化恢复回最大化态。
    iconic: bool,
    /// 是否正处于用户鼠标拖动/缩放期间，以及期间是否发生了从最大化撕裂还原。
    in_movesize: bool,
    unmaximized_in_movesize: bool,
}

impl ZoomTracker {
    /// 按主窗初始显示态构造状态机。
    pub fn new(iconic: bool, zoomed: bool) -> Self {
        Self {
            zoomed,
            iconic,
            in_movesize: false,
            unmaximized_in_movesize: false,
        }
    }

    /// 消费一次窗口事件及当前实时状态，返回是否发生缩放态变化及需派发的后台动作。
    pub fn step(
        &mut self,
        event: u32,
        is_owner: bool,
        now_iconic: bool,
        now_zoomed: bool,
    ) -> (bool, Option<ZoomAction>) {
        let was_iconic = self.iconic;
        // MINIMIZESTART 到达时 IsIconic 可能尚未翻转，强制记为最小化态避免后续还原漏检。
        let effective_iconic = now_iconic || (is_owner && event == EVENT_SYSTEM_MINIMIZESTART);
        self.iconic = effective_iconic;
        if is_owner && event == EVENT_SYSTEM_MOVESIZESTART {
            self.in_movesize = true;
            self.unmaximized_in_movesize = false;
        }
        let mut action = None;
        let mut zoom_changed = false;
        if !effective_iconic {
            if self.zoomed != now_zoomed {
                zoom_changed = true;
                self.zoomed = now_zoomed;
                if now_zoomed {
                    self.unmaximized_in_movesize = false;
                    action = Some(ZoomAction::Maximized);
                } else if self.in_movesize {
                    self.unmaximized_in_movesize = true;
                } else {
                    action = Some(ZoomAction::Restored(true));
                }
            } else if now_zoomed
                && (was_iconic
                    || (is_owner
                        && matches!(event, EVENT_SYSTEM_MINIMIZEEND | EVENT_SYSTEM_MOVESIZEEND)))
            {
                zoom_changed = true;
                action = Some(ZoomAction::Maximized);
            } else if self.zoomed
                && now_zoomed
                && is_owner
                && matches!(
                    event,
                    EVENT_OBJECT_LOCATIONCHANGE
                        | EVENT_OBJECT_SHOW
                        | EVENT_OBJECT_UNCLOAKED
                        | EVENT_SYSTEM_MINIMIZEEND
                )
            {
                action = Some(ZoomAction::CheckMaximized);
            }
        }
        if is_owner && event == EVENT_SYSTEM_MOVESIZEEND {
            let tear_off = self.unmaximized_in_movesize;
            self.in_movesize = false;
            self.unmaximized_in_movesize = false;
            if !effective_iconic && !now_zoomed {
                action = Some(if tear_off {
                    ZoomAction::Restored(false)
                } else {
                    ZoomAction::RecordNormal
                });
            }
        }
        (zoom_changed, action)
    }
}

/// 根据最大化态当前实测边界与显示器工作区，计算铺满工作区所需的目标外框；已铺满时返回空。
pub fn maximized_outer_rect(actual: &WindowBounds, work: RECT) -> Option<RECT> {
    if work.right <= work.left || work.bottom <= work.top {
        return None;
    }
    let tol = i64::from(MAXIMIZE_EDGE_TOLERANCE_PX);
    let aligned = (i64::from(actual.visible.left) - i64::from(work.left)).abs() <= tol
        && (i64::from(actual.visible.top) - i64::from(work.top)).abs() <= tol
        && (i64::from(actual.visible.right) - i64::from(work.right)).abs() <= tol
        && (i64::from(actual.visible.bottom) - i64::from(work.bottom)).abs() <= tol;
    if aligned {
        return None;
    }
    // 按当前实测的不可见阴影边距在 i64 域反推满工作区外框，杜绝极端窗口坐标减法溢出。
    let max_pad = i64::from(MAX_INVISIBLE_PAD_PX);
    let pad = |hi: i32, lo: i32| (i64::from(hi) - i64::from(lo)).clamp(0, max_pad) as i32;
    let left_pad = pad(actual.visible.left, actual.outer.left);
    let top_pad = pad(actual.visible.top, actual.outer.top);
    let right_pad = pad(actual.outer.right, actual.visible.right);
    let bottom_pad = pad(actual.outer.bottom, actual.visible.bottom);
    let target = RECT {
        left: work.left.checked_sub(left_pad)?,
        top: work.top.checked_sub(top_pad)?,
        right: work.right.checked_add(right_pad)?,
        bottom: work.bottom.checked_add(bottom_pad)?,
    };
    let same_outer = target.left == actual.outer.left
        && target.top == actual.outer.top
        && target.right == actual.outer.right
        && target.bottom == actual.outer.bottom;
    (target.right > target.left && target.bottom > target.top && !same_outer).then_some(target)
}

/// 判断还原后的实际边界是否偏离最大化前保存的客户区或可见位置。
pub fn needs_restore(actual: &WindowBounds, target: &NormalSnapshot, keep_position: bool) -> bool {
    actual.client_size() != (target.client_width, target.client_height)
        || (keep_position
            && (actual.visible.left != target.visible_left
                || actual.visible.top != target.visible_top))
}
