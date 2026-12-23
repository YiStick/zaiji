// 验证新用户默认关闭桌崽、缺失模型自动关闭与提示、有模型放行及一次性提示清空。
use super::{
    AUTO_DISABLE_NOTICE, MANUAL_ENABLE_MISSING_MODEL_ERROR, PetStartupNotice,
    check_manual_enable_allowed, has_usable_model_in, read_preference_at,
    reconcile_preference_on_startup, save_preference_at,
};
use crate::{
    pet_model_staging::now_utc_iso,
    pet_model_store::{InstalledPetModel, write_meta_atomic},
};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
};

// 隔离并发测试用例目录的递增序号。
static SEQ: AtomicU64 = AtomicU64::new(0);

/// 创建独立临时测试目录。
fn temp_dir(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!(
        "zaiji-pet-startup-guard-{tag}-{}-{}",
        std::process::id(),
        SEQ.fetch_add(1, Ordering::Relaxed)
    ));
    fs::create_dir_all(&dir).unwrap();
    dir
}

/// 在给定模型根目录下写入一个完整可用的测试模型（含 `meta.json` 与非空 `.glb`）。
fn install_sample_model(models_root: &Path, id: &str) {
    let dir = models_root.join(id);
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join(format!("{id}.glb")), b"glTF-model-bytes").unwrap();
    write_meta_atomic(
        &dir,
        &InstalledPetModel {
            id: id.into(),
            version: "1.0.0".into(),
            size_bytes: 16,
            sha256: "a".repeat(64),
            source: "github-release".into(),
            installed_at: now_utc_iso(),
        },
    )
    .unwrap();
}

#[test]
fn new_user_defaults_to_disabled_without_startup_notice() {
    let dir = temp_dir("new-user");
    let pref = dir.join("desktop-pet.json");
    let models = dir.join("pet-models");
    let notice = PetStartupNotice::default();

    assert!(!read_preference_at(&pref).unwrap());
    assert!(!reconcile_preference_on_startup(&pref, &models, "", &notice).unwrap());
    assert_eq!(notice.take(), None);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn enabled_without_model_auto_disables_and_records_one_shot_notice() {
    let dir = temp_dir("missing-model");
    let pref = dir.join("desktop-pet.json");
    let models = dir.join("pet-models");
    let notice = PetStartupNotice::default();
    save_preference_at(&pref, true).unwrap();

    // 仅存在残缺目录（无 `.glb`）时同样视为缺失模型。
    let partial = models.join("shiranui");
    fs::create_dir_all(&partial).unwrap();
    write_meta_atomic(
        &partial,
        &InstalledPetModel {
            id: "shiranui".into(),
            version: "1.0.0".into(),
            size_bytes: 0,
            sha256: "b".repeat(64),
            source: "github-release".into(),
            installed_at: now_utc_iso(),
        },
    )
    .unwrap();

    let enabled = reconcile_preference_on_startup(&pref, &models, "shiranui", &notice).unwrap();
    assert!(!enabled);
    assert!(!read_preference_at(&pref).unwrap());
    assert_eq!(notice.take().as_deref(), Some(AUTO_DISABLE_NOTICE));
    // 一次性提示取出后必须清空，防止重复打扰。
    assert_eq!(notice.take(), None);

    // 手动开启校验同步拦截，并返回中文提示。
    let err = check_manual_enable_allowed(&models, "shiranui").unwrap_err();
    assert_eq!(err, MANUAL_ENABLE_MISSING_MODEL_ERROR);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn allows_startup_and_manual_enable_when_model_is_installed() {
    let dir = temp_dir("installed");
    let pref = dir.join("desktop-pet.json");
    let models = dir.join("pet-models");
    let notice = PetStartupNotice::default();
    save_preference_at(&pref, true).unwrap();
    install_sample_model(&models, "shiranui");

    assert!(has_usable_model_in(&models, "shiranui"));
    assert!(reconcile_preference_on_startup(&pref, &models, "shiranui", &notice).unwrap());
    assert_eq!(notice.take(), None);
    assert!(check_manual_enable_allowed(&models, "shiranui").is_ok());
    let _ = fs::remove_dir_all(&dir);
}
