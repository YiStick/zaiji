// 用受控替身回放两阶段更新（PatchCloud + 引擎 bin_patch 自重启），不操作真实游戏进程。
use super::{UpdateOutcome, UpdateStage, wait_with};
use crate::multi_game_update::multi_update_log::UpdateLog;
use std::{
    fs::{self, File},
    io::Write,
    time::Duration,
};

#[path = "multi_update_watch_fixture.rs"]
mod fixture;
use fixture::{
    CLOSED, DOWNLOAD, ENGINE_PLIST, LOGIN, LogFixture, RELOAD, SKIP, START, SUCCESS,
    ScriptedMonitor, ScriptedState, fake_process,
};

// 复现周三事故：PatchCloud 完成后立即触发引擎更新，必须等到 Launch.exe 替换并重启进登录界面。
#[test]
fn waits_through_patch_cloud_and_engine_restart_before_reporting_updated() {
    let fixture = LogFixture::new();
    let mut log = UpdateLog::capture(&fixture.0).unwrap();
    let first = fake_process(100, 10);
    let second = fake_process(200, 20);
    fixture.write_log(
        "log.txt",
        &[
            b"[07:42:45.992] M [CLIENT] first\r\n",
            START,
            DOWNLOAD,
            SUCCESS,
            RELOAD,
            CLOSED,
            ENGINE_PLIST,
        ],
    );
    let log_dir = fixture.0.clone();
    let restarted = second.clone();
    let mut monitor = ScriptedMonitor {
        state: ScriptedState {
            running_pid: Some(100),
            ..Default::default()
        },
        advance: move |state: &mut ScriptedState| match state.step {
            1 => {
                state.patch_activity = true;
                state.pending_patch = true;
            }
            2 => {
                state.running_pid = None;
                state.launcher_running = true;
            }
            3 => {
                state.launcher_running = false;
                state.pending_patch = false;
                state.engine_changed = true;
                state.running_pid = Some(200);
                state.restarted = Some(restarted.clone());
                let _ = fs::rename(
                    log_dir.join("Documents/log/log.txt"),
                    log_dir.join("Documents/log/log_old_0.txt"),
                );
                let mut file = File::create(log_dir.join("Documents/log/log.txt")).unwrap();
                for line in [
                    b"[07:45:40.000] M [CLIENT] second\r\n".as_slice(),
                    START,
                    SKIP,
                    SUCCESS,
                    RELOAD,
                    CLOSED,
                    ENGINE_PLIST,
                    LOGIN,
                ] {
                    file.write_all(line).unwrap();
                }
            }
            _ => {}
        },
    };
    let mut stages = Vec::new();
    let result = wait_with(
        &mut log,
        &first,
        &mut monitor,
        &mut |stage| stages.push(stage),
        Duration::from_secs(5),
        Duration::from_secs(10),
        Duration::from_secs(2),
    )
    .unwrap();
    assert_eq!(stages, vec![UpdateStage::Checking, UpdateStage::Updating]);
    assert_eq!(result.outcome, UpdateOutcome::Updated);
    assert_eq!(result.process.pid, 200);
}

// Launch.exe 拷贝失败退出且 bin_patch 仍有未应用文件时，必须明确报错且不放行。
#[test]
fn fails_when_engine_handoff_ends_with_pending_bin_patch() {
    let fixture = LogFixture::new();
    let mut log = UpdateLog::capture(&fixture.0).unwrap();
    let first = fake_process(100, 10);
    fixture.write_log(
        "log.txt",
        &[START, SKIP, SUCCESS, RELOAD, CLOSED, ENGINE_PLIST],
    );
    let mut monitor = ScriptedMonitor {
        state: ScriptedState {
            running_pid: Some(100),
            patch_activity: true,
            pending_patch: true,
            ..Default::default()
        },
        advance: |state: &mut ScriptedState| {
            if state.step == 1 {
                state.running_pid = None;
            }
        },
    };
    let error = wait_with(
        &mut log,
        &first,
        &mut monitor,
        &mut |_| {},
        Duration::from_secs(5),
        Duration::from_secs(10),
        Duration::ZERO,
    )
    .err()
    .unwrap();
    assert!(error.contains("bin_patch"));
}

// 无引擎更新且无资源更新时，进入登录界面后返回 Current 并保留原首窗进程。
#[test]
fn returns_current_only_after_login_ui_opens() {
    let fixture = LogFixture::new();
    let mut log = UpdateLog::capture(&fixture.0).unwrap();
    let first = fake_process(100, 10);
    fixture.write_log(
        "log.txt",
        &[START, SKIP, SUCCESS, RELOAD, CLOSED, ENGINE_PLIST, LOGIN],
    );
    let mut monitor = ScriptedMonitor {
        state: ScriptedState {
            running_pid: Some(100),
            ..Default::default()
        },
        advance: |_: &mut ScriptedState| {},
    };
    let result = wait_with(
        &mut log,
        &first,
        &mut monitor,
        &mut |_| {},
        Duration::from_secs(5),
        Duration::from_secs(10),
        Duration::from_secs(2),
    )
    .unwrap();
    assert_eq!(result.outcome, UpdateOutcome::Current);
    assert_eq!(result.process.pid, 100);
}

// 无引擎更新迹象时首窗主动退出，不进入盲目 handoff 轮询接管其他进程，立即报告首窗已关闭。
#[test]
fn does_not_enter_handoff_when_window_closes_without_engine_update_signals() {
    let fixture = LogFixture::new();
    let mut log = UpdateLog::capture(&fixture.0).unwrap();
    let first = fake_process(100, 10);
    fixture.write_log("log.txt", &[START]);
    let mut monitor = ScriptedMonitor {
        state: ScriptedState {
            running_pid: None,
            ..Default::default()
        },
        advance: |_: &mut ScriptedState| {},
    };
    let err = wait_with(
        &mut log,
        &first,
        &mut monitor,
        &mut |_| {},
        Duration::from_secs(5),
        Duration::from_secs(5),
        Duration::from_secs(5),
    )
    .err()
    .unwrap();
    assert!(err.contains("首窗已退出"));
}
