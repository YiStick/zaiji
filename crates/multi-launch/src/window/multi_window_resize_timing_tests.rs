// 验证阶段分类、真实响应与记录上限，不访问玩家窗口或执行真实等待。
use super::*;
use windows_sys::Win32::Foundation::RECT;

// width、height 为测试客户区，返回无窗口句柄的纯尺寸样本。
fn sample(width: i32, height: i32) -> WindowBounds {
    WindowBounds {
        client: RECT {
            left: 0,
            top: 0,
            right: width,
            bottom: height,
        },
        outer: RECT::default(),
        visible: RECT::default(),
    }
}

#[test]
fn phases_use_measured_durations_and_actual_client_response() {
    // tracker 接收人工时长，用于确认不会把请求等待值误当成实测睡眠。
    let mut tracker = ResizeTracker::new(400);
    tracker.read(&sample(1280, 721), 2.0);
    tracker.applied(1302, 775, 11.0, 7.0, true);
    tracker.waited(400, 415.0);
    tracker.read(&sample(1280, 720), 3.0);
    tracker.waited(250, 260.0);
    tracker.read(&sample(1280, 720), 4.0);
    let timing = tracker.finish();
    assert_eq!(
        (
            timing.requests,
            timing.reads,
            timing.confirm_samples,
            timing.flush_failures
        ),
        (1, 3, 1, 1)
    );
    assert_eq!(
        (timing.read_ms, timing.set_pos_ms, timing.dwm_flush_ms),
        (9.0, 11.0, 7.0)
    );
    assert_eq!(
        (timing.retry_wait_ms, timing.confirm_wait_ms),
        (415.0, 260.0)
    );
    assert_eq!((timing.initial_width, timing.initial_height), (1280, 721));
    assert_eq!(
        (
            timing.steps[0].requested_width,
            timing.steps[0].requested_height
        ),
        (1302, 775)
    );
    assert_eq!(
        (timing.steps[0].client_width, timing.steps[0].client_height),
        (1280, 720)
    );
}

#[test]
fn already_correct_windows_have_confirmation_samples_without_resize_steps() {
    // 已正确的窗口只统计复测，不产生虚假的系统调整请求。
    let mut tracker = ResizeTracker::new(400);
    tracker.read(&sample(1280, 720), 1.0);
    for _ in 0..3 {
        tracker.waited(250, 250.0);
        tracker.read(&sample(1280, 720), 1.0);
    }
    let timing = tracker.finish();
    assert_eq!(
        (timing.requests, timing.reads, timing.confirm_samples),
        (0, 4, 3)
    );
    assert_eq!(timing.confirm_wait_ms, 750.0);
    assert_eq!(timing.retry_wait_ms, 0.0);
    assert!(timing.steps.is_empty());
}

#[test]
fn diagnostic_history_is_bounded_even_if_a_future_caller_submits_more_requests() {
    // 防御未来调用错误；额外请求仍计数，但响应历史最多三十条。
    let mut tracker = ResizeTracker::new(400);
    for _ in 0..40 {
        tracker.applied(1302, 776, 1.0, 1.0, false);
        tracker.read(&sample(1280, 721), 1.0);
    }
    let timing = tracker.finish();
    assert_eq!(timing.requests, 40);
    assert_eq!(timing.steps.len(), 30);
}

#[test]
fn retry_response_updates_the_same_step_after_an_immediate_measurement() {
    // 即时与重试后的读取属于同一次提交；稳定复测不覆盖请求响应的观察时间。
    let mut tracker = ResizeTracker::new(400);
    tracker.read(&sample(1136, 640), 1.0);
    tracker.applied(1302, 776, 1.0, 1.0, false);
    tracker.read(&sample(1278, 720), 1.0);
    tracker.waited(400, 400.0);
    tracker.read(&sample(1280, 720), 1.0);
    tracker.waited(250, 250.0);
    tracker.read(&sample(1280, 720), 1.0);
    let timing = tracker.finish();
    assert_eq!(timing.requests, 1);
    assert_eq!(timing.steps.len(), 1);
    assert_eq!(
        (timing.steps[0].client_width, timing.steps[0].client_height),
        (1280, 720)
    );
    assert_eq!(timing.reads, 4);
}

#[test]
fn a_changed_confirmation_sample_updates_the_actual_response_without_a_new_request() {
    // 首次正确、复测中反弹时，同一次请求的诊断不能仍只显示首次正确值。
    let mut tracker = ResizeTracker::new(400);
    tracker.read(&sample(1136, 640), 1.0);
    tracker.applied(1302, 776, 1.0, 1.0, false);
    tracker.read(&sample(1280, 720), 1.0);
    tracker.waited(250, 250.0);
    tracker.read(&sample(1280, 721), 1.0);
    let timing = tracker.finish();
    assert_eq!(timing.requests, 1);
    assert_eq!(timing.steps.len(), 1);
    assert_eq!(timing.steps[0].client_height, 721);
    assert_eq!(timing.confirm_samples, 1);
}
