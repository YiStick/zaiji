//! 三阶段零借用巡检自愈：清理失踪 `MOVESIZEEND` 拖动残留与外部窗口遮挡显隐脱节。

use crate::{
    multi_caption_pin_store::OVERLAYS,
    multi_caption_pin_zorder::{check_occluded, hide_overlay_hwnd},
    multi_window_caption::{is_eligible_owner, is_owner_shown},
};
use std::time::Duration;
use windows_sys::Win32::{
    Foundation::HWND,
    UI::WindowsAndMessaging::{
        GUI_INMOVESIZE, GUITHREADINFO, GetGUIThreadInfo, GetWindowThreadProcessId, IsWindowVisible,
    },
};

/// 判定拖动隐藏态可能已丢失 MOVESIZEEND 的最短保护宽限，避免切窗瞬态误判。
const STALE_DRAG_GRACE: Duration = Duration::from_millis(200);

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

enum StaleAction {
    ClearDragOnly(usize),
    Hide { key: usize, clear_drag: bool },
    Recover { key: usize, clear_drag: bool },
}

/// 三阶段无借用巡检并自愈失踪 MOVESIZEEND、瞬态隐藏及外窗移动遮挡状态，返回需重刷的主窗键值。
pub(crate) fn recover_stale_hidden() -> Vec<usize> {
    let snapshot = OVERLAYS.with(|map| {
        map.try_borrow()
            .ok()
            .map(|m| {
                m.iter()
                    .map(|(&key, e)| {
                        (
                            key,
                            e.owner,
                            e.overlay,
                            e.rect,
                            e.visible,
                            e.drag.in_movesize,
                            e.drag.dragging,
                            e.drag.started_at,
                        )
                    })
                    .collect::<Vec<_>>()
            })
            .unwrap_or_default()
    });
    if snapshot.is_empty() {
        return Vec::new();
    }
    let mut actions = Vec::with_capacity(snapshot.len());
    for (key, owner, overlay, rect, vis, in_ms, dragging, started) in snapshot {
        let clear_drag = (in_ms || dragging)
            && !is_owner_in_movesize(owner)
            && started.is_none_or(|s| s.elapsed() >= STALE_DRAG_GRACE);
        if dragging && !clear_drag {
            continue;
        }
        let valid_rect = rect.right > rect.left && rect.bottom > rect.top;
        let occluded = valid_rect && check_occluded(owner, overlay, &rect);
        // SAFETY: IsWindowVisible 仅只读查询本线程浮层窗口的真实系统可见状态。
        let actually_visible = vis && unsafe { IsWindowVisible(overlay) != 0 };
        let shown = is_owner_shown(owner);
        if actually_visible && (occluded || !shown) {
            actions.push(StaleAction::Hide { key, clear_drag });
        } else if !actually_visible && !occluded && is_eligible_owner(owner) && shown {
            actions.push(StaleAction::Recover { key, clear_drag });
        } else if clear_drag {
            actions.push(StaleAction::ClearDragOnly(key));
        }
    }
    let mut recover = Vec::new();
    let mut to_hide = Vec::new();
    OVERLAYS.with(|map| {
        let Ok(mut map) = map.try_borrow_mut() else {
            return;
        };
        for action in actions {
            match action {
                StaleAction::ClearDragOnly(key) => {
                    if let Some(entry) = map.get_mut(&key) {
                        entry.drag.clear();
                    }
                }
                StaleAction::Hide { key, clear_drag } => {
                    if let Some(entry) = map.get_mut(&key) {
                        if clear_drag {
                            entry.drag.clear();
                        }
                        if !entry.drag.dragging
                            && let Some(overlay) = entry.take_hide()
                        {
                            to_hide.push(overlay);
                        }
                    }
                }
                StaleAction::Recover { key, clear_drag } => {
                    if let Some(entry) = map.get_mut(&key) {
                        if clear_drag {
                            entry.drag.clear();
                        }
                        if !entry.drag.dragging {
                            entry.visible = false;
                            recover.push(key);
                        }
                    }
                }
            }
        }
    });
    for overlay in to_hide {
        hide_overlay_hwnd(overlay);
    }
    recover
}
