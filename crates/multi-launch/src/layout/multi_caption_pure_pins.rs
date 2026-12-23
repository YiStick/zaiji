//! 维护纯享模式下隐藏的原游戏图钉（Win32Window0title）记录与退出恢复。

use crate::{
    multi_caption_pin_store::PinOverlay,
    multi_caption_pin_zorder::destroy_and_restore,
    multi_window_caption::{AlignOutcome, find_visible_game_pins},
};
use std::{cell::RefCell, collections::HashMap};
use windows_sys::Win32::{
    Foundation::HWND,
    UI::WindowsAndMessaging::{SW_HIDE, ShowWindowAsync},
};

// 单个纯享主窗最多登记的原游戏图钉数量，与常规浮层上限保持一致。
const MAX_HIDDEN_PINS: usize = 8;

thread_local! {
    // 仅由图钉消息线程独占的纯享主窗隐藏图钉表，键为主窗句柄数值。
    static PURE_HIDDEN_PINS: RefCell<HashMap<usize, Vec<HWND>>> = RefCell::new(HashMap::new());
}

/// 处理不具备标准标题栏的窗口：若是纯享窗口则继续隐藏原游戏图钉，否则按不支持跳过。
pub(crate) fn handle_ineligible(owner: HWND, pid: u32) -> AlignOutcome {
    if !crate::multi_window_pure_mode::is_pure_mode_window(owner) {
        return AlignOutcome::Unsupported;
    }
    let visible_pins = find_visible_game_pins(owner, pid);
    if visible_pins.is_empty() {
        return AlignOutcome::Aligned;
    }
    let key = owner as usize;
    PURE_HIDDEN_PINS.with(|map| {
        let mut map = map.borrow_mut();
        let list = map.entry(key).or_default();
        for &pin in &visible_pins {
            if !list.contains(&pin) && list.len() < MAX_HIDDEN_PINS {
                list.push(pin);
            }
        }
    });
    for pin in visible_pins {
        // SAFETY: pin 已由 find_visible_game_pins 核实属主、同进程与精确类名。
        unsafe {
            ShowWindowAsync(pin, SW_HIDE);
        }
    }
    AlignOutcome::Moved
}

/// 将纯享阶段曾隐藏的原游戏图钉与本轮新发现图钉一并迁入常规浮层恢复表。
pub(crate) fn record_all(owner: HWND, visible_pins: &[HWND], entry: &mut PinOverlay) {
    let previous = take_pins(owner);
    for pin in previous {
        entry.record_hidden_pin(pin);
    }
    for &pin in visible_pins {
        entry.record_hidden_pin(pin);
    }
}

/// 取出并移除指定主窗在纯享阶段记录的原游戏图钉句柄列表。
fn take_pins(owner: HWND) -> Vec<HWND> {
    let key = owner as usize;
    PURE_HIDDEN_PINS.with(|map| map.borrow_mut().remove(&key).unwrap_or_default())
}

/// 取消跟踪单个主窗时恢复其在纯享阶段被隐藏的原游戏图钉。
pub(crate) fn restore_owner(owner: HWND) {
    let pins = take_pins(owner);
    if !pins.is_empty() {
        destroy_and_restore(owner, std::ptr::null_mut(), pins);
    }
}

/// 客户端退出清理时恢复全部在纯享阶段被隐藏的原游戏图钉。
pub(crate) fn restore_all() {
    let items: Vec<_> = PURE_HIDDEN_PINS.with(|map| map.borrow_mut().drain().collect());
    for (owner, pins) in items {
        if !pins.is_empty() {
            destroy_and_restore(owner as HWND, std::ptr::null_mut(), pins);
        }
    }
}
