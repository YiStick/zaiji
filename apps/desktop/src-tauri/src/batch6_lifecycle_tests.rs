//! 批次 6 生命周期、目录迁移防覆盖、读取器句柄容忍清理、会话三元组与 L2 尾随刷盘单测。

use crate::{
    client_settings::{ClientSettings, save as save_settings},
    client_settings_backup::{flush_pending_sync, read_snapshot_settings_bytes, sync_after_save},
    launcher_exec::{
        check_bridge_cooldown, record_bridge_timeout_with, sweep_stale_reader_results_with,
    },
    location_commands::{LocationRequest, prune_dead_sessions_with, update_sessions_for_process},
    official_banner::manifest::is_safe_banner_file_name,
    pet_model_migrate::migrate_pet_models,
    pet_model_staging::now_utc_iso,
    pet_model_store::{InstalledPetModel, write_meta_atomic},
    reader_paths::runtime::prune_stale_copies,
};
use std::{
    collections::BTreeMap,
    fs::{self, OpenOptions},
    os::windows::fs::OpenOptionsExt,
    path::PathBuf,
    sync::atomic::{AtomicU64, Ordering},
    time::Duration,
};
use zaiji_multi_launch::AccountProcess;

static SEQ: AtomicU64 = AtomicU64::new(1);

fn temp_dir(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!(
        "zaiji-b6-life-{tag}-{}-{}",
        std::process::id(),
        SEQ.fetch_add(1, Ordering::Relaxed)
    ));
    fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
fn guards_migration_conflicts_and_reader_runtime_pruning_under_locked_handles() {
    let root = temp_dir("migrate-and-prune");
    let default_models = root.join("default-models");
    let config_path = root.join("settings/pet-model-dir.json");
    let target_models = root.join("user-drive");
    fs::create_dir_all(default_models.join("shiranui")).unwrap();
    fs::write(default_models.join("shiranui/shiranui.glb"), b"glb").unwrap();
    write_meta_atomic(
        &default_models.join("shiranui"),
        &InstalledPetModel {
            id: "shiranui".into(),
            version: "1.0.0".into(),
            size_bytes: 3,
            sha256: "c".repeat(64),
            source: "builtin".into(),
            installed_at: now_utc_iso(),
        },
    )
    .unwrap();
    fs::create_dir_all(target_models.join("shiranui")).unwrap();
    fs::write(target_models.join("shiranui/my-photo.jpg"), b"precious").unwrap();
    assert!(migrate_pet_models(&default_models, &config_path, Some(&target_models)).is_err());
    assert_eq!(
        fs::read(target_models.join("shiranui/my-photo.jpg")).unwrap(),
        b"precious"
    );

    let rt_dir = root.join("reader-runtime");
    fs::create_dir_all(&rt_dir).unwrap();
    let active_dll = rt_dir.join("zaiji_live_agent_v1-active.dll");
    let stale_free = rt_dir.join("zaiji_live_agent_v1-old1.dll");
    let stale_locked = rt_dir.join("zaiji_live_agent_v1-old2.dll");
    for f in [&active_dll, &stale_free, &stale_locked] {
        fs::write(f, b"dll").unwrap();
    }
    let game_lock = OpenOptions::new()
        .read(true)
        .share_mode(1)
        .open(&stale_locked)
        .unwrap();
    prune_stale_copies(&rt_dir, &[&active_dll]);
    assert!(active_dll.is_file());
    assert!(!stale_free.exists());
    assert!(stale_locked.is_file());
    drop(game_lock);
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn isolates_location_sessions_cooldowns_banner_names_and_flushes_trailing_l2_backup() {
    let root = temp_dir("sessions-and-l2");
    let p_old = AccountProcess {
        window_id: String::new(),
        pid: 7777,
        created: 100,
        image: r"C:\onmyoji.exe".into(),
    };
    let p_reused = AccountProcess {
        created: 200,
        ..p_old.clone()
    };
    record_bridge_timeout_with(&p_old, Duration::from_secs(5));
    assert!(check_bridge_cooldown(&p_old).is_err());
    assert!(check_bridge_cooldown(&p_reused).is_ok());

    let mut sessions = Vec::new();
    let req = LocationRequest {
        pid: 7777,
        action: "apply".into(),
        lat: Some(30.0),
        lng: Some(120.0),
    };
    let mut apply_res = serde_json::json!({"status":"ok","identity":[1,1],"original":{"x":1}});
    update_sessions_for_process(&mut sessions, &req, &p_old, &mut apply_res);
    prune_dead_sessions_with(&mut sessions, |_| Some(p_reused.clone()));
    assert!(sessions.is_empty());

    let res_dir = root.join("reader-results");
    fs::create_dir_all(&res_dir).unwrap();
    fs::write(res_dir.join("result-9999.json"), b"{}").unwrap();
    sweep_stale_reader_results_with(&res_dir, |_| false);
    assert!(!res_dir.join("result-9999.json").exists());

    assert!(!is_safe_banner_file_name("D:evil.png"));
    assert!(is_safe_banner_file_name("official-123456.png"));

    let settings_path = root.join("settings/client.json");
    fs::create_dir_all(settings_path.parent().unwrap()).unwrap();
    let backup_dir = root.join("l2-backup");
    fs::create_dir_all(&backup_dir).unwrap();
    let make_cfg = |tag: &str| ClientSettings {
        version: 1,
        values: BTreeMap::from([(
            "pinganchong-multi-v1".into(),
            serde_json::json!({ "root": tag, "profiles": [] }).to_string(),
        )]),
    };
    save_settings(&settings_path, &make_cfg("first-burst")).unwrap();
    sync_after_save(&settings_path, None, Some(&backup_dir), true);
    save_settings(&settings_path, &make_cfg("second-trailing")).unwrap();
    sync_after_save(&settings_path, None, Some(&backup_dir), true);
    flush_pending_sync();
    let snapped = String::from_utf8(read_snapshot_settings_bytes(&backup_dir).unwrap()).unwrap();
    assert!(snapped.contains("second-trailing"));
    let _ = fs::remove_dir_all(&root);
}
