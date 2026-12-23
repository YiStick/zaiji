// 回归预设尺寸的零请求路径及加载期自行变化时的安静观察，不访问真实游戏。
use super::{WaitKind, settle};
use crate::multi_window_bounds::WindowBounds;
use std::cell::{Cell, RefCell};
use windows_sys::Win32::Foundation::RECT;

// size 为模拟客户区，非客户区采用本机实测22×56。
fn sample(size: (i32, i32)) -> WindowBounds {
    WindowBounds {
        client: RECT {
            left: 0,
            top: 0,
            right: size.0,
            bottom: size.1,
        },
        outer: RECT {
            left: 0,
            top: 0,
            right: size.0 + 22,
            bottom: size.1 + 56,
        },
        visible: RECT::default(),
    }
}

#[test]
fn preset_exact_size_needs_only_full_confirmation_and_no_resize_request() {
    let clock = Cell::new(0);
    let requests = Cell::new(0);
    let confirms = Cell::new(0);
    let result = settle(
        1280,
        720,
        || Ok(sample((1280, 720))),
        |_, _| {
            requests.set(requests.get() + 1);
            Ok(())
        },
        |ms, kind| {
            clock.set(clock.get() + ms);
            if matches!(kind, WaitKind::Confirm) {
                confirms.set(confirms.get() + 1);
            }
        },
        || clock.get(),
    );
    assert!(result.is_ok());
    assert_eq!(requests.get(), 0);
    assert_eq!(confirms.get(), 3);
    assert_eq!(clock.get(), 750);
}

#[test]
fn lets_the_game_finish_its_pending_size_response_without_restarting_it() {
    let clock = Cell::new(0);
    let submitted = Cell::new(None);
    let requests = RefCell::new(Vec::new());
    let result = settle(
        1280,
        720,
        || {
            // pending_since 模拟同一异步请求随后经历多次游戏自行调整；重发会从头开始。
            let size = match submitted.get() {
                None => (1136, 640),
                Some(pending_since) => match clock.get() - pending_since {
                    0..200 | 400..600 => (1278, 720),
                    200..400 | 600..800 => (1280, 721),
                    _ => (1280, 720),
                },
            };
            Ok(sample(size))
        },
        |w, h| {
            submitted.set(Some(clock.get()));
            requests.borrow_mut().push((w, h));
            Ok(())
        },
        |ms, _| clock.set(clock.get() + ms),
        || clock.get(),
    );
    assert!(result.is_ok());
    assert_eq!(*requests.borrow(), vec![(1302, 776)]);
    assert_eq!(clock.get(), 1550);
}
