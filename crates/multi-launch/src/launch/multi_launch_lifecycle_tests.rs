//! 多开启动生命周期回归测试：覆盖 `H-06` 句柄修剪、`H-10` 短锁关闭、`H-11` 双程序名与 `M-14` 大小写归一化。

use super::*;
use crate::{
    multi_creation_command,
    multi_creation_control::CreationState,
    multi_creation_protocol::{CreationEntry, CreationInput},
    multi_managed_process::ManagedProcess,
    storage::safe_remove::safe_remove_tree,
};
use std::{
    fs,
    os::windows::process::CommandExt,
    process::{Command, Stdio},
    time::{SystemTime, UNIX_EPOCH},
};

#[test]
fn check_root_and_binary_resolver_accept_onmyoji_future_exe() {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let root =
        std::env::temp_dir().join(format!("zaiji-future-root-{}-{stamp}", std::process::id()));
    fs::create_dir_all(root.join("bin")).unwrap();
    fs::write(root.join("Launch.exe"), b"stub").unwrap();
    fs::write(root.join("bin/onmyoji_future.exe"), b"future-engine").unwrap();

    assert!(check_root(&root).is_ok());
    assert!(
        resolve_game_binary(&root)
            .unwrap()
            .ends_with("bin/onmyoji_future.exe")
    );
    let _ = safe_remove_tree(&root, &std::env::temp_dir());
}

#[test]
fn exited_and_force_closed_processes_release_child_handles_and_prune_launch_state() {
    let state = LaunchState::default();
    let wid_exited = "11111111-1111-4111-8111-111111111111";
    let mut short_child = Command::new("cmd.exe")
        .args(["/C", "exit", "0"])
        .creation_flags(0x0800_0000)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .unwrap();
    let pid_exited = short_child.id();
    let _ = short_child.wait();
    state.0.lock().unwrap().insert(
        wid_exited.to_owned(),
        ManagedProcess {
            child: Some(short_child),
            identity: multi_account_process::AccountProcess {
                pid: pid_exited,
                created: 1,
                image: r"C:\Game\bin\onmyoji.exe".into(),
                window_id: wid_exited.into(),
            },
            recovered: false,
        },
    );
    assert!(state.running_processes().unwrap().is_empty());
    assert!(state.0.lock().unwrap().is_empty());

    let wid_live = "22222222-2222-4222-8222-222222222222";
    let sleeper = Command::new("C:/Windows/System32/WindowsPowerShell/v1.0/powershell.exe")
        .args(["-NoProfile", "-Command", "Start-Sleep -Seconds 30"])
        .creation_flags(0x0800_0000)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .unwrap();
    let identity = multi_account_process::inspect(sleeper.id(), wid_live.into())
        .unwrap()
        .unwrap();
    state.0.lock().unwrap().insert(
        wid_live.to_owned(),
        ManagedProcess {
            child: Some(sleeper),
            identity,
            recovered: false,
        },
    );
    force_close_instance(wid_live.to_ascii_uppercase(), &state).unwrap();
    assert!(state.0.lock().unwrap().is_empty());
    let status = instance_status(wid_live.into(), &state).unwrap();
    assert!(!status.running);
}

#[test]
fn creation_state_and_batch_validation_normalize_mixed_case_uuids() {
    let creation = CreationState::default();
    let upper = "AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA";
    let lower = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    let lease = creation.begin(upper).unwrap();
    assert!(creation.begin(lower).is_err());
    assert!(creation.cancel(lower).unwrap());
    assert!(lease.flag.load(std::sync::atomic::Ordering::Acquire));
    drop(lease);
    assert!(creation.begin(lower).is_ok());

    let dup_input = CreationInput {
        token: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb".into(),
        root: r"C:\Game".into(),
        high_dpi: true,
        group_size: 2,
        stagger_ms: 50,
        priority: Default::default(),
        entries: vec![
            CreationEntry {
                id: upper.into(),
                account_id: None,
                width: 960,
                height: 540,
            },
            CreationEntry {
                id: lower.into(),
                account_id: None,
                width: 960,
                height: 540,
            },
        ],
    };
    assert!(multi_creation_command::validate(&dup_input).is_err());
}
