//! 增量更新两阶段原子替换、备份清理、路径白名单、SemVer 与 `--wait-pid` 解析单测。

use super::{
    apply::{prepare_delta_outputs, verify_local_delta_bases},
    download::PartialDownloadGuard,
    install_swap::{cleanup_stale_backups, cleanup_stale_staging, commit_install_dir_swap},
    manifest::{
        DeltaFileOp, DeltaOpKind, DeltaPackage, build_latest_manifest_url, build_release_asset_url,
        is_newer_version,
    },
    manifest_validate::{parse_and_validate_manifest, validate_install_rel_path},
    runner::prepare_locked_work_dir_in,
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
    // 验证同卷替换落位后的主程序保留只读执行打开能力（不会丢失 Authenticated Users GRGX 权限）。
    let exec_open = std::fs::OpenOptions::new()
        .read(true)
        .open(&exe_path)
        .expect("updated exe must remain readable after atomic stage rename");
    drop(exec_open);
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

#[rustfmt::skip]
#[test]
fn path_allowlist_semver_urls_and_wait_pid_parsing_enforce_boundaries() {
    for ok in ["Zaiji.exe", "readers/zaiji_live_agent_v1.dll", "pet-models/shiranui/shiranui.glb"] {
        assert!(validate_install_rel_path(ok).is_ok());
    }
    for bad in ["../outside.exe", "other.exe", "readers/CON.dll"] {
        assert!(validate_install_rel_path(bad).is_err());
    }
    assert!(is_newer_version("0.1.0-test.129", "0.1.0").unwrap() && is_newer_version("0.1.0", "0.1.1").unwrap());
    assert!(!is_newer_version("0.1.1", "0.1.1").unwrap() && !is_newer_version("0.2.0", "0.1.9").unwrap());
    assert_eq!(
        build_latest_manifest_url(Some("https://ghproxy.net")).unwrap(),
        "https://ghproxy.net/https://github.com/YiStick/zaiji/releases/latest/download/update-manifest.json"
    );
    assert!(build_latest_manifest_url(Some("http://insecure.example")).is_err());
    assert!(build_release_asset_url("v0.1.1", "../evil.exe", None).is_err());
    assert_eq!(parse_wait_pid(["Zaiji.exe", "--wait-pid", "4321"]), Some(4321));
    assert_eq!(parse_wait_pid(["Zaiji.exe", "--wait-pid", "0"]), None);
    assert_eq!(parse_wait_pid(["Zaiji.exe"]), None);

    let sha = "a".repeat(64);
    let dup_payload = serde_json::json!({
        "schemaVersion": 1, "version": "0.1.1", "publishedAt": "2026-12-23T12:00:00Z", "notes": "", "releaseTag": "v0.1.1",
        "fullInstaller": { "assetFile": "zaiji-0.1.1-x64-setup.exe", "sizeBytes": 100, "sha256": sha },
        "deltas": [{
            "fromVersion": "0.1.0", "baseExeSha256": sha, "assetFile": "delta.zip", "sizeBytes": 100, "sha256": sha,
            "files": [{ "path": "Zaiji.exe", "op": "delete" }, { "path": "zaiji.exe", "op": "delete" }]
        }]
    }).to_string();
    assert!(parse_and_validate_manifest(&dup_payload).is_err());

    let local_dir = unique_temp_dir("staging-clean");
    let ((_, work1), (_, work2)) = (prepare_locked_work_dir_in(&local_dir).unwrap(), prepare_locked_work_dir_in(&local_dir).unwrap());
    assert_ne!(work1, work2);
    let n1 = work1.file_name().unwrap().to_str().unwrap();
    assert!(n1.starts_with("job-") && n1.rsplit_once('-').is_some_and(|(_, hex)| hex.len() == 32));

    let part_path = work1.join("aborted.part");
    { let mut g = PartialDownloadGuard::open_exclusive(&part_path).unwrap(); g.write_chunk(b"unflushed").unwrap(); }
    assert!(!part_path.exists());
    let dir_target = work1.join("dir-slot");
    fs::create_dir(&dir_target).unwrap();
    assert!(PartialDownloadGuard::open_exclusive(&dir_target).is_err());
    let ok_path = work1.join("ok.bin");
    let mut g_ok = PartialDownloadGuard::open_exclusive(&ok_path).unwrap();
    g_ok.write_chunk(b"complete-payload").unwrap();
    g_ok.commit().unwrap();
    assert_eq!(fs::read(&ok_path).unwrap(), b"complete-payload");

    cleanup_stale_staging(&local_dir);
    assert!(!work1.exists() && !work2.exists());

    // 若安装目录下子路径被替换为 NTFS 目录联接，自顶向下检查必须阻断增量替换且不得穿透删除目标文件。
    let (junc_install, victim_dir) = (local_dir.join("junc-install"), local_dir.join("victim-real"));
    fs::create_dir_all(&junc_install).unwrap();
    fs::create_dir_all(&victim_dir).unwrap();
    fs::write(victim_dir.join("old.dll"), b"protected-victim").unwrap();
    let junc_readers = junc_install.join("readers");
    assert!(std::process::Command::new("cmd").args(["/c", "mklink", "/J"]).arg(&junc_readers).arg(&victim_dir).output().unwrap().status.success());
    let del_delta = DeltaPackage {
        from_version: "0.1.0".into(), base_exe_sha256: sha.clone(), asset_file: "d.zip".into(), size_bytes: 10, sha256: sha.clone(),
        files: vec![DeltaFileOp { path: "readers/old.dll".into(), op: DeltaOpKind::Patch, base_sha256: Some(sha.clone()), target_sha256: Some(sha.clone()), patch_entry: Some("x.zjp".into()) }],
    };
    assert!(!verify_local_delta_bases(&junc_install, &del_delta, &sha).unwrap());
    let mut swap_del = del_delta;
    swap_del.files[0].op = DeltaOpKind::Delete;
    assert!(commit_install_dir_swap(&junc_install, &swap_del, &local_dir).is_err());
    // 将联接外壳收紧为 0-ACE 空 DACL（模拟 ERROR_ACCESS_DENIED）后，自顶向下 Fail-Closed 仍必须阻断而非放行穿透。
    let _ = std::process::Command::new("icacls").arg(&junc_readers).args(["/L", "/inheritance:r"]).output();
    assert!(commit_install_dir_swap(&junc_install, &swap_del, &local_dir).is_err());
    assert_eq!(fs::read(victim_dir.join("old.dll")).unwrap(), b"protected-victim");
    let _ = std::process::Command::new("icacls")
        .arg(&junc_readers)
        .args(["/L", "/reset"])
        .output();
    let _ = fs::remove_dir(&junc_readers);
    let _ = fs::remove_dir_all(&local_dir);
}
