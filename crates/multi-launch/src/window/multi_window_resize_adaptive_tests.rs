// 用可控单调时钟回放迟到响应、反弹、自恢复及超时，不访问真实游戏窗口。
use super::{WaitKind, settle};
use crate::multi_window_bounds::WindowBounds;
use std::cell::{Cell, RefCell};
use windows_sys::Win32::Foundation::RECT;

// size 是客户区，固定 22×56 非客户区用于核对请求不会随残差累积。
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
// 请求 180ms 后由游戏自行生效，只提交一次；发现后仍完整等待 750ms。
fn observes_delayed_acceptance_without_reposting() {
    let clock = Cell::new(0);
    let requests = RefCell::new(Vec::new());
    let confirms = Cell::new(0);
    let result = settle(
        1280,
        720,
        || {
            Ok(sample(if clock.get() >= 180 {
                (1280, 720)
            } else {
                (1136, 640)
            }))
        },
        |w, h| {
            requests.borrow_mut().push((w, h));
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
    assert_eq!(*requests.borrow(), vec![(1302, 776)]);
    assert_eq!(confirms.get(), 3);
    assert_eq!(clock.get(), 950);
    // 相同 180ms 延迟响应的已验收基线在 400ms 轮询点发现结果；这里只比较虚拟时钟。
    clock.set(0);
    let baseline = super::super::baseline::settle(
        1280,
        720,
        super::super::baseline::ResizePolicy::Starting,
        || {
            Ok(sample(if clock.get() >= 180 {
                (1280, 720)
            } else {
                (1136, 640)
            }))
        },
        |_, _| Ok(()),
        |ms| clock.set(clock.get() + ms),
    );
    assert!(baseline.is_ok());
    assert_eq!(clock.get(), 1150);
}

#[test]
// 复测反弹后自行恢复时先观察，不追着瞬态偏差发新消息。
fn restarts_full_confirmation_after_transient_rebound() {
    let clock = Cell::new(0);
    let requests = Cell::new(0);
    let result = settle(
        1280,
        720,
        || {
            Ok(sample(if (250..600).contains(&clock.get()) {
                (1280, 721)
            } else {
                (1280, 720)
            }))
        },
        |_, _| {
            requests.set(requests.get() + 1);
            Ok(())
        },
        |ms, _| clock.set(clock.get() + ms),
        || clock.get(),
    );
    assert!(result.is_ok());
    assert_eq!(requests.get(), 0);
    assert_eq!(clock.get(), 1400);
}

#[test]
// 连续无响应时增加重试间隔，十二秒预算包含完整观察期，整轮不混用投递模式。
fn bounds_no_response_with_backoff() {
    let clock = Cell::new(0);
    let requests = RefCell::new(Vec::new());
    let result = settle(
        1280,
        720,
        || Ok(sample((1136, 640))),
        |_, _| {
            requests.borrow_mut().push(clock.get());
            Ok(())
        },
        |ms, _| clock.set(clock.get() + ms),
        || clock.get(),
    );
    assert!(result.err().unwrap().contains("当前实测 1136×640"));
    assert_eq!(clock.get(), 12000);
    assert!(requests.borrow().len() < 20);
    assert_eq!(requests.borrow()[0], 0);
}

#[test]
// 固定的一像素偏差仍必须修正为精确值，不能放宽成功条件。
fn corrects_only_stable_one_pixel_response() {
    let clock = Cell::new(0);
    let size = Cell::new((1280, 721));
    let requests = RefCell::new(Vec::new());
    let result = settle(
        1280,
        720,
        || Ok(sample(size.get())),
        |w, h| {
            requests.borrow_mut().push((w, h));
            if h == 775 {
                size.set((1280, 720));
            }
            Ok(())
        },
        |ms, _| clock.set(clock.get() + ms),
        || clock.get(),
    );
    assert!(result.is_ok());
    assert_eq!(*requests.borrow(), vec![(1302, 776), (1302, 775)]);
}
