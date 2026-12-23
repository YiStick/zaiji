// 启动期按真实响应观察与退避；默认三次250ms，600ms仅由显式且符合条件的策略启用。
use crate::multi_window_bounds::WindowBounds;

// 所有数值均为毫秒或有界次数；事件只缩短响应发现，不缩短稳定复测。
const CONFIRM_SAMPLES: usize = 3;
const BUDGET_MS: u64 = 12000;
const OBSERVE_MS: u64 = 100;
// 游戏仍在自行改变尺寸时等待四百毫秒安静期，不用相同外框请求反复重启其响应。
const RESPONSE_QUIET_MS: u64 = 400;
const INITIAL_RETRY_MS: u64 = 400;
const MAX_RETRY_MS: u64 = 800;
const RETRY_STEP_MS: u64 = 200;
const MAX_REQUESTS: usize = 30;
const MAX_FRAME_PIXELS: i32 = 512;

// 等待原因显式分类，观察间隔变化不能污染稳定复测计数。
#[derive(Clone, Copy)]
pub enum WaitKind {
    Response,
    Confirm,
}

/// width、height 是目标物理客户区；read 返回实测，apply 接收外框且整轮固定一种投递方式。
/// wait 按原因等待，now 返回单调毫秒；精确稳定时返回实际边界，十二秒或请求上限后报错。
#[cfg(test)]
pub fn settle(
    width: i32,
    height: i32,
    read: impl FnMut() -> Result<WindowBounds, String>,
    apply: impl FnMut(i32, i32) -> Result<(), String>,
    wait: impl FnMut(u64, WaitKind),
    now: impl Fn() -> u64,
) -> Result<WindowBounds, String> {
    let mut confirmation = crate::multi_window_confirmation::Confirmation::new(
        750,
        false,
        std::rc::Rc::new(std::cell::Cell::new(false)),
    );
    settle_strategy(width, height, read, apply, wait, now, &mut confirmation)
}

/// confirmation固定本轮策略，尺寸反弹和真实请求会永久退出快速分支。
pub fn settle_strategy(
    width: i32,
    height: i32,
    mut read: impl FnMut() -> Result<WindowBounds, String>,
    mut apply: impl FnMut(i32, i32) -> Result<(), String>,
    mut wait: impl FnMut(u64, WaitKind),
    now: impl Fn() -> u64,
    confirmation: &mut crate::multi_window_confirmation::Confirmation,
) -> Result<WindowBounds, String> {
    // deadline 限制完整观察期；next_submit 是最早重提时间，retry 是连续无变化时的退避。
    let deadline = now().saturating_add(BUDGET_MS);
    let mut next_submit = now();
    let mut retry = INITIAL_RETRY_MS;
    let mut requests = 0;
    // previous 是上次提交时的实测，last_sample 是上次观察，changed_at 记录响应最近变化。
    let mut previous = None;
    let mut last_sample = None;
    let mut changed_at = now();
    let mut actual = read()?;
    confirmation.begin(super::baseline::matches(&actual, width, height));
    loop {
        if now() >= deadline {
            break;
        }
        if super::baseline::matches(&actual, width, height) {
            // confirmed只来自三次真实复测；位置条件失败后重新执行完整750ms。
            let mut confirmed = true;
            let interval = confirmation.interval_ms();
            for _ in 0..CONFIRM_SAMPLES {
                if now().saturating_add(interval) > deadline {
                    confirmed = false;
                    break;
                }
                wait(interval, WaitKind::Confirm);
                actual = read()?;
                if !super::baseline::matches(&actual, width, height) {
                    confirmation.invalidate("size-changed");
                    confirmed = false;
                    break;
                }
                if confirmation.refresh() {
                    confirmed = false;
                    break;
                }
            }
            if confirmed {
                if confirmation.complete() {
                    return Ok(actual);
                }
                continue;
            }
            if super::baseline::matches(&actual, width, height) {
                continue;
            }
            // 瞬态命中反弹后先观察自行恢复，不能追逐它立即修正。
            previous = None;
            next_submit = now().saturating_add(INITIAL_RETRY_MS);
            retry = INITIAL_RETRY_MS;
        }
        // sample 同时包含客户区和非客户区，不累积前次请求残差。
        let sample = dimensions(&actual)?;
        if last_sample != Some(sample) {
            changed_at = now();
            if last_sample.is_some() {
                next_submit = next_submit.max(now().saturating_add(RESPONSE_QUIET_MS));
            }
            last_sample = Some(sample);
        }
        if now() < next_submit {
            wait(
                OBSERVE_MS
                    .min(next_submit - now())
                    .min(deadline.saturating_sub(now())),
                WaitKind::Response,
            );
            actual = read()?;
            continue;
        }
        if requests >= MAX_REQUESTS {
            break;
        }
        // 只有稳定一像素偏差才使用固定校正；不会在异步仍可能待处理时另发同步请求。
        let unchanged = previous == Some(sample);
        let correction = if unchanged
            && now().saturating_sub(changed_at) >= INITIAL_RETRY_MS
            && (sample.0 - width).abs() <= 1
            && (sample.1 - height).abs() <= 1
        {
            (width - sample.0, height - sample.1)
        } else {
            (0, 0)
        };
        confirmation.invalidate("resize-requested");
        apply(
            width + sample.2 + correction.0,
            height + sample.3 + correction.1,
        )?;
        requests += 1;
        retry = if unchanged {
            (retry + RETRY_STEP_MS).min(MAX_RETRY_MS)
        } else {
            INITIAL_RETRY_MS
        };
        previous = Some(sample);
        next_submit = now().saturating_add(retry);
        actual = read()?;
    }
    Err(format!(
        "游戏未能稳定保持 {width}×{height} 像素，当前实测 {}×{}，请重新确认窗口尺寸。",
        actual.client.right - actual.client.left,
        actual.client.bottom - actual.client.top
    ))
}

/// actual 是同一次测量的客户区和外框，返回客户区宽高及非客户区宽高；异常边框报错。
fn dimensions(actual: &WindowBounds) -> Result<(i32, i32, i32, i32), String> {
    // width、height 是实际客户区，frame_width、frame_height 是同次测量的装饰增量。
    let width = actual.client.right - actual.client.left;
    let height = actual.client.bottom - actual.client.top;
    let frame_width = actual.outer.right - actual.outer.left - width;
    let frame_height = actual.outer.bottom - actual.outer.top - height;
    if !(0..=MAX_FRAME_PIXELS).contains(&frame_width)
        || !(0..=MAX_FRAME_PIXELS).contains(&frame_height)
    {
        return Err("无法确定游戏窗口边框尺寸。".into());
    }
    Ok((width, height, frame_width, frame_height))
}

#[cfg(test)]
#[path = "multi_window_resize_adaptive_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "multi_window_resize_quiet_tests.rs"]
mod quiet_tests;
