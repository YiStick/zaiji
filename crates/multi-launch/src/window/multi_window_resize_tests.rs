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
fn delayed_first_response_does_not_accumulate_into_larger_requests() {
    // 实测初值 1288×726；首次请求 1302×776 暂时只得到 1278×720。
    let size = Cell::new((1288, 726));
    let requests = RefCell::new(Vec::new());
    let result = settle(
        1280,
        720,
        ResizePolicy::Manual,
        || Ok(sample(size.get(), (22, 56))),
        |width, height| {
            requests.borrow_mut().push((width, height));
            // 同一目标再次提交即可收敛；误差累加后的放大请求会继续引起比例修正。
            size.set(
                if (width, height) == (1302, 776) && requests.borrow().len() > 1 {
                    (1280, 720)
                } else if (width, height) == (1302, 776) {
                    (1278, 720)
                } else {
                    (1288, 726)
                },
            );
            Ok(())
        },
        |_| {},
    );
    assert!(matches(&result.unwrap(), 1280, 720));
    assert_eq!(*requests.borrow(), vec![(1302, 776), (1302, 776)]);
}

#[test]
fn already_correct_window_is_verified_without_another_resize() {
    // 已稳定的游戏禁止再次触发原生尺寸消息，避免破坏已完成的排列。
    let changes = Cell::new(0);
    let result = settle(
        1280,
        720,
        ResizePolicy::Manual,
        || Ok(sample((1280, 720), (22, 56))),
        |_, _| {
            changes.set(changes.get() + 1);
            Ok(())
        },
        |_| {},
    );
    assert!(result.is_ok());
    assert_eq!(changes.get(), 0);
}

#[test]
fn changed_frame_is_remeasured_instead_of_reusing_original_dpi_insets() {
    // DPI 变化后非客户区增加，下一轮请求应基于当前外框计算。
    let size = Cell::new((1288, 726));
    let frame = Cell::new((22, 56));
    let requests = RefCell::new(Vec::new());
    let result = settle(
        1280,
        720,
        ResizePolicy::Manual,
        || Ok(sample(size.get(), frame.get())),
        |width, height| {
            requests.borrow_mut().push((width, height));
            if requests.borrow().len() == 1 {
                frame.set((24, 58));
            } else {
                size.set((1280, 720));
            }
            Ok(())
        },
        |_| {},
    );
    assert!(result.is_ok());
    assert_eq!(*requests.borrow(), vec![(1302, 776), (1304, 778)]);
}

#[test]
fn transient_matching_sample_requires_a_second_stable_measurement() {
    // 启动时瞬间符合目标，随后又被游戏自行调整，不能提前宣布成功。
    let size = Cell::new((1280, 720));
    let changed = Cell::new(false);
    let requests = Cell::new(0);
    let result = settle(
        1280,
        720,
        ResizePolicy::Manual,
        || Ok(sample(size.get(), (22, 56))),
        |_, _| {
            requests.set(requests.get() + 1);
            size.set((1280, 720));
            Ok(())
        },
        |_| {
            if !changed.replace(true) {
                size.set((1288, 726));
            }
        },
    );
    assert!(result.is_ok());
    assert_eq!(requests.get(), 1);
}

#[test]
fn persistent_mismatch_stops_and_reports_actual_size() {
    // 游戏始终不接受尺寸时有界退出，不无限等待或持续增大请求。
    let requests = RefCell::new(Vec::new());
    let result = settle(
        1280,
        720,
        ResizePolicy::Manual,
        || Ok(sample((1288, 726), (22, 56))),
        |width, height| {
            requests.borrow_mut().push((width, height));
            Ok(())
        },
        |_| {},
    );
    assert!(result.err().unwrap().contains("当前实测 1288×726"));
    assert_eq!(*requests.borrow(), vec![(1302, 776); 6]);
}

#[test]
fn stable_one_pixel_response_is_corrected_without_accepting_a_tolerance() {
    // 回归模型：模拟 1280×721 的固定偏差能通过相邻请求精确命中，不代表所有实机均已通过。
    let size = Cell::new((1280, 721));
    let requests = RefCell::new(Vec::new());
    let result = settle(
        1280,
        720,
        ResizePolicy::Manual,
        || Ok(sample(size.get(), (22, 56))),
        |width, height| {
            requests.borrow_mut().push((width, height));
            size.set(if (width, height) == (1302, 775) {
                (1280, 720)
            } else {
                (1280, 721)
            });
            Ok(())
        },
        |_| {},
    );
    assert!(matches(&result.unwrap(), 1280, 720));
    assert_eq!(*requests.borrow(), vec![(1302, 776), (1302, 775)]);
}
