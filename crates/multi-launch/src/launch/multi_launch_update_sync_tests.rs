//! 首窗更新检查中途关闭毒丸清理与引擎自重启存活保留双极回归测试（PR-07B / H-15）。

use super::{cleanup_closed_update_window, finalize_update_watch};
use crate::{
    multi_account_process::{self, AccountProcess},
    multi_account_store::{self as accounts, AccountFile, AccountRecord},
    multi_game_update::UpdateWatch,
    multi_managed_process::ManagedProcess,
    multi_process_marker::{LaunchMode, inject},
    multi_process_store as store,
    runtime::MultiServices,
    storage::safe_remove::safe_remove_tree,
};
use std::{
    collections::HashSet,
    fs,
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    time::{SystemTime, UNIX_EPOCH},
};

struct KillGuard(Child);
impl Drop for KillGuard {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

fn seed_first_window(
    services: &MultiServices,
    wid: &str,
    aid: &str,
    proc_id: &AccountProcess,
) -> (PathBuf, PathBuf) {
    #[rustfmt::skip]
    let mp = ManagedProcess { child: None, identity: proc_id.clone(), recovered: true };
    services.launch.0.lock().unwrap().insert(wid.into(), mp);
    let reg_root = store::root(&services.paths);
    let mut proc_file = store::load(&reg_root).unwrap();
    proc_file.processes = vec![proc_id.clone()];
    proc_file.update_window = Some(wid.into());
    store::save(&reg_root, &proc_file).unwrap();
    let acct_root = accounts::root(&services.paths);
    #[rustfmt::skip]
    let rec = AccountRecord {
        id: aid.into(), label: "首窗号".into(), role: None, active: Some(proc_id.clone()),
        expected_role: None, binding_window_id: None, binding_verified: false,
        auto_label: false, binding_logged_in: false, binding_closed: false,
        binding_reminded: false, binding_error: None,
    };
    #[rustfmt::skip]
    accounts::save(&acct_root, &AccountFile { version: 1, accounts: vec![rec] }).unwrap();
    (reg_root, acct_root)
}

#[test]
fn exited_first_window_during_update_check_clears_update_window_poison_pill_across_stores() {
    #[rustfmt::skip]
    let ts = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
    let root = std::env::temp_dir().join(format!("zaiji-usync-{}-{ts}", std::process::id()));
    let (app_data, game_root, inst) = (root.join("appdata"), root.join("game"), root.join("inst"));
    fs::create_dir_all(game_root.join("bin")).unwrap();
    fs::create_dir_all(inst.join("bin")).unwrap();
    fs::write(game_root.join("Launch.exe"), b"stub").unwrap();
    fs::write(game_root.join("bin/onmyoji.exe"), b"stub").unwrap();
    fs::write(inst.join("bin/onmyoji.exe"), b"stub").unwrap();

    let services = MultiServices::headless(app_data);
    let wid = "11111111-1111-4111-8111-111111111111";
    let aid = "22222222-2222-4222-8222-222222222222";
    let dead_proc = AccountProcess {
        pid: 99999998,
        created: 1,
        image: game_root
            .join("bin/onmyoji.exe")
            .to_string_lossy()
            .into_owned(),
        window_id: wid.into(),
    };
    let (reg_root, acct_root) = seed_first_window(&services, wid, aid, &dead_proc);

    let watch = UpdateWatch::capture(&game_root, &inst).unwrap();
    let upper_aid = aid.to_ascii_uppercase();
    #[rustfmt::skip]
    let res = finalize_update_watch(watch, &dead_proc, &HashSet::new(), wid, Some(&upper_aid), None, &reg_root, &game_root, None, &services, &mut |_| {});
    assert!(res.is_err(), "首窗已退出时更新等待必须诚实报错");
    let after_proc = store::load(&reg_root).unwrap();
    assert!(after_proc.update_window.is_none() && after_proc.processes.is_empty());
    assert!(services.launch.0.lock().unwrap().get(wid).is_none());
    #[rustfmt::skip]
    assert!(accounts::load(&acct_root).unwrap().accounts[0].active.is_none());

    cleanup_closed_update_window(wid, &dead_proc, &dead_proc, Some(aid), &reg_root, &services);
    safe_remove_tree(&root, &std::env::temp_dir()).unwrap();
}

#[test]
fn alive_self_restarted_first_window_on_update_failure_preserves_barrier_and_syncs_new_pid() {
    #[rustfmt::skip]
    let ts = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
    let root = std::env::temp_dir().join(format!("zaiji-usync-alive-{}-{ts}", std::process::id()));
    let (app_data, game_root, inst) = (root.join("appdata"), root.join("game"), root.join("inst"));
    fs::create_dir_all(game_root.join("bin")).unwrap();
    fs::create_dir_all(inst.join("Documents")).unwrap();
    fs::write(game_root.join("Launch.exe"), b"stub").unwrap();
    let exe = game_root.join("bin/onmyoji_future.exe");
    let ping = Path::new(&std::env::var_os("SystemRoot").unwrap()).join("System32/ping.exe");
    fs::copy(ping, &exe).unwrap();

    let services = MultiServices::headless(app_data.clone());
    let wid = "33333333-3333-4333-8333-333333333333";
    let aid = "44444444-4444-4444-8444-444444444444";
    // 原首窗 P1 已退出，自重启接班新进程 P2 正携带相同窗口指纹运行，且日志记录更新失败触发 wait 返回 Err。
    let mut cmd = Command::new(&exe);
    cmd.current_dir(&inst)
        .args(["-t", "127.0.0.1"])
        .creation_flags(0x0800_0000)
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    inject(&mut cmd, &app_data, wid, Some(aid), LaunchMode::Account);
    let p2_guard = KillGuard(cmd.spawn().unwrap());
    let p2_pid = p2_guard.0.id();
    #[rustfmt::skip]
    let p2_id = multi_account_process::inspect(p2_pid, wid.into()).unwrap().unwrap();
    let p1_exited = AccountProcess {
        pid: 99999997,
        created: p2_id.created.saturating_sub(10),
        image: exe.to_string_lossy().into_owned(),
        window_id: wid.into(),
    };

    let watch = UpdateWatch::capture(&game_root, &inst).unwrap();
    let fail_log = b"[PatchCloud] patch failed, error code: -1\r\n";
    fs::write(inst.join("Documents/patch_log.txt"), fail_log).unwrap();
    let (reg_root, acct_root) = seed_first_window(&services, wid, aid, &p1_exited);

    #[rustfmt::skip]
    let res = finalize_update_watch(watch, &p1_exited, &HashSet::new(), wid, Some(aid), None, &reg_root, &game_root, None, &services, &mut |_| {});
    assert!(res.is_err());
    let after_proc = store::load(&reg_root).unwrap();
    assert_eq!(after_proc.update_window.as_deref(), Some(wid));
    assert_eq!(after_proc.processes[0].pid, p2_pid);
    #[rustfmt::skip]
    assert_eq!(services.launch.0.lock().unwrap().get(wid).unwrap().identity.pid, p2_pid);
    #[rustfmt::skip]
    assert_eq!(accounts::load(&acct_root).unwrap().accounts[0].active.as_ref().unwrap().pid, p2_pid);

    drop(p2_guard);
    safe_remove_tree(&root, &std::env::temp_dir()).unwrap();
}
