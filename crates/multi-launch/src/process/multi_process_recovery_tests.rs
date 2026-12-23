// 用独立测试进程核实跨状态恢复、身份失效和记录保护，不操作用户的游戏。
use super::*;
use crate::multi_managed_process::ManagedProcess;
use std::{
    process::{Child, Command, Stdio},
    time::{SystemTime, UNIX_EPOCH},
};

#[path = "multi_process_update_tests.rs"]
mod update_tests;

// 测试持有临时目录和自建进程，结束时只关闭自身句柄并清理该目录。
struct Fixture {
    root: PathBuf,
    child: Child,
}

impl Fixture {
    // 复制系统 ping 作为无窗口长驻测试程序，不启动任何真实游戏。
    fn new() -> Self {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root =
            std::env::temp_dir().join(format!("yys-process-test-{}-{stamp}", std::process::id()));
        fs::create_dir(&root).unwrap();
        let image = root.join("onmyoji.exe");
        fs::copy(
            Path::new(&std::env::var_os("SystemRoot").unwrap()).join("System32/ping.exe"),
            &image,
        )
        .unwrap();
        let child = Command::new(image)
            .args(["-t", "127.0.0.1"])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .unwrap();
        Self { root, child }
    }

    // 从系统读取真实创建时间和路径，模拟启动后的持久记录。
    fn record(&self) -> AccountProcess {
        multi_account_process::inspect(
            self.child.id(),
            "11111111-1111-4111-8111-111111111111".into(),
        )
        .unwrap()
        .unwrap()
    }
}

impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
        let _ = fs::remove_dir_all(&self.root);
    }
}

#[test]
fn persisted_process_survives_multiple_manager_restarts_and_can_be_closed() {
    let fixture = Fixture::new();
    let untouched = Fixture::new();
    let original = fixture.record();
    let _lock = lock(&fixture.root).unwrap();
    let mut file = load(&fixture.root).unwrap();
    file.processes = vec![original.clone()];
    save(&fixture.root, &file).unwrap();
    for _ in 0..2 {
        let restored = live(load(&fixture.root).unwrap().processes).unwrap();
        let identity = restored.get(&original.window_id).unwrap().clone();
        let mut process = ManagedProcess {
            child: None,
            identity,
            recovered: true,
        };
        assert!(process.running().unwrap());
        assert!(process.recovered);
        assert_eq!(process.identity.pid, original.pid);
        // 模拟客户端状态销毁，不能关闭游戏进程。
        drop(process);
    }
    let mut process = ManagedProcess {
        child: None,
        identity: original,
        recovered: true,
    };
    process.terminate().unwrap();
    assert!(
        live(load(&fixture.root).unwrap().processes)
            .unwrap()
            .is_empty()
    );
    assert!(multi_account_process::is_running(&untouched.record()).unwrap());
}

// 用系统快照中的受保护进程模拟旧 PID 被复用，验证整批恢复仍保留有效窗口。
#[test]
fn a_reused_protected_pid_does_not_abort_window_recovery() {
    // system 仅作只读查询目标。Windows 拒绝为 System 进程打开进程句柄。
    let system = crate::multi_process_snapshot::process_snapshot()
        .unwrap()
        .into_iter()
        .find(|entry| {
            entry
                .image_name
                .as_deref()
                .is_some_and(|name| name.eq_ignore_ascii_case("System"))
        })
        .expect("系统进程应在快照中");
    // original 来自本测试的有效窗口记录，stale 模拟另一窗口的上次运行记录。
    let fixture = Fixture::new();
    let original = fixture.record();
    let stale = AccountProcess {
        pid: system.pid,
        window_id: "22222222-2222-4222-8222-222222222222".into(),
        ..original.clone()
    };
    let restored = live(vec![stale, original.clone()]).unwrap();
    assert_eq!(restored.len(), 1);
    assert_eq!(restored[&original.window_id].pid, original.pid);
}

#[test]
fn reused_pid_wrong_image_and_conflicting_ownership_are_not_adopted() {
    let fixture = Fixture::new();
    let original = fixture.record();
    let mut changed = original.clone();
    changed.created += 1;
    assert!(live(vec![changed.clone()]).unwrap().is_empty());
    let mut process = ManagedProcess {
        child: None,
        identity: changed,
        recovered: true,
    };
    assert!(process.terminate().is_err());
    assert!(multi_account_process::is_running(&original).unwrap());
    changed = original.clone();
    changed.image = fixture
        .root
        .join("other/onmyoji.exe")
        .to_string_lossy()
        .into_owned();
    assert!(live(vec![changed]).unwrap().is_empty());
    changed = original.clone();
    changed.window_id = "22222222-2222-4222-8222-222222222222".into();
    assert!(live(vec![original.clone(), changed]).is_err());
    assert_eq!(live(vec![original.clone(), original]).unwrap().len(), 1);
}

#[test]
fn corrupt_or_unknown_records_are_reported_and_kept() {
    let fixture = Fixture::new();
    let path = fixture.root.join("processes.json");
    for bytes in [
        b"broken".as_slice(),
        br#"{"version":2,"processes":[]}"#.as_slice(),
    ] {
        fs::write(&path, bytes).unwrap();
        assert!(load(&fixture.root).is_err());
        assert_eq!(fs::read(&path).unwrap(), bytes);
    }
}
