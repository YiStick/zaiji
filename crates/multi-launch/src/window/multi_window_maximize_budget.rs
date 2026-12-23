//! 维护受管主窗在已最大化态下的有界自愈熔断器，用滚动时间窗和最小间隔避免无限重试。

use std::time::{Duration, Instant};

// 单窗自愈熔断预算：3 秒滚动时间窗内最多 3 轮，且相邻两轮至少间隔 250ms。
pub(super) const SELF_HEAL_WINDOW: Duration = Duration::from_secs(3);
pub(super) const SELF_HEAL_MAX_ROUNDS: usize = 3;
pub(super) const SELF_HEAL_MIN_SPACING: Duration = Duration::from_millis(250);

/// 单个受管主窗的最大化自愈熔断器，限制异常窗口或高频事件下的自愈频率。
#[derive(Clone, Copy, Debug, Default)]
pub(super) struct SelfHealBudget {
    /// 最近 3 秒滚动时间窗内已批准自愈的时间戳槽位。
    stamps: [Option<Instant>; SELF_HEAL_MAX_ROUNDS],
    /// 最近一次批准自愈的时刻，用于强约束最小触发间隔。
    last: Option<Instant>,
}

impl SelfHealBudget {
    /// 判断 now 时刻是否已满足最小触发间隔约束。
    fn spacing_ok(&self, now: Instant) -> bool {
        self.last
            .is_none_or(|prev| now.saturating_duration_since(prev) >= SELF_HEAL_MIN_SPACING)
    }

    /// 只读判断在 now 时刻是否允许发起新一轮自愈；不消耗预算，供边界快筛使用。
    pub(super) fn can_trigger(&self, now: Instant) -> bool {
        if !self.spacing_ok(now) {
            return false;
        }
        let active = self
            .stamps
            .iter()
            .flatten()
            .filter(|&&ts| now.saturating_duration_since(ts) < SELF_HEAL_WINDOW)
            .count();
        active < SELF_HEAL_MAX_ROUNDS
    }

    /// 若未超限则记入一次自愈触发并返回真，否则触发熔断返回假。
    pub(super) fn allow_and_record(&mut self, now: Instant) -> bool {
        if !self.spacing_ok(now) {
            return false;
        }
        let mut active = 0usize;
        let mut free_slot = None;
        for (idx, slot) in self.stamps.iter_mut().enumerate() {
            if let Some(ts) = *slot {
                if now.saturating_duration_since(ts) >= SELF_HEAL_WINDOW {
                    *slot = None;
                    if free_slot.is_none() {
                        free_slot = Some(idx);
                    }
                } else {
                    active += 1;
                }
            } else if free_slot.is_none() {
                free_slot = Some(idx);
            }
        }
        if active >= SELF_HEAL_MAX_ROUNDS {
            return false;
        }
        if let Some(idx) = free_slot {
            self.stamps[idx] = Some(now);
        }
        self.last = Some(now);
        true
    }

    /// 新一轮显式最大化转换到达时清空历史自愈计数与冷却时间。
    pub(super) fn reset(&mut self) {
        self.stamps = [None; SELF_HEAL_MAX_ROUNDS];
        self.last = None;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 验证最大化自愈熔断器的最小间隔、3 秒滚动窗上限、窗口滑出恢复及重置语义。
    #[test]
    fn self_heal_budget_enforces_spacing_rolling_window_and_reset() {
        let mut budget = SelfHealBudget::default();
        let t0 = Instant::now();

        assert!(budget.can_trigger(t0));
        assert!(budget.allow_and_record(t0));
        // 250ms 最小间隔内禁止连续触发。
        let too_soon = t0 + Duration::from_millis(120);
        assert!(!budget.can_trigger(too_soon));
        assert!(!budget.allow_and_record(too_soon));

        assert!(budget.allow_and_record(t0 + Duration::from_millis(300)));
        assert!(budget.allow_and_record(t0 + Duration::from_millis(600)));
        // 3 秒滚动窗内达到 3 轮上限后熔断。
        let tripped = t0 + Duration::from_millis(900);
        assert!(!budget.can_trigger(tripped));
        assert!(!budget.allow_and_record(tripped));

        // 首轮滑出 3 秒滚动窗后自动恢复名额。
        let recovered = t0 + Duration::from_millis(3100);
        assert!(budget.can_trigger(recovered));
        assert!(budget.allow_and_record(recovered));

        // 新一轮显式最大化转换调用 reset 后立即清空计数与冷却。
        budget.reset();
        assert!(budget.can_trigger(recovered));
        assert!(budget.allow_and_record(recovered));
    }
}
