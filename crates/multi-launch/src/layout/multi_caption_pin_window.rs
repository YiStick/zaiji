// 协调受管主窗与 ZaijiCaptionPin 浮层的几何同步、拖动隐藏、前景刷新及退出恢复。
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
        AlignOutcome, find_visible_game_pins, is_cloaked, is_eligible_owner, is_owner_shown,
        query_owner_geometry,
    },
};
use windows_sys::Win32::{
    Foundation::HWND,
    UI::{
        HiDpi::GetDpiForWindow,
        WindowsAndMessaging::{
            GetForegroundWindow, IsIconic, IsWindowVisible, SW_HIDE, ShowWindowAsync,
        },
    },
};

#[path = "multi_caption_pin_drag.rs"]
mod drag;

#[cfg(all(test, feature = "win32-desktop-tests"))]
pub(crate) use drag::on_drag_start;
pub(crate) use drag::{
    DragState, hide_for_owner, on_cloaked, on_drag_end, on_minimize, on_movesize_start,
    on_owner_location_change, recover_stale_hidden,
};

/// 全局前景窗口切换后，按主窗可见性与真实遮挡状态同步显隐，并刷新可见浮层墨色与 Z 序。
pub(crate) fn on_foreground_changed() {
    // fg 为当前系统前景窗口；to_hide 收集失活/遮挡需隐藏的浮层，updates 收集待重绘/重显项。
    // SAFETY: GetForegroundWindow 仅只读获取当前前台窗口句柄。
    let fg = unsafe { GetForegroundWindow() };
    let mut to_hide = Vec::new();
    let mut updates = Vec::new();
    OVERLAYS.with(|map| {
        for entry in map.borrow_mut().values_mut() {
            if entry.drag.dragging {
                continue;
            }
            let valid_rect =
                entry.rect.right > entry.rect.left && entry.rect.bottom > entry.rect.top;
            let should_show = valid_rect
                && is_eligible_owner(entry.owner)
                && is_owner_shown(entry.owner)
                && !check_occluded(entry.owner, entry.overlay, &entry.rect);
            if !should_show {
                if let Some(overlay) = entry.take_hide() {
                    to_hide.push(overlay);
                }
                continue;
            }
            let active = fg == entry.owner || fg == entry.overlay;
            entry.active = active;
            entry.tone = detect_titlebar_tone(entry.owner, active);
            entry.pinned = is_topmost(entry.owner);
            let need_show = !entry.visible;
            entry.visible = true;
            updates.push((entry.owner, entry.overlay, entry.prepare_paint(), need_show));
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
    if OVERLAYS.with(|map| map.borrow().get(&key).is_some_and(|e| e.drag.dragging)) {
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
    // 确保本主窗已创建分层浮层窗口（在脱离 RefCell 借用后创建）。
    let need_create = OVERLAYS.with(|map| !map.borrow().contains_key(&key));
    if need_create {
        let hwnd = create_overlay_window(owner)?;
        OVERLAYS.with(|map| {
            map.borrow_mut().insert(key, PinOverlay::new(owner, hwnd));
        });
        #[cfg(test)]
        #[cfg(feature = "win32-desktop-tests")]
        crate::multi_caption_pin_store::record_test_overlay(key, Some(hwnd as usize));
    }
    // 查找同进程所属 Win32Window0title，先记录到恢复表再异步隐藏，确保退出必能恢复。
    let visible_pins = find_visible_game_pins(owner, pid);
    let hid_any = !visible_pins.is_empty();
    let overlay_hwnd = OVERLAYS.with(|map| map.borrow()[&key].overlay);
    // SAFETY: GetDpiForWindow 与 GetForegroundWindow 仅只读查询窗口 DPI 与前景句柄。
    let (dpi, fg) = unsafe { (GetDpiForWindow(owner).max(96), GetForegroundWindow()) };
    let active = fg == owner || fg == overlay_hwnd;
    let pinned = is_topmost(owner);
    let tone = detect_titlebar_tone(owner, active);
    let occluded = check_occluded(owner, overlay_hwnd, &target);
    let (paint, need_show, to_hide) = OVERLAYS.with(|map| {
        let mut map = map.borrow_mut();
        let entry = map.get_mut(&key).expect("浮层刚刚插入或已存在");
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
        unsafe {
            ShowWindowAsync(pin, SW_HIDE);
        }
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
    let cleanup = OVERLAYS.with(|m| m.borrow_mut().remove(&key).map(|mut e| e.take_cleanup()));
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
        m.borrow_mut()
            .drain()
            .map(|(_, mut e)| e.take_cleanup())
            .collect()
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
