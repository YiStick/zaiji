// 协调受管主窗与 ZaijiCaptionPin 浮层的几何同步、拖动隐藏、前景刷新及退出恢复（零阻塞借用防重入）。
use crate::{
    multi_caption_pin_proc::create_overlay_window,
    multi_caption_pin_rect::overlay_rect,
    multi_caption_pin_store::{OVERLAYS, PinOverlay},
    multi_caption_pin_theme::detect_titlebar_tone,
    multi_caption_pin_zorder::{
        check_occluded, commit_paint, destroy_and_restore, hide_overlay_hwnd, is_topmost,
        sync_z_order,
    },
    multi_caption_pure_pins as pure_pins,
    multi_window_caption::{
        AlignOutcome, find_visible_game_pins, is_cloaked, is_eligible_owner, query_owner_geometry,
    },
};
use windows_sys::Win32::{
    Foundation::HWND,
    UI::{
        HiDpi::GetDpiForWindow,
        WindowsAndMessaging::{
            DestroyWindow, GetForegroundWindow, IsIconic, IsWindowVisible, SW_HIDE, ShowWindowAsync,
        },
    },
};

#[path = "multi_caption_pin_drag.rs"]
mod drag;
#[path = "multi_caption_pin_fg.rs"]
mod fg;

#[cfg(all(test, feature = "win32-desktop-tests"))]
pub(crate) use drag::on_drag_start;
pub(crate) use drag::{
    DragState, hide_for_owner, on_cloaked, on_drag_end, on_minimize, on_movesize_start,
    on_owner_location_change, recover_stale_hidden,
};
pub(crate) use fg::on_foreground_changed;

/// 同步受管主窗的自绘分层图钉：校验边界、隐藏原游戏 Win32Window0title、更新位图与 Z 序。
pub(crate) fn sync_owner(owner: HWND, pid: u32) -> Result<AlignOutcome, String> {
    if !is_eligible_owner(owner) {
        hide_for_owner(owner, None);
        return Ok(pure_pins::handle_ineligible(owner, pid));
    }
    // SAFETY: IsIconic、IsWindowVisible 均为只读窗口状态查询，句柄失效时返回零。
    let (iconic, visible) = unsafe { (IsIconic(owner) != 0, IsWindowVisible(owner) != 0) };
    if iconic {
        hide_for_owner(owner, Some(false));
        return Ok(AlignOutcome::Minimized);
    }
    if !visible || is_cloaked(owner) {
        hide_for_owner(owner, None);
        return Ok(AlignOutcome::Pending);
    }
    let key = owner as usize;
    let is_dragging = OVERLAYS.with(|map| {
        map.try_borrow()
            .ok()
            .and_then(|m| m.get(&key).map(|e| e.drag.dragging))
            .unwrap_or(false)
    });
    if is_dragging {
        return Ok(AlignOutcome::Aligned);
    }
    let Some(target) = query_owner_geometry(owner).and_then(|g| {
        overlay_rect(
            &g.outer,
            g.visible.as_ref(),
            g.buttons.as_ref(),
            g.minimize.as_ref(),
        )
    }) else {
        hide_for_owner(owner, None);
        return Ok(AlignOutcome::Pending);
    };
    let need_create = OVERLAYS.with(|map| map.try_borrow().is_ok_and(|m| !m.contains_key(&key)));
    if need_create {
        let hwnd = create_overlay_window(owner)?;
        let (inserted, replaced) = OVERLAYS.with(|map| match map.try_borrow_mut() {
            Ok(mut m) => {
                let old = m
                    .insert(key, PinOverlay::new(owner, hwnd))
                    .map(|mut prev| prev.take_cleanup());
                (true, old)
            }
            Err(_) => (false, None),
        });
        if !inserted {
            // SAFETY: OVERLAYS 处于重入借用，立即销毁刚创建的本线程浮层窗口以杜绝顶层 HWND 泄漏。
            unsafe { DestroyWindow(hwnd) };
            return Ok(AlignOutcome::Pending);
        }
        if let Some((old_owner, old_overlay, old_pins)) = replaced {
            destroy_and_restore(old_owner, old_overlay, old_pins);
        }
        #[cfg(test)]
        #[cfg(feature = "win32-desktop-tests")]
        crate::multi_caption_pin_store::record_test_overlay(key, Some(hwnd as usize));
    }
    let Some(overlay_hwnd) = OVERLAYS.with(|map| {
        map.try_borrow()
            .ok()
            .and_then(|m| m.get(&key).map(|e| e.overlay))
    }) else {
        return Ok(AlignOutcome::Pending);
    };
    let visible_pins = find_visible_game_pins(owner, pid);
    let hid_any = !visible_pins.is_empty();
    // SAFETY: GetDpiForWindow 与 GetForegroundWindow 仅只读查询窗口 DPI 与前景句柄。
    let (dpi, fg) = unsafe { (GetDpiForWindow(owner).max(96), GetForegroundWindow()) };
    let active = fg == owner || fg == overlay_hwnd;
    let pinned = is_topmost(owner);
    let tone = detect_titlebar_tone(owner, active);
    let occluded = check_occluded(owner, overlay_hwnd, &target);
    let (paint, need_show, to_hide) = OVERLAYS.with(|map| {
        let Ok(mut map) = map.try_borrow_mut() else {
            return (None, false, None);
        };
        let Some(entry) = map.get_mut(&key) else {
            return (None, false, None);
        };
        pure_pins::record_all(owner, &visible_pins, entry);
        entry.rect = target;
        entry.dpi = dpi;
        entry.active = active;
        entry.pinned = pinned;
        entry.tone = tone;
        if occluded {
            return (None, false, entry.take_hide());
        }
        let paint = entry.prepare_paint();
        let show = !entry.visible;
        entry.visible = true;
        (paint, show, None)
    });
    for pin in visible_pins {
        // SAFETY: pin 已由 find_visible_game_pins 核对进程、属主与精确类名。
        unsafe { ShowWindowAsync(pin, SW_HIDE) };
    }
    if let Some(hidden) = to_hide {
        hide_overlay_hwnd(hidden);
    } else if !occluded {
        commit_paint(paint, need_show.then_some((owner, overlay_hwnd)));
        if !need_show {
            sync_z_order(owner, overlay_hwnd, false);
        }
    }
    Ok(if hid_any {
        AlignOutcome::Moved
    } else {
        AlignOutcome::Aligned
    })
}

/// 销毁指定主窗的浮层并恢复其已隐藏的原游戏图钉；在 Watch::drop 或取消跟踪时调用。
pub(crate) fn remove_owner(owner: HWND) {
    let key = owner as usize;
    let cleanup = OVERLAYS.with(|m| {
        m.try_borrow_mut()
            .ok()
            .and_then(|mut map| map.remove(&key).map(|mut e| e.take_cleanup()))
    });
    #[cfg(test)]
    #[cfg(feature = "win32-desktop-tests")]
    crate::multi_caption_pin_store::record_test_overlay(key, None);
    if let Some((owner_hwnd, overlay, pins)) = cleanup {
        destroy_and_restore(owner_hwnd, overlay, pins);
    }
    pure_pins::restore_owner(owner);
}

/// 销毁全部浮层并恢复全部已隐藏的原游戏图钉，用于崽记退出清理。
pub(crate) fn clear_all() {
    let items: Vec<_> = OVERLAYS.with(|m| {
        m.try_borrow_mut()
            .ok()
            .map(|mut map| map.drain().map(|(_, mut e)| e.take_cleanup()).collect())
            .unwrap_or_default()
    });
    #[cfg(test)]
    #[cfg(feature = "win32-desktop-tests")]
    crate::multi_caption_pin_store::clear_test_overlays();
    for (owner, overlay, pins) in items {
        destroy_and_restore(owner, overlay, pins);
    }
    pure_pins::restore_all();
}

#[cfg(all(test, feature = "win32-desktop-tests"))]
pub(crate) use crate::multi_caption_pin_store::overlay_hwnd_for;

#[cfg(all(test, feature = "win32-desktop-tests"))]
#[path = "multi_caption_pin_window_tests.rs"]
mod tests;

#[cfg(all(test, feature = "win32-desktop-tests"))]
#[path = "multi_caption_pin_zorder_tests.rs"]
mod zorder_tests;
