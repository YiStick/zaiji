// 维护自绘标题栏图钉浮层的移动/缩放周期判定、实际位移隐藏与失踪 MOVESIZEEND 自愈。
use crate::{
    multi_caption_pin_store::OVERLAYS,
    multi_caption_pin_zorder::{check_occluded, hide_overlay_hwnd},
    multi_window_caption::{is_eligible_owner, is_owner_shown},
};
use std::time::{Duration, Instant};
use windows_sys::Win32::{
    Foundation::{HWND, RECT},
    UI::WindowsAndMessaging::{
        GUI_INMOVESIZE, GUITHREADINFO, GetGUIThreadInfo, GetWindowRect, GetWindowThreadProcessId,
        IsWindowVisible,
    },
};

/// 判定拖动隐藏态可能已丢失 MOVESIZEEND 的最短保护宽限，避免切窗瞬态误判。
const STALE_DRAG_GRACE: Duration = Duration::from_millis(200);

/// 跟踪主窗移动/缩放周期与实际拖动隐藏状态，区分“单击标题栏”与“实际位移拖动”。
#[derive(Default)]
pub(crate) struct DragState {
    /// 主窗是否处于 MOVESIZESTART .. MOVESIZEEND 模态周期内。
    pub(crate) in_movesize: bool,
    /// 进入移动/缩放周期时的主窗外框快照，仅产生实际位移后才隐藏浮层。
    pub(crate) origin: Option<RECT>,
    /// 主窗是否已因真实拖动/缩放而隐藏浮层。
    pub(crate) dragging: bool,
    /// 最近一次置入拖动隐藏态的单调时间点，供失踪 MOVESIZEEND 自愈校验使用。
    pub(crate) started_at: Option<Instant>,
}

impl DragState {
    /// 设置或清除拖动隐藏态并同步更新起始时间与外框快照。
    pub(crate) fn set_dragging(&mut self, dragging: bool) {
        self.dragging = dragging;
        self.in_movesize = dragging;
        self.started_at = dragging.then(Instant::now);
        if !dragging {
            self.origin = None;
        }
    }

    /// 退出移动/缩放周期，清空全部拖动隐藏标记。
    pub(crate) fn clear(&mut self) {
        self.in_movesize = false;
        self.origin = None;
        self.dragging = false;
        self.started_at = None;
    }
}

/// 只读读取主窗当前外框矩形，用于判定 MOVESIZESTART 后是否真正发生了位移或缩放。
fn read_owner_rect(owner: HWND) -> Option<RECT> {
    let mut rect = RECT::default();
    // SAFETY: GetWindowRect 仅只读查询主窗边界，rect 缓冲在本次调用期间有效。
    (unsafe { GetWindowRect(owner, &mut rect) != 0 }).then_some(rect)
}

/// 通过 GetGUIThreadInfo 只读核实主窗线程是否仍在移动/缩放模态循环中（不阻塞目标线程）。
fn is_owner_in_movesize(owner: HWND) -> bool {
    // SAFETY: GetWindowThreadProcessId 与 GetGUIThreadInfo 均为只读内核查询，无跨线程阻塞。
    unsafe {
        let tid = GetWindowThreadProcessId(owner, std::ptr::null_mut());
        if tid == 0 {
            return false;
        }
        let mut info = GUITHREADINFO {
            cbSize: std::mem::size_of::<GUITHREADINFO>() as u32,
            ..Default::default()
        };
        GetGUIThreadInfo(tid, &mut info) != 0 && (info.flags & GUI_INMOVESIZE) != 0
    }
}

/// 主窗收到 MOVESIZESTART 时仅记录起始外框而不立即隐藏，避免单击/连点标题栏引发图钉闪烁。
pub(crate) fn on_movesize_start(owner: HWND) {
    let origin = read_owner_rect(owner);
    OVERLAYS.with(|map| {
        if let Some(entry) = map.borrow_mut().get_mut(&(owner as usize)) {
            entry.drag.in_movesize = true;
            entry.drag.origin = origin;
        }
    });
}

/// 主窗位置变化时检查是否正处于移动/缩放周期且产生了实际位移；若是则隐藏浮层并返回真。
pub(crate) fn on_owner_location_change(owner: HWND) -> bool {
    let key = owner as usize;
    let should_hide = OVERLAYS.with(|map| {
        let map = map.borrow();
        let Some(entry) = map.get(&key) else {
            return false;
        };
        if entry.drag.dragging {
            return true;
        }
        if !entry.drag.in_movesize {
            return false;
        }
        match (entry.drag.origin, read_owner_rect(owner)) {
            (Some(origin), Some(curr)) => {
                curr.left != origin.left
                    || curr.top != origin.top
                    || curr.right != origin.right
                    || curr.bottom != origin.bottom
            }
            _ => true,
        }
    });
    if should_hide {
        on_drag_start(owner);
    }
    should_hide
}

/// 隐藏指定主窗对应的自绘浮层，供最小化、拖动开始或不可见态共用。
pub(crate) fn hide_for_owner(owner: HWND, mark_dragging: Option<bool>) {
    let to_hide = OVERLAYS.with(|map| {
        let mut map = map.borrow_mut();
        let entry = map.get_mut(&(owner as usize))?;
        if let Some(dragging) = mark_dragging {
            entry.drag.set_dragging(dragging);
        }
        entry.take_hide()
    });
    if let Some(overlay) = to_hide {
        hide_overlay_hwnd(overlay);
    }
}

/// 主窗开始拖动或缩放时立即隐藏浮层，实现零拖动滞后与零重影。
pub(crate) fn on_drag_start(owner: HWND) {
    hide_for_owner(owner, Some(true));
}

/// 主窗结束拖动或缩放时解除拖动隐藏标记，供紧随其后的对齐立即重定位并显示。
pub(crate) fn on_drag_end(owner: HWND) {
    OVERLAYS.with(|map| {
        if let Some(entry) = map.borrow_mut().get_mut(&(owner as usize)) {
            entry.drag.clear();
        }
    });
}

/// 主窗开始最小化时立即隐藏浮层并复位拖动标记。
pub(crate) fn on_minimize(owner: HWND) {
    hide_for_owner(owner, Some(false));
}

/// 主窗被 DWM 遮蔽（如切换虚拟桌面）时立即隐藏浮层，避免工具浮窗跨桌面残留。
pub(crate) fn on_cloaked(owner: HWND) {
    hide_for_owner(owner, None);
}

/// 巡检并自愈失踪 MOVESIZEEND、瞬态隐藏及外窗移动遮挡状态，返回需重刷的主窗键值。
pub(crate) fn recover_stale_hidden() -> Vec<usize> {
    let mut recover = Vec::new();
    let mut to_hide = Vec::new();
    OVERLAYS.with(|map| {
        for (&key, entry) in map.borrow_mut().iter_mut() {
            if (entry.drag.in_movesize || entry.drag.dragging) && !is_owner_in_movesize(entry.owner)
            {
                let expired = entry
                    .drag
                    .started_at
                    .is_none_or(|started| started.elapsed() >= STALE_DRAG_GRACE);
                if expired {
                    entry.drag.clear();
                }
            }
            if entry.drag.dragging {
                continue;
            }
            let valid_rect =
                entry.rect.right > entry.rect.left && entry.rect.bottom > entry.rect.top;
            let occluded = valid_rect && check_occluded(entry.owner, entry.overlay, &entry.rect);
            // 同步核对系统真实可见性，防止内部 visible 标志与系统状态脱节导致图钉静默丢失。
            // SAFETY: IsWindowVisible 仅只读查询本线程浮层窗口的真实系统可见状态。
            let actually_visible = entry.visible && unsafe { IsWindowVisible(entry.overlay) != 0 };
            if actually_visible && (occluded || !is_owner_shown(entry.owner)) {
                if let Some(overlay) = entry.take_hide() {
                    to_hide.push(overlay);
                }
            } else if !actually_visible
                && !occluded
                && is_eligible_owner(entry.owner)
                && is_owner_shown(entry.owner)
            {
                entry.visible = false;
                recover.push(key);
            }
        }
    });
    for overlay in to_hide {
        hide_overlay_hwnd(overlay);
    }
    recover
}
