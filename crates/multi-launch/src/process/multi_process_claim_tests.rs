//! 零猜测确定性进程认领、冲突拒绝、外部进程隔离与快照/备份冷启动自愈测试。

use super::*;
use crate::{
    multi_account_store as accounts,
    multi_process_marker::inject,
    multi_process_recovery::{ClaimRequest, claim_processes, restore},
    runtime::{MultiServices, StoragePaths},
    storage::{config_snapshot, safe_remove::safe_remove_tree},
};
use std::{
    fs,
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::Arc,
    time::{SystemTime, UNIX_EPOCH},
};

/// 临时多开测试沙盒：管理自建伪装 `onmyoji.exe` 子进程，绝不触碰真实游戏。
struct ClaimSandbox {
    root: PathBuf,
    app_data: PathBuf,
    backup_dir: PathBuf,
    image: PathBuf,
    children: Vec<Child>,
}

impl ClaimSandbox {
    fn new(tag: &str) -> Self {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root =
            std::env::temp_dir().join(format!("zaiji-claim-{tag}-{}-{stamp}", std::process::id()));
        let app_data = root.join("app-data");
        let backup_dir = root.join("backup");
        fs::create_dir_all(&app_data).unwrap();
        let image = root.join("onmyoji.exe");
        let ping = Path::new(&std::env::var_os("SystemRoot").unwrap()).join("System32/ping.exe");
        fs::copy(ping, &image).unwrap();
        Self {
            root,
            app_data,
            backup_dir,
            image,
            children: Vec::new(),
        }
    }

    fn services(&self) -> MultiServices {
        let paths = StoragePaths::new(self.app_data.clone(), None, self.app_data.join("audio"))
            .with_backup_dir(Some(self.backup_dir.clone()));
        MultiServices::new(
            paths,
            Arc::new(crate::runtime::NoopEventSink),
            Arc::new(crate::runtime::NoopBindingReaderLocator),
        )
    }

    fn spawn_account(&mut self, account_id: &str, window_id: Option<&str>) -> u32 {
        let profile = self
            .app_data
            .join("multi-accounts")
            .join(account_id)
            .join("profile");
        let game = profile.join("game");
        fs::create_dir_all(profile.join("AppData/Roaming")).unwrap();
        fs::create_dir_all(&game).unwrap();
        let mut command = Command::new(&self.image);
        command
            .args(["-t", "127.0.0.1"])
            .current_dir(&game)
            .env("USERPROFILE", &profile)
            .env("APPDATA", profile.join("AppData/Roaming"))
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        if let Some(wid) = window_id {
            inject(
                &mut command,
                &self.app_data,
                wid,
                Some(account_id),
                LaunchMode::Account,
            );
        }
        let child = command.spawn().unwrap();
        let pid = child.id();
        self.children.push(child);
        pid
    }

    fn spawn_external(&mut self) -> u32 {
        let child = Command::new(&self.image)
            .args(["-t", "127.0.0.1"])
            .current_dir(&self.root)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .unwrap();
        let pid = child.id();
        self.children.push(child);
        pid
    }
}

impl Drop for ClaimSandbox {
    fn drop(&mut self) {
        for child in &mut self.children {
            let _ = child.kill();
            let _ = child.wait();
        }
        let _ = safe_remove_tree(&self.root, &std::env::temp_dir());
    }
}

/// 验证同时存在 Level 1 新进程、Level 2 历史进程与外部进程时的确定性分类与接管流程。
#[test]
fn claims_full_and_legacy_processes_while_ignoring_external_games() {
    let mut sandbox = ClaimSandbox::new("levels");
    let acct_full = "11111111-1111-4111-8111-111111111111";
    let win_full = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    let acct_legacy = "22222222-2222-4222-8222-222222222222";
    let win_legacy = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    let pid_full = sandbox.spawn_account(acct_full, Some(win_full));
    let pid_legacy = sandbox.spawn_account(acct_legacy, None);
    let pid_external = sandbox.spawn_external();
    let services = sandbox.services();
    restore(&services);
    let summary = services.recovery.summary();
    assert!(summary.config_loss_guard);
    assert!(summary.auto_claimed_windows.contains(&win_full.to_owned()));
    assert!(
        summary
            .pending_claim_accounts
            .contains(&acct_legacy.to_owned())
    );
    let status = crate::multi_launch::instance_status(win_full.into(), &services.launch).unwrap();
    assert_eq!(status.pid, Some(pid_full));
    let req = ClaimRequest {
        pid: pid_legacy,
        window_id: win_legacy.into(),
    };
    assert_eq!(
        claim_processes(&services, &[req]).unwrap()[0].pid,
        pid_legacy
    );
    let bad = ClaimRequest {
        pid: pid_external,
        window_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc".into(),
    };
    assert!(claim_processes(&services, &[bad]).is_err());
}

/// 验证同一账号目录被两个存活进程同时命中时触发冲突并拒绝自动猜测任一进程。
#[test]
fn dual_processes_on_same_account_are_rejected_as_conflict() {
    let mut sandbox = ClaimSandbox::new("conflict");
    let acct = "33333333-3333-4333-8333-333333333333";
    sandbox.spawn_account(acct, None);
    sandbox.spawn_account(acct, None);
    let report = scan_claimable(&sandbox.services().paths, &[]).unwrap();
    assert!(report.claimed.is_empty() && report.conflicts.len() == 1);
}

/// 验证 AppData 三份 JSON 全被删除后，冷启动可从跨目录影子快照无损自愈。
#[test]
fn restores_wiped_appdata_files_from_shadow_snapshot() {
    let sandbox = ClaimSandbox::new("snapshot");
    let services = sandbox.services();
    let acct_id = "44444444-4444-4444-8444-444444444444";
    let acct_root = accounts::root(&services.paths);
    fs::create_dir_all(&acct_root).unwrap();
    let body = format!(
        r#"{{"version":1,"accounts":[{{"id":"{acct_id}","label":"快照号","role":null,"active":null}}]}}"#
    );
    fs::write(acct_root.join("accounts.json"), body).unwrap();
    fs::create_dir_all(services.paths.settings_dir()).unwrap();
    let settings = services.paths.settings_dir().join("multi-launch.json");
    fs::write(&settings, br#"{"version":1,"values":{}}"#).unwrap();
    assert!(config_snapshot::capture_from_storage(&services.paths).unwrap());
    fs::remove_file(acct_root.join("accounts.json")).unwrap();
    fs::remove_file(&settings).unwrap();
    restore(&services);
    let summary = services.recovery.summary();
    assert!(summary.restored_from_snapshot && summary.config_loss_guard);
    assert_eq!(accounts::load(&acct_root).unwrap().accounts[0].id, acct_id);
    assert!(settings.is_file());
}
