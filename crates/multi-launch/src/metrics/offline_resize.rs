//! 离线虚拟时钟尺寸确认基准：复用真实自适应与基线收敛算法验证 1px 漂移纠偏与零误判。

use crate::window::{
    multi_window_bounds::WindowBounds,
    multi_window_confirmation::Confirmation,
    multi_window_resize::{
        adaptive::settle_strategy,
        baseline::{ResizePolicy, settle_with_clock},
    },
};
use std::{cell::Cell, rc::Rc, time::Instant};
use windows_sys::Win32::Foundation::RECT;

/// 单次离线尺寸收敛结果：记录是否命中、重试次数与实测客户区宽高。
pub struct SimulatedResize {
    pub accepted: bool,
    pub retries: usize,
    pub client_width: i32,
    pub client_height: i32,
    pub elapsed_ms: f64,
}

/// 执行虚拟时钟自适应尺寸确认：可注入 1px 残差，验证纠偏后零误差收敛。
pub fn bench_mock_adaptive_resize(
    target_w: i32,
    target_h: i32,
    frame_w: i32,
    frame_h: i32,
    one_px_drift: bool,
) -> SimulatedResize {
    let began = Instant::now();
    let clock = Cell::new(0_u64);
    let current = Cell::new((target_w - 40, target_h - 20));
    let drift_left = Cell::new(one_px_drift);
    let requests = Cell::new(0_usize);
    let mut confirmation = Confirmation::new(600, true, Rc::new(Cell::new(true)));
    let res = settle_strategy(
        target_w,
        target_h,
        || {
            let (cw, ch) = current.get();
            Ok(make_bounds(0, 0, cw, ch, frame_w, frame_h))
        },
        |outer_w, outer_h| {
            requests.set(requests.get() + 1);
            let mut cw = outer_w - frame_w;
            let ch = outer_h - frame_h;
            if drift_left.replace(false) {
                cw -= 1;
            }
            current.set((cw, ch));
            Ok(())
        },
        |ms, _| clock.set(clock.get().saturating_add(ms)),
        || clock.get(),
        &mut confirmation,
    );
    finish_resize(res, current.get(), requests.get(), began)
}

/// 执行虚拟时钟基线尺寸确认（`settle_with_clock`），验证与自适应策略一致的零误差收敛。
pub fn bench_mock_baseline_resize(
    target_w: i32,
    target_h: i32,
    frame_w: i32,
    frame_h: i32,
) -> SimulatedResize {
    let began = Instant::now();
    let clock = Cell::new(0_u64);
    let current = Cell::new((target_w + 1, target_h));
    let requests = Cell::new(0_usize);
    let res = settle_with_clock(
        target_w,
        target_h,
        ResizePolicy::Starting,
        || {
            let (cw, ch) = current.get();
            Ok(make_bounds(0, 0, cw, ch, frame_w, frame_h))
        },
        |outer_w, outer_h| {
            requests.set(requests.get() + 1);
            current.set((outer_w - frame_w, outer_h - frame_h));
            Ok(())
        },
        |ms| clock.set(clock.get().saturating_add(ms)),
        || clock.get(),
    );
    finish_resize(res, current.get(), requests.get(), began)
}

/// 统一封装收敛成功与失败结果。
fn finish_resize(
    res: Result<WindowBounds, String>,
    fallback: (i32, i32),
    requests: usize,
    began: Instant,
) -> SimulatedResize {
    let elapsed_ms = began.elapsed().as_secs_f64() * 1000.0;
    match res {
        Ok(b) => SimulatedResize {
            accepted: true,
            retries: requests.saturating_sub(1),
            client_width: b.client.right - b.client.left,
            client_height: b.client.bottom - b.client.top,
            elapsed_ms,
        },
        Err(_) => SimulatedResize {
            accepted: false,
            retries: requests,
            client_width: fallback.0,
            client_height: fallback.1,
            elapsed_ms,
        },
    }
}

/// 构造虚拟 `WindowBounds`，保证外框、可见框与客户区自洽。
fn make_bounds(x: i32, y: i32, cw: i32, ch: i32, fw: i32, fh: i32) -> WindowBounds {
    let outer = RECT {
        left: x,
        top: y,
        right: x + cw + fw,
        bottom: y + ch + fh,
    };
    WindowBounds {
        outer,
        visible: outer,
        client: RECT {
            left: x + fw / 2,
            top: y + fh - (fw / 2),
            right: x + fw / 2 + cw,
            bottom: y + fh - (fw / 2) + ch,
        },
    }
}
