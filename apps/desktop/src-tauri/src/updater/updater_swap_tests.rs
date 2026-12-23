//! 增量更新两阶段原子替换、备份清理、路径白名单、SemVer 与 `--wait-pid` 解析单测。

use super::{
    apply::{prepare_delta_outputs, verify_local_delta_bases},
    install_swap::{cleanup_stale_backups, cleanup_stale_staging, commit_install_dir_swap},
    manifest::{
        DeltaFileOp, DeltaOpKind, DeltaPackage, build_latest_manifest_url, build_release_asset_url,
        is_newer_version,
    },
    manifest_validate::{parse_and_validate_manifest, validate_install_rel_path},
    updater_tests::{unique_temp_dir, write_sample_delta},
    wait_pid::parse_wait_pid,
};
use crate::pet_model_archive::sha256_file;
use std::fs;

#[test]
fn delta_prepare_swap_and_cleanup_work_end_to_end() {
    let dir = unique_temp_dir("swap");
    let install_dir = dir.join("install");
    let extracted_dir = dir.join("extracted");
    let output_dir = dir.join("outputs");
    fs::create_dir_all(install_dir.join("readers")).unwrap();
    fs::create_dir_all(&extracted_dir).unwrap();

    let exe_path = install_dir.join("Zaiji.exe");
    let old_reader = install_dir.join("readers/old.dll");
    let keep_reader = install_dir.join("readers/keep.dll");
    fs::write(&exe_path, b"OLD_EXE_DATA_BLOCK").unwrap();
    fs::write(&old_reader, b"obsolete").unwrap();
    fs::write(&keep_reader, b"stay-untouched").unwrap();

    let mut ops = vec![0x02];
    ops.extend_from_slice(&4_u32.to_le_bytes());
    ops.extend_from_slice(b"NEW_");
    ops.push(0x01);
    ops.extend_from_slice(&4_u64.to_le_bytes());
    ops.extend_from_slice(&14_u32.to_le_bytes());
    ops.push(0x00);
    write_sample_delta(&extracted_dir.join("Zaiji.exe.zjp"), 18, &ops);
    fs::write(extracted_dir.join("new.dll"), b"fresh-dll").unwrap();

    let tmp_expected = dir.join("expected.exe");
    fs::write(&tmp_expected, b"NEW_EXE_DATA_BLOCK").unwrap();
    let base_sha = sha256_file(&exe_path).unwrap();
    let target_sha = sha256_file(&tmp_expected).unwrap();
    let new_dll_sha = sha256_file(&extracted_dir.join("new.dll")).unwrap();

    let delta = DeltaPackage {
        from_version: "0.1.0".into(),
        base_exe_sha256: base_sha.clone(),
        asset_file: "delta.zip".into(),
        size_bytes: 128,
        sha256: "b".repeat(64),
        files: vec![
            DeltaFileOp {
                path: "Zaiji.exe".into(),
                op: DeltaOpKind::Patch,
                base_sha256: Some(base_sha.clone()),
                target_sha256: Some(target_sha),
                patch_entry: Some("Zaiji.exe.zjp".into()),
            },
            DeltaFileOp {
                path: "readers/new.dll".into(),
                op: DeltaOpKind::Replace,
                base_sha256: None,
                target_sha256: Some(new_dll_sha),
                patch_entry: Some("new.dll".into()),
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

    assert!(verify_local_delta_bases(&install_dir, &delta, &base_sha).unwrap());
    prepare_delta_outputs(&install_dir, &delta, &extracted_dir, &output_dir).unwrap();
    commit_install_dir_swap(&install_dir, &delta, &output_dir).unwrap();

    assert_eq!(fs::read(&exe_path).unwrap(), b"NEW_EXE_DATA_BLOCK");
    assert_eq!(
        fs::read(install_dir.join("readers/new.dll")).unwrap(),
        b"fresh-dll"
    );
    assert!(!old_reader.exists());
    assert_eq!(fs::read(&keep_reader).unwrap(), b"stay-untouched");

    cleanup_stale_backups(&install_dir);
    let left_backups: Vec<_> = fs::read_dir(&install_dir)
        .unwrap()
        .flatten()
        .filter(|e| e.file_name().to_string_lossy().starts_with(".update-"))
        .collect();
    assert!(left_backups.is_empty());
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn path_allowlist_semver_urls_and_wait_pid_parsing_enforce_boundaries() {
    assert!(validate_install_rel_path("Zaiji.exe").is_ok());
    assert!(validate_install_rel_path("readers/zaiji_live_agent_v1.dll").is_ok());
    assert!(validate_install_rel_path("pet-models/shiranui/shiranui.glb").is_ok());
    assert!(validate_install_rel_path("../outside.exe").is_err());
    assert!(validate_install_rel_path("other.exe").is_err());
    assert!(validate_install_rel_path("readers/CON.dll").is_err());

    assert!(is_newer_version("0.1.0-test.129", "0.1.0").unwrap());
    assert!(is_newer_version("0.1.0", "0.1.1").unwrap());
    assert!(!is_newer_version("0.1.1", "0.1.1").unwrap());
    assert!(!is_newer_version("0.2.0", "0.1.9").unwrap());

    assert_eq!(
        build_latest_manifest_url(Some("https://ghproxy.net")).unwrap(),
        "https://ghproxy.net/https://github.com/YiStick/zaiji/releases/latest/download/update-manifest.json"
    );
    assert!(build_latest_manifest_url(Some("http://insecure.example")).is_err());
    assert!(build_release_asset_url("v0.1.1", "../evil.exe", None).is_err());

    assert_eq!(
        parse_wait_pid(["Zaiji.exe", "--wait-pid", "4321"]),
        Some(4321)
    );
    assert_eq!(parse_wait_pid(["Zaiji.exe", "--wait-pid", "0"]), None);
    assert_eq!(parse_wait_pid(["Zaiji.exe"]), None);

    let sha = "a".repeat(64);
    let dup_payload = serde_json::json!({
        "schemaVersion": 1,
        "version": "0.1.1",
        "publishedAt": "2026-12-23T12:00:00Z",
        "notes": "",
        "releaseTag": "v0.1.1",
        "fullInstaller": { "assetFile": "zaiji-0.1.1-x64-setup.exe", "sizeBytes": 100, "sha256": sha },
        "deltas": [{
            "fromVersion": "0.1.0",
            "baseExeSha256": sha,
            "assetFile": "delta.zip",
            "sizeBytes": 100,
            "sha256": sha,
            "files": [
                { "path": "Zaiji.exe", "op": "delete" },
                { "path": "zaiji.exe", "op": "delete" }
            ]
        }]
    })
    .to_string();
    assert!(parse_and_validate_manifest(&dup_payload).is_err());

    let local_dir = unique_temp_dir("staging-clean");
    let job_dir = local_dir.join("updater-staging/job-123");
    fs::create_dir_all(&job_dir).unwrap();
    fs::write(job_dir.join("setup.exe"), b"MZ").unwrap();
    cleanup_stale_staging(&local_dir);
    assert!(!job_dir.exists());
    let _ = fs::remove_dir_all(&local_dir);
}
