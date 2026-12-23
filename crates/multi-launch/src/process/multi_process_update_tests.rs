// 用隔离的进程记录测试周更结果的归属、保存和过期，不读真实游戏数据。
use super::*;

// 北京时间 2026-11-18 周三 07:00，下一轮检查晚七天。
const UPDATE_START: Duration = Duration::from_secs(1_794_956_400);
const WEEK: Duration = Duration::from_secs(7 * 24 * 60 * 60);

// 旧进程迟到的结果不能登记完成，原首窗确认已是最新版后才放行。
#[test]
fn only_the_original_update_process_can_complete_the_check() {
    let fixture = Fixture::new();
    let original = fixture.record();
    let id = original.window_id.clone();
    // week 和 next_week 模拟相邻两个周三，other_root 模拟另一份游戏安装。
    let week = UpdateWeek::at(UNIX_EPOCH + UPDATE_START).unwrap();
    let next_week = UpdateWeek::at(UNIX_EPOCH + UPDATE_START + WEEK).unwrap();
    let other_root = fixture.root.join("other-install");
    {
        let _lock = lock(&fixture.root).unwrap();
        let mut file = load(&fixture.root).unwrap();
        file.processes = vec![original.clone()];
        file.update_window = Some(id.clone());
        save(&fixture.root, &file).unwrap();
    }
    // previous 模拟同一配置复用 PID 后才抵达的旧结果。
    let mut previous = original.clone();
    previous.created -= 1;
    assert!(
        record_update_check(
            &fixture.root,
            &previous,
            &previous,
            &fixture.root,
            Some(week),
            UpdateOutcome::Current,
        )
        .is_err()
    );
    let pending = load(&fixture.root).unwrap();
    assert_eq!(pending.update_window, Some(id));
    assert!(pending.needs_update_check(&fixture.root, week));

    record_update_check(
        &fixture.root,
        &original,
        &original,
        &fixture.root,
        Some(week),
        UpdateOutcome::Current,
    )
    .unwrap();
    let confirmed = load(&fixture.root).unwrap();
    assert!(confirmed.update_window.is_none());
    assert!(!confirmed.needs_update_check(&fixture.root, week));
    assert!(confirmed.needs_update_check(&fixture.root, next_week));
    assert!(confirmed.needs_update_check(&other_root, week));
}

// 补丁结果在关闭首窗前保存，引擎自重启时同步登记新进程以继续阻塞并发启动。
#[test]
fn applied_update_remains_confirmed_after_removing_the_first_window() {
    let fixture = Fixture::new();
    let original = fixture.record();
    let mut restarted = original.clone();
    restarted.pid += 1;
    restarted.created += 1;
    let week = UpdateWeek::at(UNIX_EPOCH + UPDATE_START).unwrap();
    {
        let _lock = lock(&fixture.root).unwrap();
        let mut file = load(&fixture.root).unwrap();
        file.processes = vec![original.clone()];
        file.update_window = Some(original.window_id.clone());
        save(&fixture.root, &file).unwrap();
    }
    record_update_check(
        &fixture.root,
        &original,
        &restarted,
        &fixture.root,
        Some(week),
        UpdateOutcome::Updated,
    )
    .unwrap();
    let _lock = lock(&fixture.root).unwrap();
    let mut file = load(&fixture.root).unwrap();
    assert_eq!(
        file.update_window.as_deref(),
        Some(original.window_id.as_str())
    );
    assert_eq!(file.processes[0].pid, restarted.pid);
    assert!(!file.needs_update_check(&fixture.root, week));

    // 模拟首窗退出后由正常启动或恢复过滤旧记录，再从磁盘重新加载。
    file.processes.clear();
    file.update_window = None;
    save(&fixture.root, &file).unwrap();
    assert!(
        !load(&fixture.root)
            .unwrap()
            .needs_update_check(&fixture.root, week)
    );
}
