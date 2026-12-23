// 回放实机出现的延迟、尺寸振荡和 DPI 非客户区变化，不访问玩家窗口。
use super::*;
use std::cell::{Cell, RefCell};
use windows_sys::Win32::Foundation::RECT;

// 创建固定原点的物理窗口边界，frame 指标题栏、边框和阴影占用。
fn sample(size: (i32, i32), frame: (i32, i32)) -> WindowBounds {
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
            right: size.0 + frame.0,
            bottom: size.1 + frame.1,
        },
        visible: RECT::default(),
    }
}

#[test]
fn rejected_one_pixel_correction_remains_bounded_and_reports_the_real_size() {
    // 游戏拒绝相邻请求时只保持同一个校正量；不得把 721 当作 720 或持续缩小窗口。
    let requests = RefCell::new(Vec::new());
    let result = settle(
        1280,
        720,
        ResizePolicy::Manual,
        || Ok(sample((1280, 721), (22, 56))),
        |width, height| {
            requests.borrow_mut().push((width, height));
            Ok(())
        },
        |_| {},
    );
    assert!(result.err().unwrap().contains("当前实测 1280×721"));
    assert_eq!(requests.borrow()[0], (1302, 776));
    assert_eq!(requests.borrow()[1..], [(1302, 775); 5]);
}

#[test]
fn one_pixel_correction_handles_both_axes_and_is_reset_after_a_frame_change() {
    // 非客户区从 22×56 变为 24×58 后，旧校正必须清除，重新按当前非客户区计算。
    let size = Cell::new((1279, 721));
    let frame = Cell::new((22, 56));
    let requests = RefCell::new(Vec::new());
    let result = settle(
        1280,
        720,
        ResizePolicy::Manual,
        || Ok(sample(size.get(), frame.get())),
        |width, height| {
            requests.borrow_mut().push((width, height));
            if requests.borrow().len() == 2 {
                frame.set((24, 58));
            }
            if requests.borrow().len() == 3 {
                size.set((1280, 720));
            }
            Ok(())
        },
        |_| {},
    );
    assert!(result.is_ok());
    assert_eq!(
        *requests.borrow(),
        vec![(1302, 776), (1303, 775), (1304, 778)]
    );
}

#[test]
fn startup_waits_until_the_loading_game_accepts_resize_requests() {
    // 前六轮游戏仍在加载并忽略消息；模拟时钟避免真实睡眠和访问游戏。
    let elapsed = Cell::new(0);
    let size = Cell::new((1288, 726));
    let requests = Cell::new(0);
    let result = settle(
        1280,
        720,
        ResizePolicy::Starting,
        || Ok(sample(size.get(), (22, 56))),
        |_, _| {
            requests.set(requests.get() + 1);
            if elapsed.get() >= 2400 {
                size.set((1280, 720));
            }
            Ok(())
        },
        |milliseconds| elapsed.set(elapsed.get() + milliseconds),
    );
    assert!(matches(&result.unwrap(), 1280, 720));
    assert_eq!(requests.get(), 7);
    assert!(elapsed.get() >= 2400 + 750);
}

#[test]
fn startup_checks_the_whole_confirmation_period_before_arranging() {
    // 180ms 时仍正确、500ms 后被游戏改回 721，不能沿用手动调整的短确认期。
    let elapsed = Cell::new(0);
    let size = Cell::new((1280, 720));
    let changed = Cell::new(false);
    let requests = Cell::new(0);
    let result = settle(
        1280,
        720,
        ResizePolicy::Starting,
        || Ok(sample(size.get(), (22, 56))),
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
    assert!(result.is_ok());
    assert_eq!(requests.get(), 1);
    assert!(elapsed.get() >= 500 + 750);
}

#[test]
fn changed_client_response_discards_the_loading_phase_correction() {
    // 加载期间需要 -1，加载完成后同一校正反而产生 719；必须撤回旧阶段补偿。
    let size = Cell::new((1280, 721));
    let requests = RefCell::new(Vec::new());
    let result = settle(
        1280,
        720,
        ResizePolicy::Starting,
        || Ok(sample(size.get(), (22, 56))),
        |width, height| {
            requests.borrow_mut().push((width, height));
            size.set(match requests.borrow().len() {
                1 => (1280, 721),
                2 => (1280, 719),
                _ => (1280, 720),
            });
            Ok(())
        },
        |_| {},
    );
    assert!(result.is_ok());
    assert_eq!(
        *requests.borrow(),
        vec![(1302, 776), (1302, 775), (1302, 776)]
    );
}

#[test]
fn startup_timeout_is_bounded_and_preserves_the_real_mismatch() {
    // 不接受尺寸时有界停止；延长启动等待不能变成无限重试或尺寸容差。
    let elapsed = Cell::new(0);
    let requests = Cell::new(0);
    let result = settle(
        1280,
        720,
        ResizePolicy::Starting,
        || Ok(sample((1280, 721), (22, 56))),
        |_, _| {
            requests.set(requests.get() + 1);
            Ok(())
        },
        |milliseconds| elapsed.set(elapsed.get() + milliseconds),
    );
    assert!(result.err().unwrap().contains("当前实测 1280×721"));
    assert_eq!(requests.get(), 30);
    assert_eq!(elapsed.get(), 12000);
}
