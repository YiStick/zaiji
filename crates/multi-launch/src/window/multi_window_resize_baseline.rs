// 保留已验收的同步尺寸策略，供手动调整及性能基线对照使用。
use crate::multi_window_bounds::WindowBounds;

// 启动期使用十二秒等待预算，手动调整保留原有六次提交；两者都要求精确命中目标。
#[derive(Clone, Copy)]
pub enum ResizePolicy {
    Manual,
    Starting,
}

impl ResizePolicy {
    // 返回提交次数、重试间隔、稳定复测次数及复测间隔，诊断与执行共用同一配置。
    pub fn settings(self) -> (u32, u64, u32, u64) {
        match self {
            Self::Manual => (6, 220, 1, 180),
            Self::Starting => (30, 400, 3, 250),
        }
    }
}

// 隔离系统调用和等待以回放真实的延迟响应；所有测量、目标和请求均为物理像素。
pub(super) fn settle(
    width: i32,
    height: i32,
    policy: ResizePolicy,
    read: impl FnMut() -> Result<WindowBounds, String>,
    apply: impl FnMut(i32, i32) -> Result<(), String>,
    wait: impl FnMut(u64),
) -> Result<WindowBounds, String> {
    let started = std::time::Instant::now();
    settle_with_clock(width, height, policy, read, apply, wait, move || {
        started.elapsed().as_millis() as u64
    })
}

/// 支持虚拟单调时钟注入的尺寸基线收敛函数，供离线基准复现 12s 超时预算与稳定确认。
pub fn settle_with_clock(
    width: i32,
    height: i32,
    policy: ResizePolicy,
    mut read: impl FnMut() -> Result<WindowBounds, String>,
    mut apply: impl FnMut(i32, i32) -> Result<(), String>,
    mut wait: impl FnMut(u64),
    mut now: impl FnMut() -> u64,
) -> Result<WindowBounds, String> {
    // actual 保存最新测量，不能把上一次请求值误当成已经生效的外框。
    let mut actual = read()?;
    // previous 只记录上一轮的实测客户区和非客户区；correction 为固定、有界的像素校正。
    let mut previous = None;
    let mut correction = (0, 0);
    // attempts、interval、checks、confirm 分别限制提交数、重试间隔、精确复测次数和间隔。
    let (attempts, interval, checks, confirm) = policy.settings();
    let deadline_ms = now().saturating_add(12_000);
    for attempt in 0..=attempts {
        // transient_match 表示目标曾即时生效却被游戏自行改写，本轮不能据此追着补偿。
        let mut transient_match = false;
        if matches(&actual, width, height) {
            for _ in 0..checks {
                wait(confirm);
                actual = read()?;
                if !matches(&actual, width, height) {
                    break;
                }
            }
            if matches(&actual, width, height) {
                return Ok(actual);
            }
            transient_match = true;
            if matches!(policy, ResizePolicy::Starting) {
                // 先观察游戏自身响应，避免复测一失败就立即重发同一尺寸消息。
                wait(interval);
                actual = read()?;
                if matches(&actual, width, height) {
                    continue;
                }
            }
        }
        if attempt == attempts || now() >= deadline_ms {
            break;
        }
        // 非客户区必须从同一次实际外框与客户区相减；前次残差不进入下一次请求。
        let frame_width =
            actual.outer.right - actual.outer.left - (actual.client.right - actual.client.left);
        let frame_height =
            actual.outer.bottom - actual.outer.top - (actual.client.bottom - actual.client.top);
        if !(0..=512).contains(&frame_width) || !(0..=512).contains(&frame_height) {
            return Err("无法确定游戏窗口边框尺寸。".into());
        }
        // 仅同框连续稳定的一像素偏差尝试相邻请求，不对交替响应进行试探。
        let sample = (
            actual.client.right - actual.client.left,
            actual.client.bottom - actual.client.top,
            frame_width,
            frame_height,
        );
        // 游戏加载完成后响应方式可能改变；客户区或边框变化都要撤回旧阶段的校正。
        if previous != Some(sample) || transient_match {
            correction = (0, 0);
        }
        if !transient_match
            && correction == (0, 0)
            && previous == Some(sample)
            && (sample.0 - width).abs() <= 1
            && (sample.1 - height).abs() <= 1
        {
            correction = (width - sample.0, height - sample.1);
        }
        previous = Some(sample);
        apply(
            width + frame_width + correction.0,
            height + frame_height + correction.1,
        )?;
        // 系统已精确应用时立即进入完整稳定复测；未命中时仍保留原重试间隔。
        actual = read()?;
        if matches(&actual, width, height) {
            continue;
        }
        wait(interval);
        actual = read()?;
    }
    Err(format!(
        "游戏未能稳定保持 {width}×{height} 像素，当前实测 {}×{}，请重新确认窗口尺寸。",
        actual.client.right - actual.client.left,
        actual.client.bottom - actual.client.top
    ))
}

// 同时核对宽高，不能仅按宽度或瞬时值宣告调整成功。
pub fn matches(actual: &WindowBounds, width: i32, height: i32) -> bool {
    actual.client.right - actual.client.left == width
        && actual.client.bottom - actual.client.top == height
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::Cell;
    use windows_sys::Win32::Foundation::RECT;

    #[test]
    fn settle_with_clock_respects_virtual_deadline_without_sleeping() {
        let clock = Cell::new(0_u64);
        let applied = Cell::new(0_u32);
        let sample = WindowBounds {
            outer: RECT {
                left: 0,
                top: 0,
                right: 916,
                bottom: 539,
            },
            visible: RECT {
                left: 8,
                top: 0,
                right: 908,
                bottom: 531,
            },
            client: RECT {
                left: 8,
                top: 31,
                right: 908,
                bottom: 531,
            },
        };
        let err = settle_with_clock(
            1280,
            720,
            ResizePolicy::Starting,
            || Ok(sample),
            |_, _| {
                applied.set(applied.get() + 1);
                Ok(())
            },
            |ms| clock.set(clock.get() + ms + 5000),
            || clock.get(),
        )
        .err()
        .unwrap();
        assert!(err.contains("1280×720"));
        assert!(applied.get() <= 3);
    }
}
