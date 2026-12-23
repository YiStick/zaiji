// 回归即时响应及交替偏差的处理；尺寸切换为模拟响应，不访问真实游戏。
use super::*;
use std::cell::{Cell, RefCell};
use windows_sys::Win32::Foundation::RECT;

// size 是模拟客户区；非客户区采用本机实测 22×56，用于回放外框请求序列。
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
fn an_immediate_exact_response_keeps_all_stability_checks_without_retry_sleep() {
    // 同步生效后只保留三个 250ms 复测，不再先睡眠 400ms。
    let size = Cell::new((1136, 640));
    let waits = RefCell::new(Vec::new());
    let result = settle(
        1280,
        720,
        ResizePolicy::Starting,
        || Ok(sample(size.get())),
        |_, _| {
            size.set((1280, 720));
            Ok(())
        },
        |milliseconds| waits.borrow_mut().push(milliseconds),
    );
    assert!(matches(&result.unwrap(), 1280, 720));
    assert_eq!(*waits.borrow(), vec![250, 250, 250]);
}

#[test]
fn alternating_responses_keep_the_base_request_until_the_game_accepts_it() {
    // 实机已证实交替尺寸的邻近试探会产生 1276×719，本模型仅允许目标外框。
    let size = Cell::new((1136, 640));
    let requests = RefCell::new(Vec::new());
    let result = settle(
        1280,
        720,
        ResizePolicy::Starting,
        || Ok(sample(size.get())),
        |width, height| {
            requests.borrow_mut().push((width, height));
            size.set(if requests.borrow().len() >= 4 {
                (1280, 720)
            } else if requests.borrow().len() % 2 == 1 {
                (1278, 720)
            } else {
                (1280, 721)
            });
            Ok(())
        },
        |_| {},
    );
    assert!(matches(&result.unwrap(), 1280, 720));
    assert_eq!(*requests.borrow(), vec![(1302, 776); 4]);
}

#[test]
fn persistent_alternating_response_stops_without_accepting_a_pixel_tolerance() {
    // 游戏持续交替响应时有界结束，不试探邻近尺寸或宣告 721 已合格。
    let size = Cell::new((1136, 640));
    let requests = RefCell::new(Vec::new());
    let result = settle(
        1280,
        720,
        ResizePolicy::Manual,
        || Ok(sample(size.get())),
        |width, height| {
            requests.borrow_mut().push((width, height));
            size.set(if requests.borrow().len() % 2 == 0 {
                (1280, 721)
            } else {
                (1278, 720)
            });
            Ok(())
        },
        |_| {},
    );
    assert!(result.err().unwrap().contains("当前实测 1280×721"));
    assert_eq!(*requests.borrow(), vec![(1302, 776); 6]);
}

#[test]
fn large_changing_responses_do_not_accumulate_or_generate_neighbor_requests() {
    // 加载中的大幅变化只按当前边框提交固定目标，不按比例追逐误差。
    let size = Cell::new((1136, 640));
    let requests = RefCell::new(Vec::new());
    let result = settle(
        1280,
        720,
        ResizePolicy::Manual,
        || Ok(sample(size.get())),
        |width, height| {
            requests.borrow_mut().push((width, height));
            size.set(if requests.borrow().len() % 2 == 0 {
                (1290, 730)
            } else {
                (1270, 710)
            });
            Ok(())
        },
        |_| {},
    );
    assert!(result.is_err());
    assert_eq!(*requests.borrow(), vec![(1302, 776); 6]);
}

#[test]
fn an_immediate_match_that_changes_during_confirmation_is_resized_and_rechecked() {
    // 请求后立刻正确但 500ms 后又改变时，仍须重新调整并完整复测。
    let size = Cell::new((1136, 640));
    let elapsed = Cell::new(0);
    let changed = Cell::new(false);
    let requests = Cell::new(0);
    let result = settle(
        1280,
        720,
        ResizePolicy::Starting,
        || Ok(sample(size.get())),
        |_, _| {
            requests.set(requests.get() + 1);
            size.set((1280, 720));
            Ok(())
        },
        |milliseconds| {
            elapsed.set(elapsed.get() + milliseconds);
            if elapsed.get() >= 500 && !changed.replace(true) {
                size.set((1280, 721));
            }
        },
    );
    assert!(matches(&result.unwrap(), 1280, 720));
    assert_eq!(requests.get(), 2);
    assert_eq!(elapsed.get(), 1650);
}

#[test]
fn a_game_that_recovers_after_a_failed_sample_is_observed_without_resizing_again() {
    // 250ms 时暂时变成 721，随后自行恢复；原生只提交一次，恢复后完整复测。
    let size = Cell::new((1136, 640));
    let elapsed = Cell::new(0);
    let requests = Cell::new(0);
    let result = settle(
        1280,
        720,
        ResizePolicy::Starting,
        || Ok(sample(size.get())),
        |_, _| {
            requests.set(requests.get() + 1);
            size.set((1280, 720));
            Ok(())
        },
        |milliseconds| {
            elapsed.set(elapsed.get() + milliseconds);
            size.set(if elapsed.get() < 650 {
                (1280, 721)
            } else {
                (1280, 720)
            });
        },
    );
    assert!(matches(&result.unwrap(), 1280, 720));
    assert_eq!(requests.get(), 1);
    assert_eq!(elapsed.get(), 1400);
}
