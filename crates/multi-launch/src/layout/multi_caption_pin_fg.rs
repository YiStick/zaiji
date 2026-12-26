//! 全局前景窗口切换后的三阶段（快照 -> 无借用 Win32 查询 -> 短借用回写）图钉浮层显隐与墨色刷新。

use crate::{
    multi_caption_pin_store::OVERLAYS,
    multi_caption_pin_theme::{TitlebarTone, detect_titlebar_tone},
    multi_caption_pin_zorder::{
        check_occluded, commit_paint, hide_overlay_hwnd, is_topmost, sync_z_order,
    },
    multi_window_caption::{is_eligible_owner, is_owner_shown},
};
use windows_sys::Win32::UI::WindowsAndMessaging::GetForegroundWindow;

enum ForegroundDecision {
    Hide(usize),
    Show {
        key: usize,
        active: bool,
        tone: TitlebarTone,
        pinned: bool,
    },
}

/// 全局前景窗口切换后，按“快照 -> 零借用 Win32 查询 -> 短借用写回”三阶段同步显隐与墨色。
pub(crate) fn on_foreground_changed() {
    // SAFETY: GetForegroundWindow 仅只读获取当前前台窗口句柄。
    let fg = unsafe { GetForegroundWindow() };
    let snapshot = OVERLAYS.with(|map| {
        map.try_borrow()
            .ok()
            .map(|m| {
                m.iter()
                    .filter(|(_, entry)| !entry.drag.dragging)
                    .map(|(&key, entry)| (key, entry.owner, entry.overlay, entry.rect))
                    .collect::<Vec<_>>()
            })
            .unwrap_or_default()
    });
    if snapshot.is_empty() {
        return;
    }
    let mut decisions = Vec::with_capacity(snapshot.len());
    for (key, owner, overlay, rect) in snapshot {
        let valid_rect = rect.right > rect.left && rect.bottom > rect.top;
        let should_show = valid_rect
            && is_eligible_owner(owner)
            && is_owner_shown(owner)
            && !check_occluded(owner, overlay, &rect);
        if !should_show {
            decisions.push(ForegroundDecision::Hide(key));
        } else {
            let active = fg == owner || fg == overlay;
            decisions.push(ForegroundDecision::Show {
                key,
                active,
                tone: detect_titlebar_tone(owner, active),
                pinned: is_topmost(owner),
            });
        }
    }
    let mut to_hide = Vec::new();
    let mut updates = Vec::new();
    OVERLAYS.with(|map| {
        let Ok(mut map) = map.try_borrow_mut() else {
            return;
        };
        for decision in decisions {
            match decision {
                ForegroundDecision::Hide(key) => {
                    if let Some(entry) = map.get_mut(&key)
                        && !entry.drag.dragging
                        && let Some(overlay) = entry.take_hide()
                    {
                        to_hide.push(overlay);
                    }
                }
                ForegroundDecision::Show {
                    key,
                    active,
                    tone,
                    pinned,
                } => {
                    if let Some(entry) = map.get_mut(&key)
                        && !entry.drag.dragging
                    {
                        entry.active = active;
                        entry.tone = tone;
                        entry.pinned = pinned;
                        let need_show = !entry.visible;
                        entry.visible = true;
                        updates.push((
                            entry.owner,
                            entry.overlay,
                            entry.prepare_paint(),
                            need_show,
                        ));
                    }
                }
            }
        }
    });
    for overlay in to_hide {
        hide_overlay_hwnd(overlay);
    }
    for (owner, overlay, paint, need_show) in updates {
        commit_paint(paint, need_show.then_some((owner, overlay)));
        if !need_show {
            sync_z_order(owner, overlay, false);
        }
    }
}
