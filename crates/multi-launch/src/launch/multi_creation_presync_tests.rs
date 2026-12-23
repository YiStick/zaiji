//! 批量启动前共享资源预同步单测：验证多账号实体缓存目录会在首窗拉起前统一归档并切回联接。

use super::presync_batch_resources;
use crate::{
    multi_creation_protocol::{CreationEntry, CreationInput},
    multi_game_settings::GameSettings,
    multi_instance::prepare_at,
    multi_launch_options::LaunchPriority,
    runtime::MultiServices,
    storage::safe_remove::safe_remove_tree,
};
use std::{
    fs,
    os::windows::fs::MetadataExt,
    sync::atomic::AtomicBool,
    time::{SystemTime, UNIX_EPOCH},
};

#[test]
fn presync_migrates_unlinked_account_resource_dirs_before_batch_spawn() {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let base = std::env::temp_dir().join(format!("zaiji-presync-{}-{stamp}", std::process::id()));
    let root = base.join("game");
    let app_data = base.join("appdata");
    for sub in [
        "bin",
        "Documents/cache_server_data",
        "Documents/local_shader_cache",
        "Documents/res",
    ] {
        fs::create_dir_all(root.join(sub)).unwrap();
    }
    fs::write(root.join("Launch.exe"), b"stub").unwrap();
    fs::write(root.join("bin/onmyoji.exe"), b"stub").unwrap();

    let acc1 = "11111111-1111-4111-8111-111111111111";
    let acc2 = "22222222-2222-4222-8222-222222222222";
    let g1 = app_data
        .join("multi-accounts")
        .join(acc1)
        .join("profile/game");
    let g2 = app_data
        .join("multi-accounts")
        .join(acc2)
        .join("profile/game");
    fs::create_dir_all(g1.parent().unwrap()).unwrap();
    fs::create_dir_all(g2.parent().unwrap()).unwrap();
    prepare_at(&root, &g1, &GameSettings::default()).unwrap();
    prepare_at(&root, &g2, &GameSettings::default()).unwrap();

    // 模拟第二个账号存在未联接的实体缓存目录（如运行期重建的 cache_server_data / local_shader_cache）。
    for name in ["cache_server_data", "local_shader_cache"] {
        let target = g2.join("Documents").join(name);
        junction::delete(&target).unwrap();
        fs::create_dir_all(&target).unwrap();
        fs::write(target.join("local.dat"), b"keep").unwrap();
    }

    let services = MultiServices::headless(app_data.clone());
    let input = CreationInput {
        token: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa".into(),
        root: root.to_string_lossy().into_owned(),
        entries: vec![
            CreationEntry {
                id: "33333333-3333-4333-8333-333333333333".into(),
                account_id: Some(acc1.into()),
                width: 1280,
                height: 720,
            },
            CreationEntry {
                id: "44444444-4444-4444-8444-444444444444".into(),
                account_id: Some(acc2.into()),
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

    assert!(junction::exists(g2.join("Documents/cache_server_data")).unwrap());
    assert!(junction::exists(g2.join("Documents/local_shader_cache")).unwrap());
    let backup = fs::read_dir(g2.join(".resource-backups"))
        .unwrap()
        .next()
        .unwrap()
        .unwrap()
        .path();
    assert_eq!(
        fs::read(backup.join("cache_server_data/local.dat")).unwrap(),
        b"keep"
    );
    assert_eq!(
        fs::read(backup.join("local_shader_cache/local.dat")).unwrap(),
        b"keep"
    );

    safe_remove_tree(&base, &std::env::temp_dir()).unwrap();
}

#[test]
fn presync_respects_cancel_flag_before_touching_remaining_entries() {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let base = std::env::temp_dir().join(format!(
        "zaiji-presync-cancel-{}-{stamp}",
        std::process::id()
    ));
    let root = base.join("game");
    let app_data = base.join("appdata");
    for sub in ["bin", "Documents/cache_server_data", "Documents/res"] {
        fs::create_dir_all(root.join(sub)).unwrap();
    }
    fs::write(root.join("Launch.exe"), b"stub").unwrap();
    fs::write(root.join("bin/onmyoji.exe"), b"stub").unwrap();

    let acc1 = "11111111-1111-4111-8111-111111111111";
    let g1 = app_data
        .join("multi-accounts")
        .join(acc1)
        .join("profile/game");
    fs::create_dir_all(g1.parent().unwrap()).unwrap();
    prepare_at(&root, &g1, &GameSettings::default()).unwrap();
    let target = g1.join("Documents/cache_server_data");
    junction::delete(&target).unwrap();
    fs::create_dir_all(&target).unwrap();

    let services = MultiServices::headless(app_data);
    let input = CreationInput {
        token: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb".into(),
        root: root.to_string_lossy().into_owned(),
        entries: vec![CreationEntry {
            id: "55555555-5555-4555-8555-555555555555".into(),
            account_id: Some(acc1.into()),
            width: 1280,
            height: 720,
        }],
        high_dpi: true,
        priority: LaunchPriority::BelowNormal,
        group_size: 2,
        stagger_ms: 450,
    };
    presync_batch_resources(&input, &services, &AtomicBool::new(true));

    assert_eq!(
        fs::symlink_metadata(&target).unwrap().file_attributes() & 0x400,
        0
    );
    safe_remove_tree(&base, &std::env::temp_dir()).unwrap();
}
