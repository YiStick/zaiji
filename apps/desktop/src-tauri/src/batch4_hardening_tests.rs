//! 批次 4 桌面端 Tauri 安全加固回归单测（一）：窗口隔离、同句柄三元组、受锁批量目录、导出边界、更新限流/待重启与绘卷淘汰。

use crate::{
    batch_reader::io::{BATCH_JOBS_SUBDIR, prepare_locked_batch_job_dir},
    launcher_exec::sweep_stale_batch_temp_dirs,
    lineup_export_fs::validate_export_dir,
    memory_probe::same_process_identity,
    official_banner::{
        manifest::{BUILTIN_BANNER_ID, MAX_CACHED_OFFICIAL_BANNERS},
        sync::ingest_verified_banner,
    },
    pet_model_archive::sha256_file,
    updater::{
        UpdaterState,
        manifest::{DeltaFileOp, DeltaOpKind, DeltaPackage},
        manifest_validate::{
            MAX_DELTA_DOWNLOAD_BYTES, MAX_FULL_INSTALLER_BYTES, parse_and_validate_manifest,
        },
        pending_restart::is_delta_already_applied_on_disk,
    },
    win_security::current_user_profile_prefix,
    window_acl::{
        check_main_or_fengmo_window_label, check_main_or_pet_window_label, check_main_window_label,
    },
};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
    time::Duration,
};
use zaiji_multi_launch::{AccountProcess, storage::safe_remove::safe_remove_tree};

static CASE_SEQ: AtomicU64 = AtomicU64::new(1);

fn temp_case_dir(tag: &str) -> PathBuf {
    let id = CASE_SEQ.fetch_add(1, Ordering::Relaxed);
    let dir = std::env::temp_dir().join(format!("zaiji-b4-{tag}-{}-{id}", std::process::id()));
    fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
fn window_acl_memory_triple_batch_dacl_and_export_dir_guards_work() {
    assert!(check_main_window_label("main").is_ok());
    assert!(check_main_window_label("desktop-pet").is_err());
    assert!(check_main_window_label("pet-fengmo").is_err());
    assert!(check_main_or_pet_window_label("main").is_ok());
    assert!(check_main_or_pet_window_label("desktop-pet").is_ok());
    assert!(check_main_or_pet_window_label("pet-fengmo").is_err());
    assert!(check_main_or_pet_window_label("attacker").is_err());
    assert!(check_main_or_fengmo_window_label("main").is_ok());
    assert!(check_main_or_fengmo_window_label("pet-fengmo").is_ok());
    assert!(check_main_or_fengmo_window_label("desktop-pet").is_err());
    assert!(check_main_or_fengmo_window_label("").is_err());

    let expected = AccountProcess {
        window_id: "w1".into(),
        pid: 4321,
        created: 987_654_321,
        image: r"C:\Games\Onmyoji\bin\onmyoji_future.exe".into(),
    };
    let ok_img = r"\\?\c:\games\onmyoji\bin\onmyoji_future.exe";
    assert!(same_process_identity(987_654_321, ok_img, &expected));
    assert!(!same_process_identity(987_654_322, ok_img, &expected));
    assert!(!same_process_identity(
        987_654_321,
        r"C:\Windows\notepad.exe",
        &expected
    ));

    let root = temp_case_dir("batch-export");
    let uuid = "11111111-2222-4333-8444-555555555555";
    let (batch_root, job_dir) = prepare_locked_batch_job_dir(&root, uuid).unwrap();
    assert_eq!(batch_root, root.join(BATCH_JOBS_SUBDIR));
    assert!(job_dir.is_dir() && prepare_locked_batch_job_dir(&root, uuid).is_err());
    sweep_stale_batch_temp_dirs(&batch_root, Duration::ZERO);
    assert!(!job_dir.exists());

    assert!(validate_export_dir(&root.join("safe-out")).is_ok());
    for bad in [
        r"\\10.0.0.1\share\out",
        r"C:\",
        r"C:\Temp\.\sub",
        r"C:\ProgramData\ZaijiOut",
    ] {
        assert!(
            validate_export_dir(Path::new(bad)).is_err(),
            "should block {bad}"
        );
    }
    if let Some(me) = current_user_profile_prefix()
        && let Some((users_parent, _)) = me.rsplit_once('\\')
    {
        let other = PathBuf::from(format!(r"{users_parent}\__other_user_b4__\Downloads"));
        assert!(validate_export_dir(&other).is_err());
    }
    let _ = safe_remove_tree(&root, &std::env::temp_dir());
}

#[test]
fn updater_size_bounds_pending_restart_and_banner_eviction_work() {
    let sha = "a".repeat(64);
    let make_manifest = |full_sz: u64, delta_sz: u64| {
        serde_json::json!({
            "schemaVersion": 1, "version": "0.2.0", "publishedAt": "2026-12-27T00:00:00Z",
            "notes": "b4", "releaseTag": "v0.2.0",
            "fullInstaller": { "assetFile": "setup.exe", "sizeBytes": full_sz, "sha256": sha },
            "deltas": [{
                "fromVersion": "0.1.9", "baseExeSha256": sha, "assetFile": "delta.zip",
                "sizeBytes": delta_sz, "sha256": sha,
                "files": [{ "path": "Zaiji.exe", "op": "replace", "targetSha256": sha, "patchEntry": "Zaiji.exe" }]
            }]
        }).to_string()
    };
    for (f, d) in [
        (0, 1024),
        (MAX_FULL_INSTALLER_BYTES + 1, 1024),
        (1024, 0),
        (1024, MAX_DELTA_DOWNLOAD_BYTES + 1),
    ] {
        assert!(parse_and_validate_manifest(&make_manifest(f, d)).is_err());
    }
    assert!(parse_and_validate_manifest(&make_manifest(4096, 2048)).is_ok());

    let root = temp_case_dir("pending-banner");
    let install_dir = root.join("install");
    fs::create_dir_all(install_dir.join("readers")).unwrap();
    let (exe, dll) = (
        install_dir.join("Zaiji.exe"),
        install_dir.join("readers/agent.dll"),
    );
    fs::write(&exe, b"NEW_EXE_V2").unwrap();
    fs::write(&dll, b"NEW_DLL_V2").unwrap();
    let (exe_sha, dll_sha) = (sha256_file(&exe).unwrap(), sha256_file(&dll).unwrap());
    let delta = DeltaPackage {
        from_version: "0.1.9".into(),
        base_exe_sha256: "b".repeat(64),
        asset_file: "d.zip".into(),
        size_bytes: 512,
        sha256: "c".repeat(64),
        files: vec![
            DeltaFileOp {
                path: "Zaiji.exe".into(),
                op: DeltaOpKind::Patch,
                base_sha256: Some("b".repeat(64)),
                target_sha256: Some(exe_sha.clone()),
                patch_entry: Some("Zaiji.zjp".into()),
            },
            DeltaFileOp {
                path: "readers/agent.dll".into(),
                op: DeltaOpKind::Replace,
                base_sha256: None,
                target_sha256: Some(dll_sha),
                patch_entry: Some("agent.dll".into()),
            },
            DeltaFileOp {
                path: "readers/old.dll".into(),
                op: DeltaOpKind::Delete,
                base_sha256: None,
                target_sha256: None,
                patch_entry: None,
            },
        ],
    };
    assert!(is_delta_already_applied_on_disk(&install_dir, &delta, &exe_sha).unwrap());
    assert!(!is_delta_already_applied_on_disk(&install_dir, &delta, &"0".repeat(64)).unwrap());
    let state = UpdaterState::default();
    state.record_pending_restart("0.2.0");
    assert!(state.is_pending_restart_for("0.2.0"));

    let banners_dir = root.join("banners");
    for i in 0..15_u8 {
        let png = [0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a, i];
        let m = ingest_verified_banner(
            &banners_dir,
            "https://yys.res.netease.com/b.png",
            &png,
            "2026-12-27",
            u64::from(i) + 1,
        )
        .unwrap();
        assert!(m.items.iter().filter(|it| !it.builtin).count() <= MAX_CACHED_OFFICIAL_BANNERS);
        assert!(m.items.iter().any(|it| it.id == BUILTIN_BANNER_ID));
    }
    let _ = safe_remove_tree(&root, &std::env::temp_dir());
}
