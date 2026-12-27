// 验证游戏目录初始化不会复制账号资料或覆盖已有实例。
use super::*;
use std::time::{SystemTime, UNIX_EPOCH};

// 通过临时目录确认实例资源共享、账号目录隔离及重复初始化不会覆盖数据。
#[test]
fn creates_isolated_instance_without_copying_documents() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let root =
        std::env::temp_dir().join(format!("pinganchong-test-{}-{unique}", std::process::id()));
    fs::create_dir_all(root.join("bin")).unwrap();
    fs::create_dir_all(root.join("Documents")).unwrap();
    fs::create_dir_all(root.join("Documents/cache_server_data")).unwrap();
    fs::create_dir_all(root.join("Documents/res")).unwrap();
    fs::write(root.join("Launch.exe"), b"stub").unwrap();
    fs::write(root.join("bin/onmyoji.exe"), b"stub").unwrap();
    fs::write(root.join("Documents/private"), b"private").unwrap();
    fs::write(
        root.join("Documents/clientconfig"),
        br#"{"account":"official-fixture","launchVideoState":false}"#,
    )
    .unwrap();
    // defaults 为所有新目录共用的初值，已有目录自行保存的选项优先。
    let defaults = GameSettings::default();
    let id = "11111111-1111-4111-8111-111111111111";
    let instance = prepare_instance(&root, id, &defaults).unwrap();
    assert!(instance.join("bin/onmyoji.exe").is_file());
    assert!(!instance.join("Documents/private").exists());
    // settings 证明新实例只补入三项偏好，没有复制官方账号字段。
    let settings = crate::multi_config_files::read(&instance.join("Documents/clientconfig"))
        .unwrap()
        .unwrap()
        .0;
    assert_eq!(settings["launchVideoState"], true);
    assert_eq!(settings["font_hd_new"], true);
    assert_eq!(settings["ShowAttrDetail"], true);
    assert!(settings.get("account").is_none());
    fs::write(instance.join("Documents/instance"), b"keep").unwrap();
    let other = prepare_instance(&root, "22222222-2222-4222-8222-222222222222", &defaults).unwrap();
    assert!(!other.join("Documents/instance").exists());
    assert!(junction::exists(instance.join("Documents/res")).unwrap());
    assert!(junction::exists(other.join("Documents/cache_server_data")).unwrap());
    assert_eq!(prepare_instance(&root, id, &defaults).unwrap(), instance);
    assert!(instance.join("Documents/instance").is_file());
    // 本窗口独立保存的选项在重复启动准备后仍保留，公共初值只补缺失项。
    fs::write(
        instance.join("Documents/clientconfig"),
        br#"{"launchVideoState":false,"account":"own-fixture"}"#,
    )
    .unwrap();
    prepare_instance(&root, id, &defaults).unwrap();
    let restored = crate::multi_config_files::read(&instance.join("Documents/clientconfig"))
        .unwrap()
        .unwrap()
        .0;
    assert_eq!(restored["launchVideoState"], false);
    assert_eq!(restored["account"], "own-fixture");
    // account 使用账号启动及扫码绑定共用的 profile/game 目录布局和 prepare_at 入口。
    let profile = root.join("isolated-profile");
    fs::create_dir(&profile).unwrap();
    let account = prepare_at(&root, &profile.join("game"), &defaults).unwrap();
    let bound = crate::multi_config_files::read(&account.join("Documents/clientconfig"))
        .unwrap()
        .unwrap()
        .0;
    assert_eq!(bound["launchVideoState"], true);
    assert_eq!(bound["font_hd_new"], true);
    assert_eq!(bound["ShowAttrDetail"], true);
    assert!(bound.get("account").is_none());
    assert_eq!(
        fs::read(root.join("Documents/clientconfig")).unwrap(),
        br#"{"account":"official-fixture","launchVideoState":false}"#
    );
    // 官方后续新增 bin_patch 目录时，已有实例再次准备会自动补建共享联接。
    fs::create_dir_all(root.join("bin_patch")).unwrap();
    prepare_instance(&root, id, &defaults).unwrap();
    assert!(junction::exists(instance.join("bin_patch")).unwrap());
    assert_eq!(
        fs::canonicalize(instance.join("bin_patch")).unwrap(),
        fs::canonicalize(root.join("bin_patch")).unwrap()
    );
    junction::delete(instance.join("bin_patch")).unwrap();
    junction::delete(instance.join("bin")).unwrap();
    junction::delete(other.join("bin")).unwrap();
    junction::delete(account.join("bin")).unwrap();
    for dir in [&instance, &other, &account] {
        junction::delete(dir.join("Documents/res")).unwrap();
        junction::delete(dir.join("Documents/cache_server_data")).unwrap();
    }
    fs::remove_dir_all(root).unwrap();
}

// 非法路径标识不得创建实例。
#[test]
fn rejects_path_traversal() {
    assert!(validate_id("../../outside").is_err());
}

// 升级前置护盾摘除顶层与资源联接外壳后，已有实例再次准备应无损自动补建联接并保留账号独立配置。
#[test]
fn rebuilds_unlinked_shared_junctions_without_losing_account_config() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let root =
        std::env::temp_dir().join(format!("zaiji-relink-test-{}-{unique}", std::process::id()));
    for sub in ["bin", "res", "Documents/cache_server_data", "Documents/res"] {
        fs::create_dir_all(root.join(sub)).unwrap();
    }
    fs::write(root.join("bin/onmyoji.exe"), b"stub").unwrap();
    let profile = root.join("profile");
    fs::create_dir_all(&profile).unwrap();
    let instance = prepare_at(&root, &profile.join("game"), &GameSettings::default()).unwrap();
    fs::write(instance.join("Documents/account-note"), b"keep-me").unwrap();

    // 模拟安装器前置护盾通过 RemoveDirectoryW 摘除联接外壳、保留全部实体文件。
    fs::remove_dir(instance.join("bin")).unwrap();
    fs::remove_dir(instance.join("res")).unwrap();
    fs::remove_dir(instance.join("Documents/res")).unwrap();

    let rebuilt = prepare_at(&root, &instance, &GameSettings::default()).unwrap();
    assert_eq!(rebuilt, instance);
    assert!(junction::exists(instance.join("bin")).unwrap());
    assert!(junction::exists(instance.join("res")).unwrap());
    assert!(junction::exists(instance.join("Documents/res")).unwrap());
    assert_eq!(
        fs::read(instance.join("Documents/account-note")).unwrap(),
        b"keep-me"
    );

    for name in ["bin", "res", "Documents/res", "Documents/cache_server_data"] {
        junction::delete(instance.join(name)).unwrap();
    }
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn rolls_back_failed_new_instance_and_heals_missing_ready_marker() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let root = std::env::temp_dir().join(format!("zaiji-m16-test-{}-{unique}", std::process::id()));
    fs::create_dir_all(root.join("bin")).unwrap();
    fs::write(root.join("Launch.exe"), b"stub").unwrap();
    fs::write(root.join("bin/onmyoji.exe"), b"stub").unwrap();

    // 1) 缺失 Documents/res 导致首次初始化失败时，新建的半成品实例目录必须原子回滚清除。
    let failed_inst = root.join("failed-instance");
    assert!(prepare_at(&root, &failed_inst, &GameSettings::default()).is_err());
    assert!(!failed_inst.exists());

    // 2) 补齐资源后初始化成功；若后续 .pinganchong-ready 标记丢失，prepare_at 自动非破坏性修复壳层并保留配置。
    fs::create_dir_all(root.join("Documents/cache_server_data")).unwrap();
    fs::create_dir_all(root.join("Documents/res")).unwrap();
    let healed_inst = root.join("healed-instance");
    prepare_at(&root, &healed_inst, &GameSettings::default()).unwrap();
    fs::write(healed_inst.join("Documents/user-keep"), b"precious").unwrap();
    fs::remove_file(healed_inst.join(".pinganchong-ready")).unwrap();
    fs::remove_dir(healed_inst.join("bin")).unwrap();

    prepare_at(&root, &healed_inst, &GameSettings::default()).unwrap();
    assert!(healed_inst.join(".pinganchong-ready").is_file());
    assert!(junction::exists(healed_inst.join("bin")).unwrap());
    assert_eq!(
        fs::read(healed_inst.join("Documents/user-keep")).unwrap(),
        b"precious"
    );
    let _ = crate::storage::safe_remove::safe_remove_tree(&root, &std::env::temp_dir());
}
