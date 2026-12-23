// 主窗口发现的有界观察循环，事件可提前唤醒，定时兜底仅决定下次读取，不能替代实际就绪。

pub trait Observation {
    /// 单次任务的单调毫秒，不与前端时钟混用。
    fn now_ms(&self) -> u64;
    /// 重新核实原进程并查找真实可见主窗口；返回的数值只在本任务使用。
    fn check(&mut self) -> Result<Option<usize>, String>;
    /// 最长等待milliseconds，允许目标事件提前结束；检查后才确定实际就绪。
    fn wait(&mut self, milliseconds: u64);
}

/// timeout/interval固定本轮预算和兜底间隔；首次检查不额外等待。
pub fn discover(
    observer: &mut impl Observation,
    timeout: u64,
    interval: u64,
) -> Result<usize, String> {
    if ![100, 500].contains(&interval) || timeout == 0 {
        return Err("窗口观察预算无效。".into());
    }
    let deadline = observer.now_ms().saturating_add(timeout);
    loop {
        if let Some(hwnd) = observer.check()? {
            return Ok(hwnd);
        }
        let remaining = deadline.saturating_sub(observer.now_ms());
        if remaining == 0 {
            return Err("等待游戏窗口超时。".into());
        }
        observer.wait(remaining.min(interval));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    struct Clock {
        // 人工就绪与事件时刻模拟漏事件和正常唤醒，不读取或操作桌面。
        now: u64,
        ready_at: u64,
        event: Option<u64>,
        checks: usize,
        exited: bool,
    }
    impl Observation for Clock {
        fn now_ms(&self) -> u64 {
            self.now
        }
        fn check(&mut self) -> Result<Option<usize>, String> {
            self.checks += 1;
            if self.exited {
                return Err("原进程已退出".into());
            }
            Ok((self.now >= self.ready_at).then_some(1))
        }
        fn wait(&mut self, milliseconds: u64) {
            let next = self.now + milliseconds;
            if let Some(event) = self
                .event
                .filter(|event| *event >= self.now && *event <= next)
            {
                self.now = event;
                self.event = None;
            } else {
                self.now = next;
            }
        }
    }
    #[test]
    fn missing_events_have_a_shorter_bound_but_a_real_event_does_not_wait_for_the_timer() {
        for (interval, expected) in [(100, 3200), (500, 3500)] {
            let mut clock = Clock {
                now: 0,
                ready_at: 3101,
                event: None,
                checks: 0,
                exited: false,
            };
            assert_eq!(discover(&mut clock, 60000, interval).unwrap(), 1);
            assert_eq!(clock.now, expected);
            // event在中途交付，两个间隔都应直接读取真实就绪，不等整轮定时结束。
            clock = Clock {
                now: 3000,
                ready_at: 3101,
                event: Some(3101),
                checks: 0,
                exited: false,
            };
            assert_eq!(discover(&mut clock, 1000, interval).unwrap(), 1);
            assert_eq!(clock.now, 3101);
        }
    }
    #[test]
    fn timeout_and_exit_are_not_reported_as_ready() {
        let mut clock = Clock {
            now: 0,
            ready_at: 9000,
            event: None,
            checks: 0,
            exited: false,
        };
        assert!(discover(&mut clock, 250, 100).unwrap_err().contains("超时"));
        assert_eq!(clock.now, 250);
        assert_eq!(clock.checks, 4);
        clock.exited = true;
        assert!(discover(&mut clock, 250, 100).unwrap_err().contains("退出"));
    }
}
