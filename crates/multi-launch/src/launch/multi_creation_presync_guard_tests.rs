//! 预同步大小写归一、重解析点联接阻断与进程文件锁有界退避双极回归测试（PR-07B / H-15 / M-08 / M-13）。

use super::presync_batch_resources;
use crate::{
    multi_account_process,
    multi_account_store::{self as accounts, AccountFile, AccountRecord},
    multi_creation_protocol::{CreationEntry, CreationInput},
    multi_game_settings::GameSettings,
    multi_instance::prepare_at,
    multi_launch_options::LaunchPriority,
    multi_process_marker::{
        ENV_ACCOUNT_ID, ENV_APP_DATA, ENV_MODE, ENV_VERSION, ENV_WINDOW_ID, LaunchMode,
        parse_env_pairs,
    },
    multi_process_store,
    runtime::MultiServices,
    storage::safe_remove::safe_remove_tree,
};
use std::{
    collections::BTreeMap,
    fs,
    os::windows::{fs::MetadataExt, process::CommandExt},
    path::Path,
    process::{Child, Command, Stdio},
    sync::atomic::AtomicBool,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

struct KillGuard(Child);
impl Drop for KillGuard {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

#[test]
fn presync_skips_uppercase_running_account_and_rejects_junction_instance() {
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let base = std::env::temp_dir().join(format!("zaiji-ps-g-{}-{ts}", std::process::id()));
    let (root, app_data, ext) = (base.join("game"), base.join("appdata"), base.join("ext"));
    for sub in ["bin", "Documents/cache_server_data", "Documents/res"] {
        fs::create_dir_all(root.join(sub)).unwrap();
    }
    fs::create_dir_all(ext.join("Documents/cache_server_data")).unwrap();
    fs::write(ext.join(".pinganchong-ready"), b"1").unwrap();
    fs::write(root.join("Launch.exe"), b"stub").unwrap();
    let exe = root.join("bin/onmyoji_future.exe");
    let ping = Path::new(&std::env::var_os("SystemRoot").unwrap()).join("System32/ping.exe");
    fs::copy(ping, &exe).unwrap();

    let acc_live = "aaaaaaaa-1111-4111-8111-111111111111";
    let g_live = app_data
        .join("multi-accounts")
        .join(acc_live)
        .join("profile/game");
    fs::create_dir_all(g_live.parent().unwrap()).unwrap();
    prepare_at(&root, &g_live, &GameSettings::default()).unwrap();
    let live_cache = g_live.join("Documents/cache_server_data");
    junction::delete(&live_cache).unwrap();
    fs::create_dir_all(&live_cache).unwrap();

    let w_junc = "bbbbbbbb-2222-4222-8222-222222222222";
    fs::create_dir_all(root.join(".pinganchong-instances")).unwrap();
    junction::create(&ext, root.join(".pinganchong-instances").join(w_junc)).unwrap();

    let _guard = KillGuard(
        Command::new(&exe)
            .args(["-t", "127.0.0.1"])
            .creation_flags(0x0800_0000)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .unwrap(),
    );
    let services = MultiServices::headless(app_data.clone());
    let w_live = "cccccccc-3333-4333-8333-333333333333";
    let active = multi_account_process::inspect(_guard.0.id(), w_live.into()).unwrap();
    #[rustfmt::skip]
    let rec = AccountRecord {
        id: acc_live.into(), label: "运行号".into(), role: None, active,
        expected_role: None, binding_window_id: None, binding_verified: false,
        auto_label: false, binding_logged_in: false, binding_closed: false,
        binding_reminded: false, binding_error: None,
    };
    accounts::save(
        &accounts::root(&services.paths),
        &AccountFile {
            version: 1,
            accounts: vec![rec],
        },
    )
    .unwrap();

    // 正向阻断：大写 account_id 仍命中运行中账号并跳过同步，且 NTFS Junction 伪造实例目录不被穿透改写。
    let input = CreationInput {
        token: "dddddddd-4444-4444-8444-444444444444".into(),
        root: root.to_string_lossy().into_owned(),
        entries: vec![
            CreationEntry {
                id: "eeeeeeee-5555-4555-8555-555555555555".into(),
                account_id: Some(acc_live.to_ascii_uppercase()),
                width: 1280,
                height: 720,
            },
            CreationEntry {
                id: w_junc.to_ascii_uppercase(),
                account_id: None,
                width: 1280,
                height: 720,
            },
        ],
        high_dpi: true,
        priority: LaunchPriority::BelowNormal,
        group_size: 2,
        stagger_ms: 450,
    };
    presync_batch_resources(&input, &services, &AtomicBool::new(false));
    assert_eq!(
        fs::symlink_metadata(&live_cache).unwrap().file_attributes() & 0x400,
        0
    );
    assert_eq!(
        fs::symlink_metadata(ext.join("Documents/cache_server_data"))
            .unwrap()
            .file_attributes()
            & 0x400,
        0
    );
    drop(_guard);
    safe_remove_tree(&base, &std::env::temp_dir()).unwrap();
}

#[test]
fn marker_lowercases_peb_uuids_and_process_store_lock_retries_transient_contention() {
    let mut env = BTreeMap::new();
    env.insert(ENV_VERSION.into(), "1".into());
    env.insert(ENV_APP_DATA.into(), "C:\\AppData".into());
    env.insert(
        ENV_WINDOW_ID.into(),
        "AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE".into(),
    );
    env.insert(
        ENV_ACCOUNT_ID.into(),
        "11111111-AAAA-4BBB-8CCC-DDDDDDDDDDDD".into(),
    );
    env.insert(ENV_MODE.into(), "ACCOUNT".into());
    let marker = parse_env_pairs(&env).expect("应兼容大写 UUID 与模式并归一化为小写");
    assert_eq!(marker.mode, LaunchMode::Account);
    assert_eq!(marker.window_id, "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee");
    assert_eq!(
        marker.account_id.as_deref(),
        Some("11111111-aaaa-4bbb-8ccc-dddddddddddd")
    );

    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let dir = std::env::temp_dir().join(format!("zaiji-plock-{}-{ts}", std::process::id()));
    fs::create_dir_all(&dir).unwrap();
    let first = multi_process_store::lock(&dir).unwrap();
    let dir_bg = dir.clone();
    let waiter = std::thread::spawn(move || {
        let began = Instant::now();
        let acquired = multi_process_store::lock(&dir_bg);
        (acquired.is_ok(), began.elapsed())
    });
    std::thread::sleep(Duration::from_millis(120));
    drop(first);
    let (ok, elapsed) = waiter.join().unwrap();
    assert!(ok && elapsed >= Duration::from_millis(90));
    safe_remove_tree(&dir, &std::env::temp_dir()).unwrap();
}
