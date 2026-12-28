// 验证模型存储目录解析、跨用户/个人顶层目录/ADS/联接拦截、专属子目录放行、多模型迁移与回滚。
use super::resolve_pet_models_root_with;
use crate::{
    pet_model_download_guard::PetDownloadState,
    pet_model_migrate::migrate_pet_models,
    pet_model_path_check::validate_custom_storage_dir_path,
    pet_model_staging::now_utc_iso,
    pet_model_store::{InstalledPetModel, read_installed_in, write_meta_atomic},
    win_security::current_user_profile_prefix,
};
use std::{
    fs,
    path::{Path, PathBuf},
    process::Command,
    sync::atomic::{AtomicU64, Ordering},
};

static SEQ: AtomicU64 = AtomicU64::new(0);

fn temp_dir(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!(
        "zaiji-pet-model-dir-{tag}-{}-{}",
        std::process::id(),
        SEQ.fetch_add(1, Ordering::Relaxed)
    ));
    fs::create_dir_all(&dir).unwrap();
    dir
}

fn seed_model(root: &Path, id: &str, payload: &[u8]) {
    let dir = root.join(id);
    fs::create_dir_all(dir.join("backdrop")).unwrap();
    fs::write(dir.join(format!("{id}.glb")), payload).unwrap();
    fs::write(dir.join("backdrop/bg.png"), b"png-bytes").unwrap();
    write_meta_atomic(
        &dir,
        &InstalledPetModel {
            id: id.into(),
            version: "1.0.0".into(),
            size_bytes: payload.len() as u64 + 9,
            sha256: "a".repeat(64),
            source: "github-release".into(),
            installed_at: now_utc_iso(),
        },
    )
    .unwrap();
}

#[test]
fn blocks_nested_cross_user_personal_top_ads_and_junction_while_allowing_dedicated_subdir() {
    let base = temp_dir("validate");
    let default_root = base.join("app-data/pet-models");
    let config = base.join("app-data/settings/pet-model-dir.json");
    fs::create_dir_all(&default_root).unwrap();

    assert_eq!(
        resolve_pet_models_root_with(&default_root, &config).unwrap(),
        default_root
    );
    assert!(migrate_pet_models(&default_root, &config, Some(Path::new("relative/dir"))).is_err());
    assert!(migrate_pet_models(&default_root, &config, Some(&default_root.join("sub"))).is_err());
    assert!(migrate_pet_models(&default_root, &config, Some(&base.join("app-data"))).is_err());
    for bad in [
        base.join("custom:ads"),
        PathBuf::from(r"\\?\C:\ZaijiModels"),
        PathBuf::from("//?/C:/ZaijiModels"),
        PathBuf::from(r"/\192.168.1.1\share\models"),
        PathBuf::from(r"\/attacker.example/share/models"),
        PathBuf::from(format!("{}\\trailing ", base.display())),
        PathBuf::from(format!("{}\\trail-dot.\\", base.display())),
        PathBuf::from(format!("{}\\\\double-sep", base.display())),
    ] {
        assert!(validate_custom_storage_dir_path(&bad).is_err());
    }

    // 即使配置文件被手工篡改为指向 default_root 的父目录或子目录，冷读解析也必须回退默认目录且绝不锁死“恢复默认目录”。
    fs::create_dir_all(config.parent().unwrap()).unwrap();
    for (idx, bad_nested) in [base.join("app-data"), default_root.join("sub")]
        .into_iter()
        .enumerate()
    {
        let cold_cfg = base.join(format!("app-data/settings/tampered-{idx}.json"));
        #[rustfmt::skip]
        fs::write(&cold_cfg, serde_json::json!({"customDir": bad_nested}).to_string()).unwrap();
        #[rustfmt::skip]
        assert_eq!(resolve_pet_models_root_with(&default_root, &cold_cfg).unwrap(), default_root);
        assert!(migrate_pet_models(&default_root, &cold_cfg, None).is_ok());
    }

    // NTFS 目录联接祖先必须拦截，且移除联接外壳不影响外部真实目录。
    let real_ext = base.join("real-ext");
    let junc = base.join("junc-link");
    fs::create_dir_all(&real_ext).unwrap();
    let ok = Command::new("cmd")
        .args(["/c", "mklink", "/J"])
        .arg(&junc)
        .arg(&real_ext)
        .output()
        .unwrap()
        .status
        .success();
    assert!(ok);
    assert!(validate_custom_storage_dir_path(&junc.join("models")).is_err());
    let _ = fs::remove_dir(&junc);

    // 跨用户目录、%USERPROFILE% 自身及 Desktop/Documents 顶层目录必须拦截，但其下专属子文件夹必须放行。
    if let Some(profile) = current_user_profile_prefix() {
        assert!(validate_custom_storage_dir_path(Path::new(&profile)).is_err());
        for top in ["Desktop", "Documents", "Downloads"] {
            let top_dir = PathBuf::from(format!("{profile}\\{top}"));
            assert!(validate_custom_storage_dir_path(&top_dir).is_err());
        }
        let dedicated = PathBuf::from(format!("{profile}\\Desktop\\__ZaijiDedicatedSubdirProbe__"));
        assert!(validate_custom_storage_dir_path(&dedicated).is_ok());
        if let Some((users_parent, _)) = profile.rsplit_once('\\')
            && users_parent.ends_with(r":\users")
        {
            assert!(validate_custom_storage_dir_path(Path::new(users_parent)).is_err());
            let other = PathBuf::from(format!("{users_parent}\\__zaiji_other_user__\\pet-models"));
            assert!(validate_custom_storage_dir_path(&other).is_err());
        }
    }

    let same = migrate_pet_models(&default_root, &config, Some(&default_root)).unwrap();
    assert_eq!(same.migrated_count, 0);
    assert!(!same.is_custom);
    let _ = fs::remove_dir_all(&base);
}

#[test]
fn migrates_multiple_models_preserves_unrelated_files_and_resets_to_default() {
    let base = temp_dir("migrate");
    let default_root = base.join("app-data/pet-models");
    let config = base.join("app-data/settings/pet-model-dir.json");
    let custom_root = base.join("custom-drive/my-pets");
    fs::create_dir_all(default_root.join(".staging")).unwrap();
    fs::write(default_root.join(".staging/stale.part"), b"tmp").unwrap();
    fs::write(default_root.join("user-note.txt"), b"keep-me").unwrap();
    seed_model(&default_root, "ootengu", b"ootengu-glb");
    seed_model(&default_root, "shiranui", b"shiranui-glb");

    let moved = migrate_pet_models(&default_root, &config, Some(&custom_root)).unwrap();
    assert!(moved.is_custom && moved.migrated_count == 2 && moved.migrated_bytes > 0);
    assert_eq!(
        resolve_pet_models_root_with(&default_root, &config).unwrap(),
        custom_root
    );
    assert_eq!(read_installed_in(&custom_root).unwrap().len(), 2);
    assert!(!default_root.join("ootengu").exists() && !default_root.join(".staging").exists());
    assert_eq!(
        fs::read(default_root.join("user-note.txt")).unwrap(),
        b"keep-me"
    );

    // 处于自定义目录时仍禁止迁入包裹默认目录的父目录（防止锁死后续恢复默认目录）。
    assert!(migrate_pet_models(&default_root, &config, Some(&base.join("app-data"))).is_err());

    fs::write(custom_root.join("personal.txt"), b"stay-here").unwrap();
    let reset = migrate_pet_models(&default_root, &config, None).unwrap();
    assert!(!reset.is_custom && reset.migrated_count == 2);
    assert_eq!(
        resolve_pet_models_root_with(&default_root, &config).unwrap(),
        default_root
    );
    assert_eq!(
        fs::read(custom_root.join("personal.txt")).unwrap(),
        b"stay-here"
    );
    let _ = fs::remove_dir_all(&base);
}

#[test]
fn rejects_unwritable_target_or_active_download_without_corrupting_old_data() {
    let base = temp_dir("rollback");
    let default_root = base.join("app-data/pet-models");
    let config = base.join("app-data/settings/pet-model-dir.json");
    let file_target = base.join("blocked-file");
    seed_model(&default_root, "ootengu", b"payload");
    fs::write(&file_target, b"not-a-dir").unwrap();

    assert!(migrate_pet_models(&default_root, &config, Some(&file_target)).is_err());
    assert!(default_root.join("ootengu/ootengu.glb").is_file());
    assert_eq!(
        resolve_pet_models_root_with(&default_root, &config).unwrap(),
        default_root
    );

    let downloads = PetDownloadState::default();
    let dl_guard = downloads.try_begin("ootengu").unwrap();
    assert!(downloads.try_begin_migration().is_err());
    drop(dl_guard);
    let mig_guard = downloads.try_begin_migration().unwrap();
    assert!(downloads.try_begin("ootengu").is_err());
    drop(mig_guard);
    assert!(downloads.try_begin("ootengu").is_ok());
    let _ = fs::remove_dir_all(&base);
}
