//! 孤儿账号目录只读诊断、壳层非破坏性修复、重挂接管与 NTFS 零穿透安全清理测试。

use super::{purge::ensure_safe_to_purge, *};
use crate::{multi_process_claim::ClaimScanReport, storage::safe_remove::safe_remove_tree};
use std::{
    path::PathBuf,
    process::{Child, Command, Stdio},
    time::{SystemTime, UNIX_EPOCH},
};

/// 孤儿目录与模拟游戏安装根目录沙盒。
struct OrphanSandbox {
    root: PathBuf,
    app_data: PathBuf,
    game_root: PathBuf,
    children: Vec<Child>,
}

impl OrphanSandbox {
    fn new(tag: &str) -> Self {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root =
            std::env::temp_dir().join(format!("zaiji-orphan-{tag}-{}-{stamp}", std::process::id()));
        let app_data = root.join("app-data");
        let game_root = root.join("fake-yys");
        fs::create_dir_all(game_root.join("bin")).unwrap();
        fs::create_dir_all(game_root.join("res")).unwrap();
        fs::create_dir_all(game_root.join("Documents/cache_server_data")).unwrap();
        fs::create_dir_all(game_root.join("Documents/res")).unwrap();
        fs::write(game_root.join("Launch.exe"), b"stub-launcher").unwrap();
        fs::write(game_root.join("client.ini"), b"stub-ini").unwrap();
        fs::copy(
            Path::new(&std::env::var_os("SystemRoot").unwrap()).join("System32/ping.exe"),
            game_root.join("bin/onmyoji.exe"),
        )
        .unwrap();
        fs::write(
            game_root.join("Documents/res/data.npk"),
            b"canary-res-bytes",
        )
        .unwrap();
        Self {
            root,
            app_data,
            game_root,
            children: Vec::new(),
        }
    }

    fn services(&self) -> MultiServices {
        MultiServices::headless(self.app_data.clone())
    }
}

impl Drop for OrphanSandbox {
    fn drop(&mut self) {
        for child in &mut self.children {
            let _ = child.kill();
            let _ = child.wait();
        }
        let _ = safe_remove_tree(&self.root, &std::env::temp_dir());
    }
}

/// 验证孤儿目录诊断、跳过已有碰撞实体目录的壳层修复、重挂，以及带真实 Junction 的安全清理。
#[test]
fn diagnoses_repairs_reattaches_and_safely_purges_orphan_with_real_junction() {
    let sandbox = OrphanSandbox::new("lifecycle");
    let services = sandbox.services();
    let acct_reattach = "55555555-5555-4555-8555-555555555555";
    let acct_purge = "66666666-6666-4666-8666-666666666666";

    // 构造残缺壳层孤儿（缺失联接与 ready 标记，但存在游戏新建碰撞目录 cache_server_data 与登录库）。
    let profile_a = sandbox
        .app_data
        .join("multi-accounts")
        .join(acct_reattach)
        .join("profile");
    fs::create_dir_all(profile_a.join("AppData/Roaming/Netease/Mpay")).unwrap();
    fs::write(
        profile_a.join("AppData/Roaming/Netease/Mpay/mpay.db"),
        b"login",
    )
    .unwrap();
    fs::create_dir_all(profile_a.join("game/Documents/cache_server_data")).unwrap();
    fs::write(profile_a.join("game/Documents/clientconfig"), b"keep-me").unwrap();

    // 构造含真实 NTFS Junction 的待清理孤儿，验证清理不穿透外部游戏资源目录。
    let profile_b = sandbox
        .app_data
        .join("multi-accounts")
        .join(acct_purge)
        .join("profile");
    fs::create_dir_all(profile_b.join("game/Documents")).unwrap();
    junction::create(
        sandbox.game_root.join("Documents/res"),
        profile_b.join("game/Documents/res"),
    )
    .unwrap();

    let orphans = list_orphan_accounts(&services).unwrap();
    assert_eq!(orphans.len(), 2);
    let item_a = orphans
        .iter()
        .find(|item| item.account_id == acct_reattach)
        .unwrap();
    assert!(item_a.has_login_cache_hint);
    assert!(!item_a.has_ready_marker);

    // 重挂并修复残壳：应补建缺失联接与标记、跳过碰撞实体目录 cache_server_data 且保留 clientconfig。
    let reattached = reattach_orphan_account(
        acct_reattach,
        None,
        Some(&sandbox.game_root),
        None,
        &services,
    )
    .unwrap();
    let repair = reattached.shell_repaired.unwrap();
    assert!(repair.marker_restored);
    assert!(
        repair
            .skipped_existing_dirs
            .contains(&"Documents/cache_server_data".to_owned())
    );
    assert!(repair.created_junctions.contains(&"bin".to_owned()));
    assert_eq!(
        fs::read(profile_a.join("game/Documents/clientconfig")).unwrap(),
        b"keep-me"
    );
    assert!(profile_a.join("game/.pinganchong-ready").is_file());

    // 安全清理孤儿 B：目录清除且外部模拟游戏资源文件 100% 完好。
    purge_orphan_account(acct_purge, &services).unwrap();
    assert!(
        !sandbox
            .app_data
            .join("multi-accounts")
            .join(acct_purge)
            .exists()
    );
    assert_eq!(
        fs::read(sandbox.game_root.join("Documents/res/data.npk")).unwrap(),
        b"canary-res-bytes"
    );
}

/// 验证单进程占用、双进程冲突占用及存在高权限无法查证进程时均严禁清理孤儿目录。
#[test]
fn refuses_to_purge_orphan_when_running_conflicted_or_access_denied() {
    let mut sandbox = OrphanSandbox::new("running");
    let acct_id = "77777777-7777-4777-8777-777777777777";
    let profile = sandbox
        .app_data
        .join("multi-accounts")
        .join(acct_id)
        .join("profile");
    let game = profile.join("game");
    fs::create_dir_all(profile.join("AppData/Roaming")).unwrap();
    fs::create_dir_all(&game).unwrap();
    let spawn_one = || {
        Command::new(sandbox.game_root.join("bin/onmyoji.exe"))
            .args(["-t", "127.0.0.1"])
            .current_dir(&game)
            .env("USERPROFILE", &profile)
            .env("APPDATA", profile.join("AppData/Roaming"))
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .unwrap()
    };
    let services = sandbox.services();
    // 1. 单进程占用必须拦截。
    sandbox.children.push(spawn_one());
    assert!(purge_orphan_account(acct_id, &services).is_err());
    // 2. 双进程冲突（claimed 为空、命中 conflicts）同样必须拦截，绝不漏判误删。
    sandbox.children.push(spawn_one());
    assert!(purge_orphan_account(acct_id, &services).is_err());
    assert!(
        sandbox
            .app_data
            .join("multi-accounts")
            .join(acct_id)
            .exists()
    );
    // 3. 存在高权限或暂无法完成 PEB 查证的游戏进程时，诚实守卫均必须拒绝清理。
    let denied = ClaimScanReport {
        access_denied_pids: vec![99999],
        ..ClaimScanReport::default()
    };
    assert!(ensure_safe_to_purge(acct_id, &denied).is_err());
    let unverified = ClaimScanReport {
        unverified_pids: vec![88888],
        ..ClaimScanReport::default()
    };
    let err = ensure_safe_to_purge(acct_id, &unverified).unwrap_err();
    assert!(err.contains("暂无法核实归属"));
    let compat: ClaimScanReport = serde_json::from_str(
        r#"{"claimed":[],"conflicts":[],"access_denied_pids":[],"ignored_external_pids":[]}"#,
    )
    .unwrap();
    assert!(compat.unverified_pids.is_empty());
}
