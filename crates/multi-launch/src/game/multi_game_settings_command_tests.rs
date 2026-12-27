// 验证公共游戏默认设置的保存往返、未运行实例同步、运行中跳过及同步失败不污染磁盘。
use super::{sync, *};
use crate::{multi_config_files, multi_game_defaults::ChangedGameSettings};
use serde_json::json;
use std::{
    fs,
    time::{SystemTime, UNIX_EPOCH},
};

/// 创建独立的临时测试根目录，测试结束前由调用方清理。
fn temp_dir(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!(
        "zaiji-{tag}-{}",
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    fs::create_dir_all(&dir).unwrap();
    dir
}

/// 在指定实例目录写入 Documents/clientconfig 测试夹具，保留指定的编码形式。
fn seed_instance(dir: &Path, content: &serde_json::Value, hexadecimal: bool) {
    fs::create_dir_all(dir.join("Documents")).unwrap();
    multi_config_files::write(dir, content, hexadecimal).unwrap();
}

#[test]
fn save_at_persists_and_loads_round_trip() {
    let root = temp_dir("game-settings-save");
    assert_eq!(
        multi_game_settings::load_at(&root).unwrap(),
        GameSettings::default()
    );
    let updated = GameSettings {
        login_animation: true,
        hd_font: false,
        soul_attribute_details: false,
    };
    multi_game_settings::save_at(&root, &updated).unwrap();
    assert_eq!(multi_game_settings::load_at(&root).unwrap(), updated);
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn sync_instances_updates_stopped_and_skips_running_for_ordinary_and_accounts() {
    let root = temp_dir("game-settings-sync");
    let app_data = root.join("app-data");
    let game_root = root.join("game-root");
    // 四个合法 UUID 分别覆盖普通未运行、普通运行中（磁盘目录名大写模拟历史存量）、账号未运行与账号运行中。
    let ord_stopped = "11111111-1111-4111-8111-111111111111";
    let ord_running = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    let acc_stopped = "33333333-3333-4333-8333-333333333333";
    let acc_running = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    let initial_cfg = json!({
        "launchVideoState": true,
        "font_hd_new": true,
        "ShowAttrDetail": true,
        "graphics_quality_state": { "values": { "hd_font": 1 } }
    });
    let ord_stopped_dir = game_root.join(".pinganchong-instances").join(ord_stopped);
    let ord_running_dir = game_root
        .join(".pinganchong-instances")
        .join(ord_running.to_ascii_uppercase());
    let acc_stopped_dir = app_data
        .join("multi-accounts")
        .join(acc_stopped)
        .join("profile/game");
    let acc_running_dir = app_data
        .join("multi-accounts")
        .join(acc_running.to_ascii_uppercase())
        .join("profile/game");
    for dir in [
        &ord_stopped_dir,
        &ord_running_dir,
        &acc_stopped_dir,
        &acc_running_dir,
    ] {
        seed_instance(dir, &initial_cfg, true);
    }
    let empty_ord = game_root
        .join(".pinganchong-instances")
        .join("55555555-5555-4555-8555-555555555555");
    fs::create_dir_all(&empty_ord).unwrap();
    let next = GameSettings {
        login_animation: true,
        hd_font: true,
        soul_attribute_details: false,
    };
    let changed = ChangedGameSettings::diff(&GameSettings::default(), &next);
    let running_ord = HashSet::from([ord_running.to_owned()]);
    let running_acc = HashSet::from([acc_running.to_owned()]);
    let result = sync::sync_instances_at(
        &app_data,
        Some(&game_root),
        &next,
        changed,
        &running_ord,
        &running_acc,
    )
    .unwrap();
    assert_eq!(result.updated_instances, 2);
    assert_eq!(result.skipped_running_count, 2);
    assert!(!empty_ord.join("Documents/clientconfig").exists());
    for stopped in [&ord_stopped_dir, &acc_stopped_dir] {
        let (cfg, _) = multi_config_files::read(&stopped.join("Documents/clientconfig"))
            .unwrap()
            .unwrap();
        assert_eq!(cfg["launchVideoState"], false);
        assert_eq!(cfg["ShowAttrDetail"], false);
        assert_eq!(cfg["font_hd_new"], true);
    }
    for running in [&ord_running_dir, &acc_running_dir] {
        let (cfg, _) = multi_config_files::read(&running.join("Documents/clientconfig"))
            .unwrap()
            .unwrap();
        assert_eq!(cfg["launchVideoState"], true);
        assert_eq!(cfg["ShowAttrDetail"], true);
    }
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn configure_does_not_persist_when_instance_sync_fails() {
    let root = temp_dir("game-settings-sync-fail");
    let app_data = root.join("app-data");
    let broken_acc = "66666666-6666-4666-8666-666666666666";
    // 构造损坏的 clientconfig，验证同步报错时 game-settings.json 仍保持修改前原值。
    let broken_docs = app_data
        .join("multi-accounts")
        .join(broken_acc)
        .join("profile/game/Documents");
    fs::create_dir_all(&broken_docs).unwrap();
    fs::write(broken_docs.join("clientconfig"), b"{broken-json").unwrap();
    let initial = multi_game_settings::load_at(&app_data).unwrap();
    let next = GameSettings {
        hd_font: !initial.hd_font,
        ..initial.clone()
    };
    let error = sync::configure_with(
        &app_data,
        None,
        next.clone(),
        || Ok((HashSet::new(), HashSet::new())),
        |value| multi_game_settings::save_at(&app_data, value),
    );
    assert!(error.is_err());
    assert_eq!(multi_game_settings::load_at(&app_data).unwrap(), initial);
    // 修复损坏文件后再次提交相同变更，应正常检测到变更并完成同步与保存。
    seed_instance(
        broken_docs.parent().unwrap(),
        &json!({ "font_hd_new": true }),
        false,
    );
    let ok = sync::configure_with(
        &app_data,
        None,
        next.clone(),
        || Ok((HashSet::new(), HashSet::new())),
        |value| multi_game_settings::save_at(&app_data, value),
    )
    .unwrap();
    assert_eq!(ok.updated_instances, 1);
    assert_eq!(multi_game_settings::load_at(&app_data).unwrap(), next);
    let _ = fs::remove_dir_all(&root);
}
