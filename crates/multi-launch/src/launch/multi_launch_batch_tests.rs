// 用隔离临时安装标记验证批次匹配、版本失效与迟到清理，不启动真实进程或读取账号。
use super::{BATCH_LIFETIME, PreparedLaunchBatch, UpdateWeek, prepared, release, stamp};
use crate::{multi_game_settings::GameSettings, multi_launch::LaunchState};
use std::{
    collections::HashSet,
    fs,
    path::PathBuf,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

// 北京时间 2026-11-18 周三 07:00 的 Unix 时间偏移。
const UPDATE_START: Duration = Duration::from_secs(1_794_956_400);
const BATCH_ID: &str = "11111111-1111-4111-8111-111111111111";
const OTHER_BATCH_ID: &str = "22222222-2222-4222-8222-222222222222";
const WIN_ID: &str = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_WIN_ID: &str = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

// 夹具仅拥有此次创建的临时目录；state 使用内存快照，没有持久进程记录。
struct Fixture {
    root: PathBuf,
    state: LaunchState,
}
impl Fixture {
    // 返回带版本标记的独立批次，所有数据均为伪造的无账号测试内容。
    fn new() -> Self {
        let unique = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!(
            "zaiji-startup-batch-{}-{unique}",
            std::process::id()
        ));
        fs::create_dir_all(root.join("bin")).unwrap();
        fs::write(root.join("bin/onmyoji.exe"), b"fixture").unwrap();
        let state = LaunchState::default();
        *state.3.lock().unwrap() = Some(PreparedLaunchBatch {
            _workload: None,
            prefetch: Default::default(),
            gate: std::sync::Arc::new(crate::multi_startup_gate::InitializationGate::new(2)),
            token: BATCH_ID.into(),
            requested_root: "fixture-install".into(),
            root: root.clone(),
            ids: HashSet::from([WIN_ID.into()]),
            settings: GameSettings::default(),
            prepared: Instant::now(),
            update_week: UpdateWeek::at(UNIX_EPOCH + UPDATE_START),
            stamp: stamp(&root).unwrap(),
        });
        Self { root, state }
    }
}
impl Drop for Fixture {
    // 只清理本夹具新建的明确临时路径，先检查目录边界，不跟随任何联接。
    fn drop(&mut self) {
        assert_eq!(self.root.parent(), Some(std::env::temp_dir().as_path()));
        fs::remove_dir_all(&self.root).unwrap();
    }
}

#[test]
// 只有标识、安装目录和实例均匹配的调用可以复用准备结果（含大写 UUID 归一化兼容）。
fn rejects_foreign_batch_root_and_window() {
    let fixture = Fixture::new();
    let now = UNIX_EPOCH + UPDATE_START;
    assert!(prepared(&fixture.state, BATCH_ID, "fixture-install", WIN_ID, now).is_ok());
    assert!(
        prepared(
            &fixture.state,
            &BATCH_ID.to_ascii_uppercase(),
            "fixture-install",
            &WIN_ID.to_ascii_uppercase(),
            now
        )
        .is_ok()
    );
    assert!(
        prepared(
            &fixture.state,
            OTHER_BATCH_ID,
            "fixture-install",
            WIN_ID,
            now
        )
        .is_err()
    );
    assert!(prepared(&fixture.state, BATCH_ID, "other-install", WIN_ID, now).is_err());
    assert!(
        prepared(
            &fixture.state,
            BATCH_ID,
            "fixture-install",
            OTHER_WIN_ID,
            now
        )
        .is_err()
    );
}

#[test]
// 批次发起和新建窗口都在同一检查时段才会等待更新。
fn batch_checks_both_request_and_creation_times() {
    let fixture = Fixture::new();
    let now = UNIX_EPOCH + UPDATE_START;
    let prepared_week = |time| {
        prepared(&fixture.state, BATCH_ID, "fixture-install", WIN_ID, time)
            .unwrap()
            .2
    };
    assert!(prepared_week(now).is_some());
    assert_eq!(
        prepared_week(now + Duration::from_secs(2 * 60 * 60)),
        prepared_week(now)
    );
    assert!(prepared_week(now + Duration::from_secs(17 * 60 * 60)).is_none());
    fixture
        .state
        .3
        .lock()
        .unwrap()
        .as_mut()
        .unwrap()
        .update_week = UpdateWeek::at(now - Duration::from_secs(1));
    assert!(prepared_week(now).is_none());
}

#[test]
// 官方标记发生变化后旧快照立即失效，不永久跳过资源更新。
fn version_change_invalidates_preparation() {
    let fixture = Fixture::new();
    fs::write(fixture.root.join("bin/onmyoji.exe"), b"new-fixture-version").unwrap();
    assert!(
        prepared(
            &fixture.state,
            BATCH_ID,
            "fixture-install",
            WIN_ID,
            UNIX_EPOCH
        )
        .is_err()
    );
    let engine_fixture = Fixture::new();
    fs::write(engine_fixture.root.join("bin/bin_version"), b"2475866").unwrap();
    assert!(
        prepared(
            &engine_fixture.state,
            BATCH_ID,
            "fixture-install",
            WIN_ID,
            UNIX_EPOCH
        )
        .is_err()
    );
}

#[test]
// 启动模板改变也要失效，不能在同一批继续使用旧公共准备上下文。
fn startup_template_change_invalidates_preparation() {
    let fixture = Fixture::new();
    fs::write(fixture.root.join("neox.xml"), b"new startup template").unwrap();
    assert!(
        prepared(
            &fixture.state,
            BATCH_ID,
            "fixture-install",
            WIN_ID,
            UNIX_EPOCH
        )
        .is_err()
    );
}

#[test]
// 过期批次不能再消费；旧 token 的迟到清理不能释放另一个批次。
fn expires_and_only_releases_matching_token() {
    let fixture = Fixture::new();
    fixture.state.3.lock().unwrap().as_mut().unwrap().prepared =
        Instant::now() - BATCH_LIFETIME - Duration::from_secs(1);
    assert!(
        prepared(
            &fixture.state,
            BATCH_ID,
            "fixture-install",
            WIN_ID,
            UNIX_EPOCH
        )
        .is_err()
    );
    release(&fixture.state, OTHER_BATCH_ID).unwrap();
    assert!(fixture.state.3.lock().unwrap().is_some());
    release(&fixture.state, &BATCH_ID.to_ascii_uppercase()).unwrap();
    assert!(fixture.state.3.lock().unwrap().is_none());
}
