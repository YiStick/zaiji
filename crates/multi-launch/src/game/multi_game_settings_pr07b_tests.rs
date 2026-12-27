//! 公共游戏设置纯只读加载、恢复错误阻断与未认领活跃 PEB 进程占用保护双极测试（PR-07B / M-12）。

use super::{configure_game_settings, get_game_settings};
use crate::{
    multi_account_environment::configure,
    multi_config_files,
    multi_game_settings::{self, GameSettings},
    multi_process_marker::{LaunchMode, inject},
    runtime::MultiServices,
    storage::safe_remove::safe_remove_tree,
};
use serde_json::json;
use std::{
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

fn temp_case(tag: &str) -> PathBuf {
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let dir = std::env::temp_dir().join(format!("zaiji-gs07b-{tag}-{}-{ts}", std::process::id()));
    fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
fn load_at_is_pure_readonly_without_implicit_write_and_rejects_junction_dir() {
    let root = temp_case("readonly");
    let missing_dir = root.join("not-created-yet");
    assert_eq!(
        multi_game_settings::load_at(&missing_dir).unwrap(),
        GameSettings::default()
    );
    assert!(
        !missing_dir.exists(),
        "纯只读 load_at 在目录或文件缺失时不得产生无锁隐式建目录/写盘副作用"
    );

    let real_dir = root.join("real");
    fs::create_dir_all(&real_dir).unwrap();
    assert_eq!(
        multi_game_settings::load_at(&real_dir).unwrap(),
        GameSettings::default()
    );
    assert!(!real_dir.join("game-settings.json").exists());

    let ext = root.join("ext");
    fs::create_dir_all(&ext).unwrap();
    let spoof = root.join("com.zaiji.desktop/link");
    fs::create_dir_all(spoof.parent().unwrap()).unwrap();
    junction::create(&ext, &spoof).unwrap();
    assert!(multi_game_settings::load_at(&spoof).is_err());
    assert!(multi_game_settings::load_at(Path::new("")).is_err());

    safe_remove_tree(&root, &std::env::temp_dir()).unwrap();
}

#[test]
fn configure_game_settings_blocks_on_unrecovered_error_and_protects_live_unclaimed_peb_instances() {
    let root = temp_case("peb-occ");
    let (app_data, game_root) = (root.join("app-data"), root.join("game"));
    fs::create_dir_all(game_root.join("bin")).unwrap();
    fs::write(game_root.join("Launch.exe"), b"stub").unwrap();
    let exe = game_root.join("bin/onmyoji_future.exe");
    let ping = Path::new(&std::env::var_os("SystemRoot").unwrap()).join("System32/ping.exe");
    fs::copy(ping, &exe).unwrap();

    let services = MultiServices::headless(app_data.clone());
    assert_eq!(
        get_game_settings(&services).unwrap(),
        GameSettings::default()
    );
    assert!(!app_data.join("game-settings.json").exists());

    let acc_live = "11111111-1111-4111-8111-111111111111";
    let acc_idle = "22222222-2222-4222-8222-222222222222";
    let prof_live = app_data
        .join("multi-accounts")
        .join(acc_live)
        .join("profile");
    let game_live = prof_live.join("game");
    let game_idle = app_data
        .join("multi-accounts")
        .join(acc_idle)
        .join("profile/game");
    for dir in [&game_live, &game_idle] {
        fs::create_dir_all(dir.join("Documents")).unwrap();
        multi_config_files::write(dir, &json!({ "ShowAttrDetail": true }), false).unwrap();
    }

    // 1) 正向阻断：LaunchState 存在未恢复错误时，configure_game_settings 必须中止且不改写实例。
    *services.launch.2.lock().unwrap() = Some("进程账本损坏待人工处理".into());
    let next = GameSettings {
        soul_attribute_details: false,
        ..GameSettings::default()
    };
    assert!(
        configure_game_settings(
            &services,
            next.clone(),
            Some(game_root.to_string_lossy().into())
        )
        .is_err()
    );
    *services.launch.2.lock().unwrap() = None;

    // 2) 正反双极：启动未在 LaunchState / accounts.json 登记的孤儿游戏进程，PEB 实时扫描必须跳过运行中目录并更新空闲目录。
    let mut cmd = Command::new(&exe);
    configure(&mut cmd, &prof_live, None).unwrap();
    cmd.current_dir(&game_live)
        .args(["-t", "127.0.0.1"])
        .creation_flags(0x0800_0000)
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    inject(
        &mut cmd,
        &app_data,
        "33333333-3333-4333-8333-333333333333",
        Some(acc_live),
        LaunchMode::Account,
    );
    let _live_guard = KillGuard(cmd.spawn().unwrap());

    let res = configure_game_settings(&services, next, Some(game_root.to_string_lossy().into()))
        .expect("恢复状态正常时应成功同步空闲实例并跳过 PEB 活跃孤儿实例");
    assert_eq!(res.updated_instances, 1);
    assert_eq!(res.skipped_running_count, 1);
    let (live_cfg, _) = multi_config_files::read(&game_live.join("Documents/clientconfig"))
        .unwrap()
        .unwrap();
    let (idle_cfg, _) = multi_config_files::read(&game_idle.join("Documents/clientconfig"))
        .unwrap()
        .unwrap();
    assert_eq!(live_cfg["ShowAttrDetail"], true);
    assert_eq!(idle_cfg["ShowAttrDetail"], false);

    drop(_live_guard);
    safe_remove_tree(&root, &std::env::temp_dir()).unwrap();
}
