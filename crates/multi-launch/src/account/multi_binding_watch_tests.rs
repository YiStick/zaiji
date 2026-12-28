// 验证自动监听的稳定身份、新请求结果、一分钟提醒条件和精准进程终止。
use crate::{
    multi_account_process,
    multi_account_store::{AccountRecord, AccountRole},
    multi_binding_reader, multi_binding_state,
    multi_binding_watch::StableRole,
};
use std::{
    os::windows::process::CommandExt,
    process::{Command, Stdio},
};

// 模拟不包含登录资料的待绑定记录。
fn record() -> AccountRecord {
    AccountRecord {
        id: "test".into(),
        label: "测试".into(),
        role: None,
        active: None,
        expected_role: None,
        binding_window_id: Some("window".into()),
        binding_verified: false,
        auto_label: true,
        binding_logged_in: false,
        binding_closed: false,
        binding_reminded: false,
        binding_error: None,
    }
}

// 无角色、身份变化或中间丢失都会重置稳定判断。
#[test]
fn requires_two_consecutive_valid_roles() {
    let mut stable = StableRole::default();
    let first = AccountRole {
        old_server_id: None,
        name: "角色".into(),
        server_id: 10017,
        short_id: 12,
    };
    let second = AccountRole {
        old_server_id: None,
        name: "同名角色".into(),
        server_id: 10022,
        short_id: 12,
    };
    assert!(!stable.observe(None));
    assert!(!stable.observe(Some(&first)));
    assert!(!stable.observe(Some(&second)));
    assert!(stable.observe(Some(&second)));
    assert!(!stable.observe(None));
    assert!(!stable.observe(Some(&second)));
}

// 游戏启动阶段的模块变化继续等待，权限不足和其他运行失败不能被吞掉。
#[test]
fn only_known_startup_errors_are_retried() {
    for error in [
        "枚举目标模块: invalid length (os error 24)",
        "模块变化 (os error 299)",
        "桥接运行失败，错误码 3",
    ] {
        assert!(multi_binding_reader::is_transient(error));
    }
    for error in [
        "拒绝访问 (os error 5)",
        "桥接运行失败，错误码 30",
        "桥接 DLL 未加载成功",
    ] {
        assert!(!multi_binding_reader::is_transient(error));
    }
}

// 登录、已提醒或已完成后都不再提示扫码。
#[test]
fn reminds_only_unfinished_unread_login_attempt() {
    let mut pending = record();
    assert!(multi_binding_state::reminder_needed(&pending));
    pending.binding_reminded = true;
    assert!(!multi_binding_state::reminder_needed(&pending));
    pending.binding_reminded = false;
    pending.binding_logged_in = true;
    assert!(!multi_binding_state::reminder_needed(&pending));
    pending.binding_logged_in = false;
    pending.binding_verified = true;
    assert!(!multi_binding_state::reminder_needed(&pending));
}

// 旧请求、其他 PID 和无效字段不能触发成功或关闭窗口。
#[test]
fn rejects_stale_or_invalid_identity_results() {
    let mut value = serde_json::json!({"pid":12,"request":"new","ready":true,"role":{"name":"角色","server_id":10017,"short_id":345}});
    assert!(multi_binding_reader::parse(12, "old", &value).is_err());
    assert!(multi_binding_reader::parse(13, "new", &value).is_err());
    assert!(
        multi_binding_reader::parse(12, "new", &value)
            .unwrap()
            .is_some()
    );
    value["ready"] = false.into();
    assert!(
        multi_binding_reader::parse(12, "new", &value)
            .unwrap()
            .is_none()
    );
    let dirty = serde_json::json!({"pid":12,"request":"new","ready":true,"role":{"name":"晴明\u{0007}\n","server_id":10017,"short_id":345}});
    let parsed = multi_binding_reader::parse(12, "new", &dirty)
        .unwrap()
        .unwrap();
    assert_eq!(parsed.name, "晴明");
    let generated_label = crate::multi_account_names::label("神乐\u{0000}\r\n", 10017, None);
    assert!(crate::multi_account_store::validate_label(&generated_label).is_ok());

    let only_ctrl = serde_json::json!({"pid":12,"request":"new","ready":true,"role":{"name":"\n\t\u{0007}","server_id":10017,"short_id":345}});
    assert!(multi_binding_reader::parse(12, "new", &only_ctrl).is_err());
}

#[test]
fn shutdown_interrupts_watch_cancel_signal_immediately() {
    let state = crate::multi_binding_watch::BindingWatchState::default();
    let (sig, rem_sig) = state.try_register("k1".into()).unwrap();
    assert!(state.try_register("k1".into()).is_none());
    let waiter = sig.clone();
    let rem_waiter = rem_sig.clone();
    let began = std::time::Instant::now();
    let th = std::thread::spawn(move || waiter.wait_for(std::time::Duration::from_secs(60)));
    let rem_th =
        std::thread::spawn(move || rem_waiter.wait_for(std::time::Duration::from_secs(60)));
    std::thread::sleep(std::time::Duration::from_millis(20));
    state.shutdown();
    assert!(th.join().unwrap() && rem_th.join().unwrap());
    assert!(began.elapsed() < std::time::Duration::from_secs(2));
}

// 两个同名测试进程中只结束经身份核实的目标，伪造创建时间会被拒绝。
#[test]
fn termination_uses_the_exact_process_not_the_executable_name() {
    let spawn = || {
        Command::new("C:/Windows/System32/WindowsPowerShell/v1.0/powershell.exe")
            .args(["-NoProfile", "-Command", "Start-Sleep -Seconds 30"])
            .creation_flags(0x08000000)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .unwrap()
    };
    let mut bound = spawn();
    let mut ordinary = spawn();
    let identity = multi_account_process::inspect(bound.id(), "bound-window".into())
        .unwrap()
        .unwrap();
    let mut wrong = identity.clone();
    wrong.created += 1;
    assert!(multi_account_process::terminate(&wrong).is_err());
    assert!(bound.try_wait().unwrap().is_none());
    multi_account_process::terminate(&identity).unwrap();
    assert!(bound.wait().unwrap().code().is_some());
    assert!(ordinary.try_wait().unwrap().is_none());
    ordinary.kill().unwrap();
    ordinary.wait().unwrap();
}
