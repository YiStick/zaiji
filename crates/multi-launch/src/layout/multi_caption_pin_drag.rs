// 维护自绘标题栏图钉浮层的移动/缩放周期判定与实际位移隐藏（零阻塞借用防重入）。
use crate::{multi_caption_pin_store::OVERLAYS, multi_caption_pin_zorder::hide_overlay_hwnd};
use std::time::Instant;
use windows_sys::Win32::{
    Foundation::{HWND, RECT},
    UI::WindowsAndMessaging::GetWindowRect,
};

#[path = "multi_caption_pin_recover.rs"]
mod recover;
pub(crate) use recover::recover_stale_hidden;

/// 跟踪主窗移动/缩放周期与实际拖动隐藏状态，区分“单击标题栏”与“实际位移拖动”。
#[derive(Default)]
pub(crate) struct DragState {
    pub(crate) in_movesize: bool,
    pub(crate) origin: Option<RECT>,
    pub(crate) dragging: bool,
    pub(crate) started_at: Option<Instant>,
}

impl DragState {
    pub(crate) fn set_dragging(&mut self, dragging: bool) {
        self.dragging = dragging;
        self.in_movesize = dragging;
        self.started_at = dragging.then(Instant::now);
        if !dragging {
            self.origin = None;
        }
    }

    pub(crate) fn clear(&mut self) {
        self.in_movesize = false;
        self.origin = None;
        self.dragging = false;
        self.started_at = None;
    }
}

fn read_owner_rect(owner: HWND) -> Option<RECT> {
    let mut rect = RECT::default();
    // SAFETY: GetWindowRect 仅只读查询主窗边界，rect 缓冲在本次调用期间有效。
    (unsafe { GetWindowRect(owner, &mut rect) != 0 }).then_some(rect)
}

/// 主窗收到 MOVESIZESTART 时仅记录起始外框而不立即隐藏，避免单击/连点标题栏引发图钉闪烁。
pub(crate) fn on_movesize_start(owner: HWND) {
    let origin = read_owner_rect(owner);
    OVERLAYS.with(|map| {
        if let Ok(mut map) = map.try_borrow_mut()
            && let Some(entry) = map.get_mut(&(owner as usize))
        {
            entry.drag.in_movesize = true;
            entry.drag.origin = origin;
        }
    });
}

/// 主窗位置变化时先快照脱离借用再读取实时窗口矩形，产生实际位移后隐藏浮层并返回真。
pub(crate) fn on_owner_location_change(owner: HWND) -> bool {
    let key = owner as usize;
    let drag_snap = OVERLAYS.with(|map| {
        map.try_borrow().ok().and_then(|m| {
            m.get(&key)
                .map(|e| (e.drag.dragging, e.drag.in_movesize, e.drag.origin))
        })
    });
    let Some((dragging, in_movesize, origin)) = drag_snap else {
        return false;
    };
    let should_hide = if dragging {
        true
    } else if !in_movesize {
        false
    } else {
        match (origin, read_owner_rect(owner)) {
            (Some(orig), Some(curr)) => {
                curr.left != orig.left
                    || curr.top != orig.top
                    || curr.right != orig.right
                    || curr.bottom != orig.bottom
            }
            _ => true,
        }
    };
    if should_hide {
        on_drag_start(owner);
    }
    should_hide
}

/// 隐藏指定主窗对应的自绘浮层，供最小化、拖动开始或不可见态共用。
pub(crate) fn hide_for_owner(owner: HWND, mark_dragging: Option<bool>) {
    let to_hide = OVERLAYS.with(|map| {
        let mut map = map.try_borrow_mut().ok()?;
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

pub(crate) fn on_drag_start(owner: HWND) {
    hide_for_owner(owner, Some(true));
}

pub(crate) fn on_drag_end(owner: HWND) {
    OVERLAYS.with(|map| {
        if let Ok(mut map) = map.try_borrow_mut()
            && let Some(entry) = map.get_mut(&(owner as usize))
        {
            entry.drag.clear();
        }
    });
}

pub(crate) fn on_minimize(owner: HWND) {
    hide_for_owner(owner, Some(false));
}

pub(crate) fn on_cloaked(owner: HWND) {
    hide_for_owner(owner, None);
}
