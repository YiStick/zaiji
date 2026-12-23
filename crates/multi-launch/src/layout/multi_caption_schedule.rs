// 维护各受管主窗的有界图钉同步计划，区分立即刷新、还原稳定复查与异步落位核验。
use crate::multi_window_caption::AlignOutcome;
use std::{
    collections::HashMap,
    time::{Duration, Instant},
};

// 还原、显示或瞬态未就绪后的有界复查时间点（毫秒），覆盖 DWM 还原动画与游戏延迟重排。
const SETTLE_STEPS_MS: &[u64] = &[32, 80, 160, 320, 600, 1000];
// 异步投递 SetWindowPos 后复核落位的等待间隔，以及单轮允许的最多连续复核次数。
const VERIFY_DELAY: Duration = Duration::from_millis(40);
const MAX_VERIFY_RETRIES: u8 = 5;

// 单个主窗口当前的同步计划；无待办时从调度表中移除，空闲时零额外开销。
#[derive(Default)]
struct Plan {
    // 下一轮 16ms 刷新窗口是否立即执行一次对齐。
    immediate: bool,
    // 还原或瞬态恢复的起点时间；为空表示没有进行中的稳定复查。
    settle_origin: Option<Instant>,
    // 下一个尚未触发的稳定复查步索引，指向 SETTLE_STEPS_MS。
    settle_step: usize,
    // 当前事件周期是否已启动过瞬态复查，防止永久不可用窗口无限续期。
    pending_armed: bool,
    // 异步移动或临时失败后下一次复核的时刻。
    verify_at: Option<Instant>,
    // 本轮连续异步移动或失败后的已复核次数，避免异常窗口引起无限重排。
    verify_retries: u8,
}

impl Plan {
    // 返回当前窗口是否已无任何待执行的立即、复查或核验任务。
    fn is_idle(&self) -> bool {
        !self.immediate && self.settle_origin.is_none() && self.verify_at.is_none()
    }
}

// 受管主窗句柄值到同步计划的映射，由消息线程独占，不跨线程共享裸句柄。
#[derive(Default)]
pub(super) struct CaptionSchedule {
    // 键为主窗口句柄数值，值记录该窗口当前的待执行对齐步骤。
    plans: HashMap<usize, Plan>,
}

impl CaptionSchedule {
    /// 标记普通位置或拖动事件需要对齐；空闲态重启落位核验预算，活动期不重置以防事件风暴。
    pub(super) fn mark_dirty(&mut self, owner: usize) {
        let plan = self.plans.entry(owner).or_default();
        if plan.is_idle() {
            plan.verify_retries = 0;
        }
        plan.immediate = true;
    }

    /// 显式刷新或首次订阅时请求立即对齐，并给予新一轮瞬态与异步复核预算。
    pub(super) fn arm_refresh(&mut self, owner: usize) {
        let plan = self.plans.entry(owner).or_default();
        plan.immediate = true;
        plan.pending_armed = false;
        plan.verify_retries = 0;
    }

    /// 还原、显示、取消遮蔽或激活后立即对齐，并开启覆盖还原动画与延迟重排的有界复查。
    pub(super) fn arm_settle(&mut self, owner: usize, now: Instant) {
        let plan = self.plans.entry(owner).or_default();
        plan.immediate = true;
        plan.settle_origin = Some(now);
        plan.settle_step = 0;
        plan.pending_armed = true;
        plan.verify_at = None;
        plan.verify_retries = 0;
    }

    /// 窗口开始最小化或退出时取消所有待执行计划，避免对已最小化窗口做无效轮询。
    pub(super) fn cancel(&mut self, owner: usize) {
        self.plans.remove(&owner);
    }

    /// 仅保留仍存活的受管窗口计划，配合每秒存活清理释放已退出窗口的状态。
    pub(super) fn retain(&mut self, mut keep: impl FnMut(usize) -> bool) {
        self.plans.retain(|owner, _| keep(*owner));
    }

    /// 消息线程退出时清空全部计划。
    pub(super) fn clear(&mut self) {
        self.plans.clear();
    }

    /// 返回在 now 时刻已到期且未暂停的主窗列表；暂停中的窗口保留计划，不消耗复查步数。
    pub(super) fn take_due(
        &mut self,
        now: Instant,
        is_paused: impl Fn(usize) -> bool,
    ) -> Vec<usize> {
        let mut due = Vec::new();
        for (&owner, plan) in &mut self.plans {
            // settle_due 表示稳定复查到达当前步；verify_due 表示异步落位复核到期。
            let settle_due = plan.settle_origin.is_some_and(|origin| {
                SETTLE_STEPS_MS.get(plan.settle_step).is_some_and(|delay| {
                    now.saturating_duration_since(origin) >= Duration::from_millis(*delay)
                })
            });
            let verify_due = plan.verify_at.is_some_and(|deadline| now >= deadline);
            if !plan.immediate && !settle_due && !verify_due {
                continue;
            }
            if is_paused(owner) {
                plan.immediate = true;
                continue;
            }
            plan.immediate = false;
            if verify_due {
                plan.verify_at = None;
            }
            if settle_due && let Some(origin) = plan.settle_origin {
                while SETTLE_STEPS_MS.get(plan.settle_step).is_some_and(|delay| {
                    now.saturating_duration_since(origin) >= Duration::from_millis(*delay)
                }) {
                    plan.settle_step += 1;
                }
                if plan.settle_step >= SETTLE_STEPS_MS.len() {
                    plan.settle_origin = None;
                    plan.settle_step = 0;
                }
            }
            due.push(owner);
        }
        due
    }

    /// 根据本次 align 结果更新后续计划：已落位清理核验，异步移动或瞬态未就绪按上限续排。
    pub(super) fn record(
        &mut self,
        owner: usize,
        result: Result<AlignOutcome, String>,
        now: Instant,
    ) {
        let Some(plan) = self.plans.get_mut(&owner) else {
            return;
        };
        match result {
            Ok(AlignOutcome::Aligned) => {
                plan.verify_at = None;
                plan.verify_retries = 0;
            }
            Ok(AlignOutcome::Moved) | Err(_) => {
                if plan.verify_retries < MAX_VERIFY_RETRIES {
                    plan.verify_retries += 1;
                    plan.verify_at = Some(now + VERIFY_DELAY);
                }
            }
            Ok(AlignOutcome::Pending) => {
                if plan.settle_origin.is_none() && !plan.pending_armed {
                    plan.settle_origin = Some(now);
                    plan.settle_step = 0;
                    plan.pending_armed = true;
                }
            }
            Ok(AlignOutcome::Minimized) => {
                plan.verify_at = None;
                if plan.settle_origin.is_none() {
                    self.plans.remove(&owner);
                    return;
                }
            }
            Ok(AlignOutcome::Unsupported) => {
                self.plans.remove(&owner);
                return;
            }
        }
        if plan.is_idle() {
            self.plans.remove(&owner);
        }
    }
}

#[cfg(test)]
#[path = "multi_caption_schedule_tests.rs"]
mod tests;
