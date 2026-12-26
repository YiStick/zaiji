//! 批次 6 更新器锁句柄、桌崽/逢魔死锁消除、协议边界与模型清单 Ed25519 验签回归单测。

use crate::{
    desktop_pet::PetControl,
    pet_catalog_fetch::{
        VerifiedPetCatalogState,
        verify::{PET_CATALOG_ENVELOPE_FORMAT, verify_and_cache_pet_catalog},
    },
    pet_fengmo_window::FengmoPopupControl,
    pet_model_download_guard::PetDownloadState,
    pet_position_math::PetSavedPosition,
    pet_position_store::update_last_position_atomic,
    pet_startup_guard::has_usable_model_in,
    protocol_utils::{canonicalize_safe_protocol_root, read_bounded_protocol_file},
    updater::{
        UpdaterState, full_installer::open_and_verify_locked_installer,
        install_swap::rollback_failed_swap,
    },
};
use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64_STANDARD};
use ed25519_dalek::{Signer, SigningKey};
use sha2::{Digest, Sha256};
use std::{
    fs::{self, OpenOptions},
    os::windows::fs::OpenOptionsExt,
    path::PathBuf,
    sync::{
        Arc,
        atomic::{AtomicU64, Ordering},
    },
    thread,
};
use tauri::http::StatusCode;

static SEQ: AtomicU64 = AtomicU64::new(1);

fn temp_dir(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!(
        "zaiji-b6-sec-{tag}-{}-{}",
        std::process::id(),
        SEQ.fetch_add(1, Ordering::Relaxed)
    ));
    fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
fn locked_installer_blocks_concurrent_writes_and_rollback_preserves_blocked_backup() {
    let root = temp_dir("updater-lock");
    let installer = root.join("zaiji-setup.exe");
    let bytes = b"MZ-verified-installer-payload";
    fs::write(&installer, bytes).unwrap();
    let expected_sha = format!("{:x}", Sha256::digest(bytes));

    assert!(open_and_verify_locked_installer(&installer, &"0".repeat(64)).is_err());
    let locked = open_and_verify_locked_installer(&installer, &expected_sha).unwrap();
    assert!(OpenOptions::new().write(true).open(&installer).is_err());
    assert!(OpenOptions::new().read(true).open(&installer).is_ok());
    drop(locked);

    let updater_state = UpdaterState::default();
    let u_guard = updater_state.try_begin().unwrap();
    u_guard.try_enter_commit().unwrap();
    assert!(!updater_state.cancel().unwrap());
    drop(u_guard);

    let dl_state = PetDownloadState::default();
    let d_guard = dl_state.try_begin("shiranui").unwrap();
    d_guard.try_enter_commit().unwrap();
    assert!(!dl_state.cancel("shiranui").unwrap());
    drop(d_guard);

    let install_dir = root.join("install");
    let stage_dir = install_dir.join(".update-stage-1");
    let backup_dir = install_dir.join(".update-backup-1");
    fs::create_dir_all(&stage_dir).unwrap();
    fs::create_dir_all(&backup_dir).unwrap();
    let bak_exe = backup_dir.join("Zaiji.exe");
    fs::write(&bak_exe, b"OLD_GOOD_EXE").unwrap();
    let blocker = OpenOptions::new()
        .read(true)
        .share_mode(0)
        .open(&bak_exe)
        .unwrap();
    let restored = rollback_failed_swap(
        &install_dir,
        &stage_dir,
        &backup_dir,
        &[],
        &[PathBuf::from("Zaiji.exe")],
    );
    assert!(!restored);
    assert!(bak_exe.is_file());
    drop(blocker);
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn pet_and_fengmo_locks_run_concurrently_with_ui_thread_callbacks_without_deadlock() {
    let root = temp_dir("lock-hierarchy");
    let pos_file = root.join("desktop-pet-position.json");
    let pet_ctrl = Arc::new(PetControl::default());
    let fengmo_ctrl = Arc::new(FengmoPopupControl::default());

    let fengmo_ui = Arc::clone(&fengmo_ctrl);
    let pos_ui = pos_file.clone();
    let ui_thread = thread::spawn(move || {
        for i in 0..80 {
            if let Ok(mut s) = fengmo_ui.state.lock() {
                s.record_user_move((100 + i, 200), Some((400, 200)));
            }
            let _ = update_last_position_atomic(&pos_ui, PetSavedPosition { x: 10 + i, y: 20 });
        }
    });

    tauri::async_runtime::block_on(async {
        for i in 0..80 {
            let _p = pet_ctrl.0.lock().await;
            let _op = fengmo_ctrl.op_lock.lock().await;
            if let Ok(mut s) = fengmo_ctrl.state.lock() {
                s.update_layout(i % 2 == 0, Some(180.0));
            }
            tauri::async_runtime::spawn_blocking(|| {}).await.unwrap();
        }
    });
    ui_thread.join().unwrap();
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn protocol_root_rejects_junction_and_enforces_413_payload_cap_and_signed_catalog() {
    let root = temp_dir("proto-and-sig");
    let real_dir = root.join("real");
    let junc_dir = root.join("junction-root");
    fs::create_dir_all(&real_dir).unwrap();
    let big_file = real_dir.join("big.bin");
    fs::write(&big_file, vec![7_u8; 2048]).unwrap();

    assert!(canonicalize_safe_protocol_root(&real_dir, "不存在").is_ok());
    junction::create(&real_dir, &junc_dir).unwrap();
    assert!(canonicalize_safe_protocol_root(&junc_dir, "不存在").is_err());
    assert!(canonicalize_safe_protocol_root(&junc_dir.join("sub"), "不存在").is_err());
    assert!(!has_usable_model_in(&root, "junction-root"));
    let _ = junction::delete(&junc_dir);

    assert_eq!(
        read_bounded_protocol_file(&big_file, 1024),
        Err(StatusCode::PAYLOAD_TOO_LARGE)
    );
    assert_eq!(
        read_bounded_protocol_file(&big_file, 2048).unwrap().len(),
        2048
    );

    let signing_key = SigningKey::from_bytes(&[42_u8; 32]);
    let pubkey = signing_key.verifying_key().to_bytes();
    let payload = serde_json::json!({
        "version": 1,
        "models": [{
            "id": "ootengu",
            "version": "1.2.0",
            "assetFile": "ootengu.zip",
            "sha256": "a".repeat(64),
            "sizeBytes": 4096
        }]
    })
    .to_string();
    let sig = BASE64_STANDARD.encode(signing_key.sign(payload.as_bytes()).to_bytes());
    let envelope = serde_json::json!({
        "format": PET_CATALOG_ENVELOPE_FORMAT,
        "payload": payload,
        "signature": sig
    })
    .to_string();
    let state = VerifiedPetCatalogState::default();
    assert_eq!(
        verify_and_cache_pet_catalog(&envelope, &pubkey, &state).unwrap(),
        payload
    );
    assert_eq!(state.get("ootengu").unwrap().sha256, "a".repeat(64));
    assert!(verify_and_cache_pet_catalog(&payload, &pubkey, &state).is_err());
    let wrong_key = SigningKey::from_bytes(&[99_u8; 32])
        .verifying_key()
        .to_bytes();
    assert!(verify_and_cache_pet_catalog(&envelope, &wrong_key, &state).is_err());
    let _ = fs::remove_dir_all(&root);
}
