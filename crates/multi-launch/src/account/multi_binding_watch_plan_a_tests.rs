//! 扫码绑定方案 A（无缝保留窗口零强杀）、`shutdown` 真阻塞回收与单槽锁文件回归测试。

use crate::{
    multi_account_process,
    multi_account_store::{self as store, AccountFile, AccountRecord},
    multi_binding_reader,
    multi_binding_watch::{BindingWatchState, CancelSignal, start},
    runtime::{
        BindingReaderLocator, BindingReaderPaths, MultiServices, NoopEventSink, StoragePaths,
    },
    storage::safe_remove::safe_remove_tree,
};
use std::{
    fs,
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

struct KillChildGuard(Child);
impl Drop for KillChildGuard {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

struct StubReaderLocator {
    paths: BindingReaderPaths,
}
impl BindingReaderLocator for StubReaderLocator {
    fn resolve(&self) -> Result<BindingReaderPaths, String> {
        Ok(self.paths.clone())
    }
}

// 生成按进程与纳秒戳隔离的临时测试目录路径。
fn temp_case_dir(tag: &str) -> PathBuf {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    std::env::temp_dir().join(format!("zaiji-{tag}-{}-{stamp}", std::process::id()))
}

#[test]
fn verified_binding_keeps_game_process_running_and_uses_single_lock_file() {
    let root = temp_case_dir("bind-plana");
    let app_data = root.join("app-data");
    let reader_dir = root.join("reader");
    fs::create_dir_all(&app_data).unwrap();
    fs::create_dir_all(&reader_dir).unwrap();

    let fake_game_exe = root.join("onmyoji_future.exe");
    let ping = Path::new(&std::env::var_os("SystemRoot").unwrap()).join("System32/ping.exe");
    fs::copy(ping, &fake_game_exe).unwrap();
    let mut game_guard = KillChildGuard(
        Command::new(&fake_game_exe)
            .args(["-t", "127.0.0.1"])
            .creation_flags(0x0800_0000)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .unwrap(),
    );
    let game_pid = game_guard.0.id();

    // 编写无 BOM UTF-8 假 launcher.cmd：使用 .NET WriteAllText 输出零 BOM 角色 JSON 结果。
    let launcher_cmd = reader_dir.join("fake-launcher.cmd");
    let agent_stub = reader_dir.join("identity-agent.py");
    fs::write(&agent_stub, b"# stub").unwrap();
    let req_file = reader_dir.join(format!("identity-request-{game_pid}.json"));
    let res_file = reader_dir.join(format!("identity-result-{game_pid}.json"));
    let ps1_file = reader_dir.join("writer.ps1");
    fs::write(
        &ps1_file,
        format!(
            "$req = (Get-Content -Raw -LiteralPath '{}' | ConvertFrom-Json).request\r\n$out = '{{\"pid\":{game_pid},\"request\":\"' + $req + '\",\"ready\":true,\"role\":{{\"name\":\"Qingming\",\"server_id\":10001,\"short_id\":8888}}}}'\r\n[System.IO.File]::WriteAllText('{}', $out)\r\n",
            req_file.display(),
            res_file.display()
        ),
    )
    .unwrap();
    let batch_script = format!(
        "@echo off\r\npowershell -NoProfile -ExecutionPolicy Bypass -File \"{}\"\r\n",
        ps1_file.display()
    );
    fs::write(&launcher_cmd, batch_script).unwrap();

    let acct_id = "11111111-1111-4111-8111-111111111111";
    let win_id = "22222222-2222-4222-8222-222222222222";
    let target = multi_account_process::inspect(game_pid, win_id.into())
        .unwrap()
        .unwrap();
    let paths = StoragePaths::new(app_data.clone(), None, app_data.join("audio"));
    #[rustfmt::skip]
    let r_paths = BindingReaderPaths { root: reader_dir.clone(), launcher: launcher_cmd, identity_agent: agent_stub };
    let services = MultiServices::new(
        paths,
        Arc::new(NoopEventSink),
        Arc::new(StubReaderLocator { paths: r_paths }),
    );
    let acct_root = store::root(&services.paths);
    #[rustfmt::skip]
    let init_rec = AccountRecord {
        id: acct_id.into(), label: "我的斗技号".into(), role: None, active: Some(target.clone()),
        expected_role: None, binding_window_id: Some(win_id.into()), binding_verified: false,
        auto_label: false, binding_logged_in: false, binding_closed: false,
        binding_reminded: false, binding_error: None,
    };
    let doc = AccountFile {
        version: 1,
        accounts: vec![init_rec],
    };
    store::save(&acct_root, &doc).unwrap();

    start(services.clone(), acct_id.into(), win_id.into());
    let deadline = Instant::now() + Duration::from_secs(15);
    loop {
        let loaded = store::load(&acct_root).unwrap();
        let rec = &loaded.accounts[0];
        if rec.binding_verified && !services.binding_watch.is_watching(acct_id, win_id) {
            assert!(!rec.binding_closed);
            assert_eq!(rec.label, "我的斗技号");
            assert_eq!(rec.role.as_ref().unwrap().short_id, 8888);
            assert!(rec.active.is_some());
            break;
        }
        assert!(Instant::now() < deadline, "等待扫码绑定完成超时");
        std::thread::sleep(Duration::from_millis(100));
    }

    // 核心断言（M-19 方案 A）：游戏进程绝未被 TerminateProcess 强杀，依然健康运行！
    assert!(game_guard.0.try_wait().unwrap().is_none());
    assert!(multi_account_process::is_running(&target).unwrap());
    // 核心断言（L-04）：仅使用固定单槽锁文件，未生成按 PID 泄漏的锁文件。
    assert!(reader_dir.join("identity-reader.lock").is_file());
    let legacy_lock = reader_dir.join(format!("identity-{game_pid}.lock"));
    assert!(!legacy_lock.exists());

    services.binding_watch.shutdown();
    drop(game_guard);
    let _ = safe_remove_tree(&root, &std::env::temp_dir());
}

#[test]
fn shutdown_joins_unfinished_threads_and_cancels_inflight_reader_child() {
    let dir = temp_case_dir("bind-cancel");
    fs::create_dir_all(&dir).unwrap();
    let slow_cmd = dir.join("slow-launcher.cmd");
    let stub_agent = dir.join("agent.py");
    fs::write(&stub_agent, b"# stub").unwrap();
    fs::write(
        &slow_cmd,
        "@echo off\r\npowershell -NoProfile -Command \"Start-Sleep -Seconds 3\"\r\n",
    )
    .unwrap();

    let state = Arc::new(BindingWatchState::default());
    let (sig, rem_sig) = state.try_register("acct:win".into()).unwrap();
    // 故意先推入 60s 提醒线程句柄，验证 shutdown() 同步唤醒 reminder_cancel 而非死等 60s。
    let rem_handle = std::thread::spawn(move || {
        assert!(rem_sig.wait_for(Duration::from_secs(60)));
    });
    state.push_handle(rem_handle);
    let finished_after_work = Arc::new(AtomicBool::new(false));
    let flag_clone = Arc::clone(&finished_after_work);
    let locator = StubReaderLocator {
        paths: BindingReaderPaths {
            root: dir.clone(),
            launcher: slow_cmd,
            identity_agent: stub_agent,
        },
    };
    let self_proc = multi_account_process::inspect(std::process::id(), "win".into())
        .unwrap()
        .unwrap();
    let sig_worker = Arc::clone(&sig);
    let handle = std::thread::spawn(move || {
        let out = multi_binding_reader::read(&self_proc, &locator, &sig_worker).unwrap();
        assert!(out.is_none());
        std::thread::sleep(Duration::from_millis(60));
        flag_clone.store(true, Ordering::Release);
    });
    state.push_handle(handle);

    std::thread::sleep(Duration::from_millis(120));
    let stop_began = Instant::now();
    state.shutdown();
    // M-07 断言：shutdown 无需苦等 3s 子进程自然结束，毫秒级中断并真正阻塞 join 工作线程收尾。
    assert!(finished_after_work.load(Ordering::Acquire));
    assert!(stop_began.elapsed() < Duration::from_millis(1200));
    let cancel = CancelSignal::default();
    cancel.cancel();
    assert!(cancel.is_cancelled());
    let _ = safe_remove_tree(&dir, &std::env::temp_dir());
}
