// 用内存创建器验证跳过运行项、部分成功、取消和任务标记生命周期，不启动真实游戏。
use crate::{
    multi_creation_control::CreationState,
    multi_creation_protocol::CreationProgress,
    multi_creation_sequence::{Creator, run},
    multi_launch::LaunchResult,
};
use std::sync::{
    Arc,
    atomic::{AtomicBool, Ordering},
};
struct Fixture {
    // stopped标记由组间等待模拟用户取消；created只记录通过即时身份检查后开始创建的下标。
    stopped: Arc<AtomicBool>,
    created: Vec<usize>,
    slept: u64,
    cancel_on_wait: bool,
    fail_at: Option<usize>,
    // 原生首窗已完成更新并退出时，本轮必须及时结束。
    updated_at: Option<usize>,
}
impl Fixture {
    fn new() -> Self {
        Self {
            stopped: Arc::new(AtomicBool::new(false)),
            created: Vec::new(),
            slept: 0,
            cancel_on_wait: false,
            fail_at: None,
            updated_at: None,
        }
    }
}
impl Creator for Fixture {
    fn existing(&mut self, index: usize) -> Result<Option<u32>, String> {
        Ok((index == 1).then_some(99))
    }
    fn create(&mut self, index: usize) -> Result<LaunchResult, String> {
        if self.fail_at == Some(index) {
            return Err("夹具登记失败".into());
        }
        self.created.push(index);
        if self.updated_at == Some(index) {
            return Ok(LaunchResult::Updated {
                restart_required: true,
            });
        }
        Ok(LaunchResult::Started(100 + index as u32))
    }
    fn progress(&mut self, _: CreationProgress) {}
    fn sleep(&mut self, milliseconds: u64) {
        assert!(milliseconds <= 20);
        self.slept += milliseconds;
        if self.cancel_on_wait {
            self.stopped.store(true, Ordering::Release);
        }
    }
}

#[test]
fn completed_update_ends_batch_without_initializing_the_closed_window() {
    let mut fixture = Fixture::new();
    fixture.updated_at = Some(0);
    let flag = fixture.stopped.clone();
    let report = run(&mut fixture, 5, 50, 0, &flag);
    assert_eq!(fixture.created, [0]);
    assert!(report.restart_required);
    assert!(report.entries.is_empty());
    assert!(report.failure.is_none());
}
#[test]
fn running_items_are_skipped_and_only_real_creations_advance_groups() {
    let mut fixture = Fixture::new();
    let flag = fixture.stopped.clone();
    let report = run(&mut fixture, 5, 2, 40, &flag);
    assert_eq!(fixture.created, [0, 2, 3, 4]);
    assert_eq!(fixture.slept, 40);
    assert_eq!(report.entries.len(), 5);
    assert!(!report.entries[1].created);
    assert!(report.failure.is_none());
}
#[test]
fn failed_registration_keeps_previous_results_and_stops_later_creation() {
    let mut fixture = Fixture::new();
    fixture.fail_at = Some(3);
    let flag = fixture.stopped.clone();
    let report = run(&mut fixture, 5, 50, 0, &flag);
    assert_eq!(fixture.created, [0, 2]);
    assert_eq!(report.entries.len(), 3);
    assert_eq!(report.failure.unwrap().slot, 4);
}
#[test]
fn cancellation_during_group_pause_stops_without_terminating_previous_entries() {
    let mut fixture = Fixture::new();
    fixture.cancel_on_wait = true;
    let flag = fixture.stopped.clone();
    let report = run(&mut fixture, 5, 2, 100, &flag);
    assert!(report.cancelled);
    assert_eq!(fixture.created, [0, 2]);
    assert_eq!(report.entries.len(), 3);
    assert_eq!(fixture.slept, 20);
}
#[test]
fn tokens_cannot_be_duplicated_and_their_cancellation_does_not_leak_to_next_task() {
    let state = CreationState::default();
    let lease = state.begin("one").unwrap();
    assert!(state.begin("one").is_err());
    assert!(!state.cancel("foreign").unwrap());
    assert!(state.cancel("one").unwrap());
    assert!(lease.flag.load(Ordering::Acquire));
    drop(lease);
    assert!(!state.cancel("one").unwrap());
    assert!(!state.begin("one").unwrap().flag.load(Ordering::Acquire));
}
