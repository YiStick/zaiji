//! 无管理员权限同用户真实子进程 PEB 只读查证测试（复制系统 ping，绝不触碰真实游戏）。

use super::*;
use crate::{
    multi_account_process,
    multi_process_marker::{LaunchMode, canonical_windows_key, inject},
    storage::safe_remove::safe_remove_tree,
};
use std::{
    fs,
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    time::{SystemTime, UNIX_EPOCH},
};

/// 临时测试进程夹具，结束时仅终止自身子进程并清理临时目录。
struct ChildFixture {
    root: PathBuf,
    child: Child,
    cwd: PathBuf,
    profile: PathBuf,
}

impl ChildFixture {
    fn spawn(tag: &str, with_marker: bool) -> Self {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root =
            std::env::temp_dir().join(format!("zaiji-peb-{tag}-{}-{stamp}", std::process::id()));
        let account_id = "11111111-1111-4111-8111-111111111111";
        let window_id = "22222222-2222-4222-8222-222222222222";
        let profile = root.join("multi-accounts").join(account_id).join("profile");
        let cwd = profile.join("game");
        fs::create_dir_all(&cwd).unwrap();
        let image = root.join("onmyoji.exe");
        fs::copy(
            Path::new(&std::env::var_os("SystemRoot").unwrap()).join("System32/ping.exe"),
            &image,
        )
        .unwrap();
        let mut command = Command::new(&image);
        command
            .args(["-t", "127.0.0.1"])
            .current_dir(&cwd)
            .env("USERPROFILE", &profile)
            .env("APPDATA", profile.join("AppData/Roaming"))
            .env("UNRELATED_SECRET_TOKEN", "must-not-leak")
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        if with_marker {
            inject(
                &mut command,
                &root,
                window_id,
                Some(account_id),
                LaunchMode::Account,
            );
        }
        let child = command.spawn().unwrap();
        Self {
            root,
            child,
            cwd,
            profile,
        }
    }
}

impl Drop for ChildFixture {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
        let _ = safe_remove_tree(&self.root, &std::env::temp_dir());
    }
}

/// 验证无管理员权限下准确读出真实子进程 CWD 与白名单环境变量，并自动过滤非白名单敏感键。
#[test]
fn reads_real_child_cwd_and_whitelisted_env_without_admin() {
    let fixture = ChildFixture::spawn("read", true);
    let identity = multi_account_process::inspect(fixture.child.id(), String::new())
        .unwrap()
        .unwrap();

    let PebReadOutcome::Ok(info) = inspect_peb(identity.pid, identity.created, &identity.image)
    else {
        panic!("应成功只读查询同用户子进程 PEB");
    };

    assert_eq!(
        canonical_windows_key(std::path::Path::new(info.current_dir.as_deref().unwrap())),
        canonical_windows_key(&fixture.cwd)
    );
    assert_eq!(
        canonical_windows_key(std::path::Path::new(info.env.get("USERPROFILE").unwrap())),
        canonical_windows_key(&fixture.profile)
    );
    assert_eq!(
        info.env.get(ENV_WINDOW_ID).map(String::as_str),
        Some("22222222-2222-4222-8222-222222222222")
    );
    assert_eq!(
        info.env.get(ENV_ACCOUNT_ID).map(String::as_str),
        Some("11111111-1111-4111-8111-111111111111")
    );
    assert!(!info.env.contains_key("UNRELATED_SECRET_TOKEN"));
}

/// 验证创建时间不匹配或子进程退出后返回 `Exited`，杜绝 PID 复用误读。
#[test]
fn rejects_mismatched_created_time_and_exited_process() {
    let mut fixture = ChildFixture::spawn("exit", false);
    let identity = multi_account_process::inspect(fixture.child.id(), String::new())
        .unwrap()
        .unwrap();

    assert_eq!(
        inspect_peb(identity.pid, identity.created + 1, &identity.image),
        PebReadOutcome::Exited
    );

    fixture.child.kill().unwrap();
    fixture.child.wait().unwrap();
    assert_eq!(
        inspect_peb(identity.pid, identity.created, &identity.image),
        PebReadOutcome::Exited
    );
}
