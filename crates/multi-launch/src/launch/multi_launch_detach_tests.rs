//! Windows 进程隔离与作业脱离模块的单元测试与真实 Job 存活验收。
use super::*;
use crate::{multi_account_process, multi_managed_process::ManagedProcess};
use std::time::Duration;
use windows_sys::Win32::System::Threading::ABOVE_NORMAL_PRIORITY_CLASS;

#[path = "multi_launch_detach_job_fixture.rs"]
mod job_fixture;

use job_fixture::{
    ProcessGuard, harmless_ping_command, process_priority_class, run_helper_entry,
    run_helper_in_job,
};

#[test]
fn job_spawn_helper_entry() {
    run_helper_entry();
}

#[test]
fn game_and_background_creation_flags_combine_all_bits_without_overwrite() {
    let normal_breakaway = game_creation_flags(LaunchPriority::Normal, true);
    assert_eq!(
        normal_breakaway,
        CREATE_NEW_PROCESS_GROUP | DETACHED_PROCESS | CREATE_BREAKAWAY_FROM_JOB
    );
    assert_eq!(normal_breakaway & ABOVE_NORMAL_PRIORITY_CLASS, 0);
    assert_eq!(normal_breakaway & CREATE_NO_WINDOW, 0);

    let above_breakaway = game_creation_flags(LaunchPriority::AboveNormal, true);
    assert_eq!(
        above_breakaway,
        CREATE_NEW_PROCESS_GROUP
            | DETACHED_PROCESS
            | ABOVE_NORMAL_PRIORITY_CLASS
            | CREATE_BREAKAWAY_FROM_JOB
    );
    let above_fallback = game_creation_flags(LaunchPriority::AboveNormal, false);
    assert_eq!(
        above_fallback,
        CREATE_NEW_PROCESS_GROUP | DETACHED_PROCESS | ABOVE_NORMAL_PRIORITY_CLASS
    );

    assert_eq!(
        background_creation_flags(true),
        CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP | CREATE_BREAKAWAY_FROM_JOB
    );
    assert_eq!(
        background_creation_flags(false),
        CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP
    );
}

#[test]
fn spawn_with_retry_degrades_only_on_access_denied() {
    let primary = game_creation_flags(LaunchPriority::AboveNormal, true);
    let fallback = game_creation_flags(LaunchPriority::AboveNormal, false);
    let mut seen = Vec::new();
    let value = spawn_with_retry(primary, fallback, |flags| {
        seen.push(flags);
        if seen.len() == 1 {
            Err(io::Error::from_raw_os_error(ERROR_ACCESS_DENIED))
        } else {
            Ok("fallback-ok")
        }
    })
    .expect("ERROR_ACCESS_DENIED 应自动降级并成功");
    assert_eq!(value, "fallback-ok");
    assert_eq!(seen, vec![primary, fallback]);

    let mut non_denied_attempts = 0;
    let err = spawn_with_retry(primary, fallback, |_| -> io::Result<()> {
        non_denied_attempts += 1;
        Err(io::Error::from_raw_os_error(2))
    })
    .expect_err("非拒绝错误不应重试");
    assert_eq!(non_denied_attempts, 1);
    assert_eq!(err.raw_os_error(), Some(2));
}

#[test]
fn spawn_detached_background_detaches_stdio_and_dropping_managed_process_keeps_child_alive() {
    let mut command = harmless_ping_command();
    let child = spawn_detached_background(&mut command).expect("后台脱离拉起失败");
    assert!(child.stdin.is_none());
    assert!(child.stdout.is_none());
    assert!(child.stderr.is_none());
    let identity = multi_account_process::inspect(child.id(), String::new())
        .expect("查询测试子进程身份失败")
        .expect("测试子进程已退出");
    let guard = ProcessGuard(identity.clone());
    let mut managed = ManagedProcess {
        child: Some(child),
        identity: identity.clone(),
        recovered: false,
    };
    assert!(managed.running().expect("核实托管状态失败"));
    drop(managed);
    std::thread::sleep(Duration::from_millis(120));
    assert!(multi_account_process::is_running(&identity).expect("查询脱离存活失败"));
    drop(guard);
}

#[test]
fn detached_game_survives_parent_job_close_and_keeps_priority() {
    let (mut job, mut helper, grandchild, in_job) = run_helper_in_job("game_above_normal", true);
    assert!(!in_job, "带 BREAKAWAY_OK 的作业内子进程应成功脱离该作业");
    assert_eq!(
        process_priority_class(grandchild.0.pid),
        ABOVE_NORMAL_PRIORITY_CLASS
    );
    job.close();
    let _ = helper.wait();
    std::thread::sleep(Duration::from_millis(150));
    assert!(
        multi_account_process::is_running(&grandchild.0).expect("核实脱离进程存活失败"),
        "关闭父作业后脱离的游戏测试进程必须继续存活"
    );
    drop(grandchild);
}

#[test]
fn detached_background_survives_parent_job_close() {
    let (mut job, mut helper, grandchild, in_job) = run_helper_in_job("background", true);
    assert!(!in_job, "后台监护进程在允许 breakaway 的作业内应成功脱离");
    job.close();
    let _ = helper.wait();
    std::thread::sleep(Duration::from_millis(150));
    assert!(
        multi_account_process::is_running(&grandchild.0).expect("核实后台监护存活失败"),
        "关闭父作业后后台监护进程必须继续存活"
    );
    drop(grandchild);
}

#[test]
fn detached_game_falls_back_gracefully_inside_restricted_job() {
    let (mut job, mut helper, grandchild, in_job) = run_helper_in_job("game_normal", false);
    assert!(in_job, "受限作业内降级拉起应继续留在受限作业中且启动成功");
    assert!(multi_account_process::is_running(&grandchild.0).expect("核实降级子进程存活失败"));
    job.close();
    let _ = helper.wait();
    drop(grandchild);
}
