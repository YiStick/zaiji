//! 多开进程生命周期正交矩阵回归测试：覆盖 Standard / Account / 未核实 Binding / 已转正 Binding（H-05 / H-15 / M-13）。

use super::super::restore;
use super::{ClaimRequest, claim_processes};
use crate::multi_account_environment::configure;
use crate::multi_account_orphan::{purge_orphan_account, reattach_orphan_account};
use crate::multi_account_store::{self as accounts, AccountFile, AccountRecord, AccountRole};
use crate::multi_managed_process::ManagedProcess;
use crate::multi_process_claim::scan_claimable;
use crate::multi_process_marker::{LaunchMode, inject};
use crate::storage::safe_remove::safe_remove_tree;
use crate::{multi_account_process, multi_process_store as store, runtime::MultiServices};
use std::os::windows::process::CommandExt;
use std::process::{Child, Command, Stdio};
use std::{
    fs,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

struct ChildGroup(Vec<Child>);
impl Drop for ChildGroup {
    fn drop(&mut self) {
        for c in &mut self.0 {
            let _ = c.kill();
            let _ = c.wait();
        }
    }
}

struct LaunchSlotCleanup(MultiServices, String);
impl Drop for LaunchSlotCleanup {
    fn drop(&mut self) {
        if let Ok(mut map) = self.0.launch.0.lock()
            && let Some(mut child) = map.remove(&self.1).and_then(|m| m.child)
        {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

#[rustfmt::skip]
fn spawn_client(
    exe: &Path, app_data: &Path, cwd: &Path, profile: Option<&Path>,
    wid: &str, acct_id: Option<&str>, mode: LaunchMode,
) -> Child {
    fs::create_dir_all(cwd).unwrap();
    let mut cmd = Command::new(exe);
    if let Some(prof) = profile {
        configure(&mut cmd, prof, None).unwrap();
    }
    cmd.current_dir(cwd).args(["-t", "127.0.0.1"]).creation_flags(0x0800_0000);
    cmd.stdout(Stdio::null()).stderr(Stdio::null());
    inject(&mut cmd, app_data, wid, acct_id, mode);
    cmd.spawn().unwrap()
}

#[rustfmt::skip]
fn make_record(id: &str, label: &str, bwid: Option<&str>, verified: bool) -> AccountRecord {
    let role = verified.then(|| AccountRole {
        name: "晴明".into(), server_id: 10001, short_id: 9527, old_server_id: None,
    });
    AccountRecord {
        id: id.into(), label: label.into(), role, active: None, expected_role: None,
        binding_window_id: bwid.map(str::to_owned), binding_verified: verified,
        auto_label: false, binding_logged_in: verified, binding_closed: false,
        binding_reminded: false, binding_error: None,
    }
}

#[test]
fn lifecycle_24_cell_matrix_covers_standard_account_unverified_and_promoted_binding() {
    #[rustfmt::skip]
    let ts = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
    let root: PathBuf = std::env::temp_dir().join(format!("zaiji-m24-{}-{ts}", std::process::id()));
    let (app_data, game_root) = (root.join("app-data"), root.join("game"));
    fs::create_dir_all(&app_data).unwrap();
    fs::create_dir_all(game_root.join("bin")).unwrap();
    fs::write(game_root.join("Launch.exe"), b"stub").unwrap();
    let exe = game_root.join("bin/onmyoji_future.exe");
    let ping = Path::new(&std::env::var_os("SystemRoot").unwrap()).join("System32/ping.exe");
    fs::copy(ping, &exe).unwrap();
    let services = MultiServices::headless(app_data.clone());

    let w_std = "10000000-0000-4000-8000-000000000001";
    let w_acc = "10000000-0000-4000-8000-000000000002";
    let w_unv = "10000000-0000-4000-8000-000000000003";
    let w_pro = "10000000-0000-4000-8000-000000000004";
    let a_acc = "20000000-0000-4000-8000-000000000002";
    let a_unv = "20000000-0000-4000-8000-000000000003";
    let a_pro = "20000000-0000-4000-8000-000000000004";
    let a_stale = "20000000-0000-4000-8000-000000000099";

    let std_dir = game_root.join(".pinganchong-instances").join(w_std);
    fs::create_dir_all(&std_dir).unwrap();
    fs::write(std_dir.join(".pinganchong-ready"), b"ok").unwrap();
    let mk_prof = |aid: &str| {
        let p = app_data.join("multi-accounts").join(aid).join("profile");
        fs::create_dir_all(p.join("game")).unwrap();
        p
    };
    let (p_acc, p_unv, p_pro) = (mk_prof(a_acc), mk_prof(a_unv), mk_prof(a_pro));
    let (g_acc, g_unv, g_pro) = (p_acc.join("game"), p_unv.join("game"), p_pro.join("game"));
    #[rustfmt::skip]
    let mut group = ChildGroup(vec![
        spawn_client(&exe, &app_data, &std_dir, None, w_std, None, LaunchMode::Standard),
        spawn_client(&exe, &app_data, &g_acc, Some(&p_acc), w_acc, Some(a_acc), LaunchMode::Account),
        spawn_client(&exe, &app_data, &g_unv, Some(&p_unv), w_unv, Some(a_unv), LaunchMode::Binding),
        spawn_client(&exe, &app_data, &g_pro, Some(&p_pro), w_pro, Some(a_pro), LaunchMode::Binding),
    ]);
    let pid_std = group.0[0].id();
    let pid_acc = group.0[1].id();
    let pid_unv = group.0[2].id();
    let pid_pro = group.0[3].id();

    // 1) 冷启动配置丢失自动恢复：接管 Standard / Account / 已转正 Binding，拒接未核实 Binding，并保留活跃 Child 句柄。
    let acct_root = accounts::root(&services.paths);
    let init_accounts = vec![
        make_record(a_acc, "常规号", None, false),
        make_record(a_unv, "进行中", Some(w_unv), false),
        make_record(a_pro, "已转正", Some(w_pro), true),
    ];
    #[rustfmt::skip]
    accounts::save(&acct_root, &AccountFile { version: 1, accounts: init_accounts }).unwrap();
    #[rustfmt::skip]
    let std_id = multi_account_process::inspect(pid_std, w_std.into()).unwrap().unwrap();
    #[rustfmt::skip]
    let held = ManagedProcess { child: Some(group.0.remove(0)), identity: std_id, recovered: false };
    let _std_guard = LaunchSlotCleanup(services.clone(), w_std.into());
    services.launch.0.lock().unwrap().insert(w_std.into(), held);
    restore(&services);
    let sum = services.recovery.summary();
    for expected_w in [w_std, w_acc, w_pro] {
        assert!(sum.auto_claimed_windows.contains(&expected_w.to_string()));
    }
    assert!(!sum.auto_claimed_windows.contains(&w_unv.to_string()));
    #[rustfmt::skip]
    assert!(services.launch.0.lock().unwrap().get(w_std).unwrap().child.is_some());
    let scanned = scan_claimable(&services.paths, &[game_root]).unwrap();
    #[rustfmt::skip]
    let mode_of = |pid: u32| scanned.claimed.iter().find(|c| c.process.pid == pid).unwrap().mode;
    assert_eq!(mode_of(pid_pro), LaunchMode::Account);
    assert_eq!(mode_of(pid_unv), LaunchMode::Binding);

    // 2) 死首窗 update_window 毒丸自愈 + 跨账号陈旧 active 清理 + 手动认领正反双测。
    let mut with_stale = accounts::load(&acct_root).unwrap();
    let mut stale_rec = make_record(a_stale, "陈旧号", None, false);
    stale_rec.active = multi_account_process::inspect(pid_pro, w_pro.into()).unwrap();
    with_stale.accounts.push(stale_rec);
    accounts::save(&acct_root, &with_stale).unwrap();
    let proc_root = store::root(&services.paths);
    let dead_w = "90000000-0000-4000-8000-000000000099";
    #[rustfmt::skip]
    let poison = serde_json::json!({"version": 1, "update_window": dead_w, "processes": [{"pid": 99999999u32, "created": 1u64, "image": "C:\\g\\onmyoji.exe", "window_id": dead_w}]});
    fs::write(proc_root.join("processes.json"), poison.to_string()).unwrap();
    #[rustfmt::skip]
    let req_unv = [ClaimRequest { pid: pid_unv, window_id: w_unv.into() }];
    assert!(claim_processes(&services, &req_unv).is_err());
    #[rustfmt::skip]
    let reqs = [ClaimRequest { pid: pid_acc, window_id: w_acc.into() }, ClaimRequest { pid: pid_pro, window_id: w_pro.into() }];
    assert_eq!(claim_processes(&services, &reqs).unwrap().len(), 2);
    assert!(store::load(&proc_root).unwrap().update_window.is_none());
    #[rustfmt::skip]
    assert!(accounts::load(&acct_root).unwrap().accounts[3].active.is_none());

    // 3) 孤儿清理阻断 + 孤儿重挂诚实上报 running_pid 与转正接管。
    fs::remove_file(acct_root.join("accounts.json")).unwrap();
    let _ = fs::remove_file(acct_root.join("accounts.previous.json"));
    crate::multi_account_cache::invalidate(&acct_root);
    assert!(purge_orphan_account(a_pro, &services).is_err());
    assert!(purge_orphan_account(a_unv, &services).is_err());
    let watch_key = format!("{a_unv}:{w_unv}");
    #[rustfmt::skip]
    let _sig = services.binding_watch.try_register(watch_key.clone()).unwrap();
    let bad_wid = "99999999-0000-4000-8000-000000000099";
    assert!(reattach_orphan_account(a_unv, None, None, Some(bad_wid.into()), &services).is_err());
    let re_unv = reattach_orphan_account(a_unv, None, None, Some(w_unv.into()), &services).unwrap();
    assert!(re_unv.running_pid == Some(pid_unv) && re_unv.window_id.is_none());
    services.binding_watch.unregister(&watch_key);
    let re_pro = reattach_orphan_account(a_pro, None, None, Some(w_pro.into()), &services).unwrap();
    assert!(re_pro.running_pid == Some(pid_pro) && re_pro.window_id.as_deref() == Some(w_pro));
    let final_accts = accounts::load(&acct_root).unwrap().accounts;
    #[rustfmt::skip]
    assert!(final_accts.iter().all(|r| !r.binding_verified && !r.binding_logged_in));

    drop(_std_guard);
    drop(group);
    let _ = safe_remove_tree(&root, &std::env::temp_dir());
}
