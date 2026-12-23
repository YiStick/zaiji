// 600ms仅为显式测试策略；初始偏差、尺寸反弹、实际调整或位置未确认均永久回退750ms。
use serde::Serialize;
use std::{cell::Cell, rc::Rc};

#[derive(Clone, Serialize)]
pub struct ConfirmationReport {
    // 请求预算与真正通过的稳定预算；失败时used_ms为空，不伪造成功。
    pub requested_ms: u64,
    pub used_ms: Option<u64>,
    // 只使用固定原因码，不写入账号、路径或窗口标题。
    pub fallback: Option<&'static str>,
}

pub struct Confirmation {
    // position由同线程位置观察更新；allowed要求存在本轮已复核的布局计划。
    position: Rc<Cell<bool>>,
    // 事件或兜底复测发现过尺寸偏差后永久置位，短暂反弹也不能重新进入快速分支。
    changed: Rc<Cell<bool>>,
    fast: bool,
    pub report: ConfirmationReport,
}

impl Confirmation {
    /// 返回本次调用专用的同线程状态，用于传递真实位置观察结果。
    pub fn position_signal(&self) -> Rc<Cell<bool>> {
        Rc::clone(&self.position)
    }
    /// 供原生等待中的真实几何复测报告瞬态偏差，不能由事件本身直接置位。
    pub fn change_signal(&self) -> Rc<Cell<bool>> {
        Rc::clone(&self.changed)
    }
    /// requested只允许600/750；allowed为启动且布局有效，position不是用户配置的推测状态。
    pub fn new(requested: u64, allowed: bool, position: Rc<Cell<bool>>) -> Self {
        Self {
            position,
            changed: Rc::new(Cell::new(false)),
            fast: requested == 600 && allowed,
            report: ConfirmationReport {
                requested_ms: requested,
                used_ms: None,
                fallback: (requested == 600 && !allowed).then_some("ineligible"),
            },
        }
    }

    /// exact来自第一次真实客户区测量，未命中时整次调用不再尝试快速确认。
    pub fn begin(&mut self, exact: bool) {
        if !exact {
            self.invalidate("initial-size-mismatch");
        }
    }

    /// reason为固定业务原因，已回退时保留首个原因以便判断真正触发条件。
    pub fn invalidate(&mut self, reason: &'static str) {
        if self.fast {
            self.fast = false;
            self.report.used_ms = None;
            self.report.fallback = Some(reason);
        }
    }

    /// 仍保留三次独立复测；快速每次200ms，原策略每次250ms。
    pub fn interval_ms(&self) -> u64 {
        if self.fast { 200 } else { 250 }
    }

    /// 返回本次是否作废快速观察，调用者必须从头执行完整750ms。
    pub fn refresh(&mut self) -> bool {
        let invalid = self.fast && self.changed.get();
        if invalid {
            self.invalidate("size-changed");
        }
        invalid
    }

    /// 三次尺寸匹配后再核实位置；未确认时重新执行完整750ms，不能直接宣告完成。
    pub fn complete(&mut self) -> bool {
        if self.refresh() {
            return false;
        }
        if self.fast && !self.position.get() {
            self.invalidate("position-unconfirmed");
            return false;
        }
        self.report.used_ms = Some(if self.fast { 600 } else { 750 });
        true
    }
}
