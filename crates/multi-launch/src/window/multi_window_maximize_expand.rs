//! 在独立后台线程执行受管主窗的最大化有界铺满观察，容忍锁竞争并捕获游戏延迟宽度截断。

use super::{
    ExpandGuard, maximized_outer_rect,
    worker::{TaskContext, WAIT_STEP},
};
use crate::{multi_window_bounds::bounds, multi_window_operation::WindowOperation};
use std::time::{Duration, Instant};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    SWP_NOACTIVATE, SWP_NOOWNERZORDER, SWP_NOSENDCHANGING, SWP_NOZORDER, SetWindowPos,
};

// 锁竞争重试上限：按 20ms 切片最多等待约 300ms（含首次尝试共 16 次），避免瞬时互斥阻断铺满。
const CLAIM_RETRY_STEPS: usize = 15;
// 最大化后有界观察时间点（毫秒）：覆盖 DWM 动画与 NeoX D3D 延迟宽度回弹，对齐时零写入。
const OBSERVE_CHECKPOINTS_MS: &[u64] = &[40, 120, 260, 480, 800];
// 单轮观察允许提交的最大 SetWindowPos 次数，防止与异常窗口持续抢画。
const MAX_APPLY_WRITES: usize = 4;

/// 分片等待直至到达目标观察时刻；期间窗口退出最大化、最小化或代际过期时在 20ms 内退出。
fn wait_until_elapsed(ctx: &TaskContext, started: Instant, checkpoint_ms: u64) -> bool {
    let target = Duration::from_millis(checkpoint_ms);
    while started.elapsed() < target {
        let remaining = target.saturating_sub(started.elapsed());
        std::thread::sleep(remaining.min(WAIT_STEP));
        if !ctx.valid() {
            return false;
        }
    }
    ctx.valid()
}

/// 在有界时间内按 20ms 切片重试获取窗口操作锁，避免被并发尺寸锁或纵横比吸附瞬时抢占后放弃。
fn claim_with_retry(ctx: &TaskContext) -> Option<WindowOperation> {
    for attempt in 0..=CLAIM_RETRY_STEPS {
        if !ctx.valid() {
            return None;
        }
        if let Ok(operation) = WindowOperation::claim(ctx.hwnd) {
            return Some(operation);
        }
        if attempt == CLAIM_RETRY_STEPS || !ctx.wait(1) {
            return None;
        }
    }
    None
}

/// 将处于最大化态但被游戏截断宽度（右侧留缝）的主窗扩展至铺满工作区，并在有界窗口内持续静默观察。
pub(super) fn expand_to_work_area(key: usize, generation: u64, _guard: ExpandGuard) {
    let Some((ctx, _dpi)) = TaskContext::enter(key, generation, true) else {
        return;
    };
    let hwnd = ctx.hwnd;
    let started = Instant::now();
    // writes 统计本轮实际执行 SetWindowPos 的次数，已对齐的检查点不写入、不闪烁。
    let mut writes = 0usize;
    for &checkpoint_ms in OBSERVE_CHECKPOINTS_MS {
        if !wait_until_elapsed(&ctx, started, checkpoint_ms) {
            return;
        }
        let (Ok(actual), Ok(work)) = (bounds(hwnd), crate::multi_monitors::work_for_window(hwnd))
        else {
            return;
        };
        if maximized_outer_rect(&actual, work).is_none() {
            continue;
        }
        if writes >= MAX_APPLY_WRITES {
            break;
        }
        let Some(operation) = claim_with_retry(&ctx) else {
            if !ctx.valid() {
                return;
            }
            continue;
        };
        if !ctx.valid() {
            return;
        }
        // 持锁后再次核实边界与工作区，避免等锁期间窗口已自行对齐或切换显示器。
        let (Ok(rechecked), Ok(work)) =
            (bounds(hwnd), crate::multi_monitors::work_for_window(hwnd))
        else {
            return;
        };
        let Some(target) = maximized_outer_rect(&rechecked, work) else {
            drop(operation);
            continue;
        };
        let pause = crate::multi_caption_pause::Pause::new(&[hwnd]);
        // SAFETY: 已核实原进程归属并持有窗口操作锁；SWP_NOSENDCHANGING 绕过游戏
        // WM_GETMINMAXINFO / WM_WINDOWPOSCHANGING 的 16:9 宽度截断，仍会派发 WM_SIZE。
        let applied = unsafe {
            SetWindowPos(
                hwnd,
                std::ptr::null_mut(),
                target.left,
                target.top,
                target.right - target.left,
                target.bottom - target.top,
                SWP_NOZORDER | SWP_NOACTIVATE | SWP_NOOWNERZORDER | SWP_NOSENDCHANGING,
            ) != 0
        };
        drop(pause);
        drop(operation);
        crate::multi_window_caption::refresh(hwnd);
        if !applied {
            return;
        }
        writes += 1;
    }
}
