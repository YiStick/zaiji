// 用可控时间推进验证图钉同步调度器的还原复查、瞬态恢复、异步核验、暂停及取消边界。
use super::*;

#[test]
fn restore_settle_keeps_checking_for_late_pin_drift_then_becomes_idle() {
    // start 固定基准时间，模拟还原后早期已对齐、但在 200ms 时游戏再次复位图钉。
    let mut schedule = CaptionSchedule::default();
    let start = Instant::now();
    schedule.arm_settle(1, start);
    assert_eq!(schedule.take_due(start, |_| false), vec![1]);
    schedule.record(1, Ok(AlignOutcome::Aligned), start);
    assert!(
        schedule
            .take_due(start + Duration::from_millis(20), |_| false)
            .is_empty()
    );

    // 32ms 与 80ms 复查保持到位；160ms 处模拟游戏将图钉放回默认位后触发异步移动。
    let t32 = start + Duration::from_millis(32);
    assert_eq!(schedule.take_due(t32, |_| false), vec![1]);
    schedule.record(1, Ok(AlignOutcome::Aligned), t32);

    let t160 = start + Duration::from_millis(160);
    assert_eq!(schedule.take_due(t160, |_| false), vec![1]);
    schedule.record(1, Ok(AlignOutcome::Moved), t160);

    // 异步移动后 40ms 必须复核是否实际落位，确认对齐后继续完成剩余复查步并自动空闲。
    let t200 = t160 + VERIFY_DELAY;
    assert_eq!(schedule.take_due(t200, |_| false), vec![1]);
    schedule.record(1, Ok(AlignOutcome::Aligned), t200);

    let t1000 = start + Duration::from_millis(1000);
    assert_eq!(schedule.take_due(t1000, |_| false), vec![1]);
    schedule.record(1, Ok(AlignOutcome::Aligned), t1000);
    assert!(
        schedule
            .take_due(t1000 + Duration::from_secs(5), |_| false)
            .is_empty()
    );
}

#[test]
fn pending_and_transient_minimized_retry_until_bounded_limit() {
    // 模拟还原瞬间 DWM 边界或图钉尚未就绪，验证瞬态复查有上限且不无限循环。
    let mut schedule = CaptionSchedule::default();
    let start = Instant::now();
    schedule.mark_dirty(7);
    assert_eq!(schedule.take_due(start, |_| false), vec![7]);
    schedule.record(7, Ok(AlignOutcome::Pending), start);

    // 逐步推进至最后一个复查点仍未就绪时，调度应自动结束而不是重启新一轮。
    for delay in SETTLE_STEPS_MS {
        let tick = start + Duration::from_millis(*delay);
        assert_eq!(schedule.take_due(tick, |_| false), vec![7]);
        schedule.record(7, Ok(AlignOutcome::Pending), tick);
    }
    assert!(
        schedule
            .take_due(start + Duration::from_secs(3), |_| false)
            .is_empty()
    );
}

#[test]
fn async_move_verification_stops_at_retry_cap_without_infinite_loop() {
    // 若外部窗口反复吞掉异步移动请求，复核次数达到上限后必须停止。
    let mut schedule = CaptionSchedule::default();
    let mut now = Instant::now();
    schedule.arm_refresh(9);
    assert_eq!(schedule.take_due(now, |_| false), vec![9]);
    schedule.record(9, Ok(AlignOutcome::Moved), now);

    for _ in 0..MAX_VERIFY_RETRIES {
        now += VERIFY_DELAY;
        assert_eq!(schedule.take_due(now, |_| false), vec![9]);
        schedule.record(9, Ok(AlignOutcome::Moved), now);
    }
    assert!(
        schedule
            .take_due(now + Duration::from_secs(1), |_| false)
            .is_empty()
    );
}

#[test]
fn minimize_cancels_settle_and_normal_minimized_does_not_retry() {
    // 最小化事件取消正在进行的还原复查；普通事件遇到已最小化窗口直接放弃。
    let mut schedule = CaptionSchedule::default();
    let start = Instant::now();
    schedule.arm_settle(2, start);
    schedule.cancel(2);
    assert!(
        schedule
            .take_due(start + Duration::from_millis(100), |_| false)
            .is_empty()
    );

    schedule.mark_dirty(3);
    assert_eq!(schedule.take_due(start, |_| false), vec![3]);
    schedule.record(3, Ok(AlignOutcome::Minimized), start);
    assert!(
        schedule
            .take_due(start + Duration::from_millis(100), |_| false)
            .is_empty()
    );

    // 还原瞬间若短暂仍报 Minimized，因存在还原计划仍会继续复查直到恢复。
    schedule.arm_settle(4, start);
    assert_eq!(schedule.take_due(start, |_| false), vec![4]);
    schedule.record(4, Ok(AlignOutcome::Minimized), start);
    assert_eq!(
        schedule.take_due(start + Duration::from_millis(32), |_| false),
        vec![4]
    );
}

#[test]
fn pause_defers_due_work_without_dropping_restore_settle_or_affecting_other_windows() {
    // 窗口 10 暂停期间不执行且不丢失待办；窗口 11 互不干扰，仍正常对齐。
    let mut schedule = CaptionSchedule::default();
    let start = Instant::now();
    schedule.arm_settle(10, start);
    schedule.arm_settle(11, start);

    let first = schedule.take_due(start, |owner| owner == 10);
    assert_eq!(first, vec![11]);
    schedule.record(11, Ok(AlignOutcome::Unsupported), start);

    // 解除暂停后，窗口 10 立即补齐且保留未消耗的稳定复查步。
    let resumed = start + Duration::from_millis(50);
    assert_eq!(schedule.take_due(resumed, |_| false), vec![10]);
    schedule.record(10, Ok(AlignOutcome::Aligned), resumed);
    assert_eq!(
        schedule.take_due(start + Duration::from_millis(80), |_| false),
        vec![10]
    );
}

#[test]
fn mark_dirty_resets_verify_budget_after_idle_but_not_during_active_retries() {
    // 在途核验期间连续 mark_dirty 不重置预算，防止事件风暴引起无限循环。
    let mut schedule = CaptionSchedule::default();
    let mut now = Instant::now();
    schedule.arm_refresh(12);
    assert_eq!(schedule.take_due(now, |_| false), vec![12]);
    schedule.record(12, Ok(AlignOutcome::Moved), now);
    for _ in 0..MAX_VERIFY_RETRIES {
        schedule.mark_dirty(12);
        now += VERIFY_DELAY;
        assert_eq!(schedule.take_due(now, |_| false), vec![12]);
        schedule.record(12, Ok(AlignOutcome::Moved), now);
    }
    assert!(
        schedule
            .take_due(now + Duration::from_secs(1), |_| false)
            .is_empty()
    );

    // 计划彻底空闲后，新一次正常拖动（mark_dirty）必须重新获得异步落位复核预算。
    schedule.mark_dirty(12);
    assert_eq!(schedule.take_due(now, |_| false), vec![12]);
    schedule.record(12, Ok(AlignOutcome::Moved), now);
    assert_eq!(schedule.take_due(now + VERIFY_DELAY, |_| false), vec![12]);
}
