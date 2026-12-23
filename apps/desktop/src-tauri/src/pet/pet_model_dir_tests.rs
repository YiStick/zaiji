// 验证模型存储目录解析、子/父目录安全拦截、多模型跨目录迁移、恢复默认与失败回滚。
use super::resolve_pet_models_root_with;
use crate::{
    pet_model_download_guard::PetDownloadState,
    pet_model_migrate::migrate_pet_models,
    pet_model_staging::now_utc_iso,
    pet_model_store::{InstalledPetModel, read_installed_in, write_meta_atomic},
};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
};

// 隔离并发测试用例目录的递增序号。
static SEQ: AtomicU64 = AtomicU64::new(0);

/// 创建独立临时测试根目录。
fn temp_dir(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!(
        "zaiji-pet-model-dir-{tag}-{}-{}",
        std::process::id(),
        SEQ.fetch_add(1, Ordering::Relaxed)
    ));
    fs::create_dir_all(&dir).unwrap();
    dir
}

/// 在指定模型根目录下写入可验证的测试模型。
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
fn falls_back_to_default_and_blocks_nested_or_relative_targets() {
    let base = temp_dir("validate");
    let default_root = base.join("app-data/pet-models");
    let config = base.join("app-data/settings/pet-model-dir.json");
    fs::create_dir_all(&default_root).unwrap();

    assert_eq!(
        resolve_pet_models_root_with(&default_root, &config).unwrap(),
        default_root
    );
    // 相对路径、当前目录的子目录与父目录均必须拦截。
    assert!(migrate_pet_models(&default_root, &config, Some(Path::new("relative/dir"))).is_err());
    assert!(migrate_pet_models(&default_root, &config, Some(&default_root.join("sub"))).is_err());
    assert!(migrate_pet_models(&default_root, &config, Some(&base.join("app-data"))).is_err());

    // 相同目录应直接无痛返回 migrated_count == 0。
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

    // 1. 迁移到自定义目录：2 个模型迁出、旧 `.staging` 清理、无关文件保留。
    let moved = migrate_pet_models(&default_root, &config, Some(&custom_root)).unwrap();
    assert!(moved.is_custom);
    assert_eq!(moved.migrated_count, 2);
    assert!(moved.migrated_bytes > 0);
    assert_eq!(
        resolve_pet_models_root_with(&default_root, &config).unwrap(),
        custom_root
    );
    assert_eq!(read_installed_in(&custom_root).unwrap().len(), 2);
    assert!(custom_root.join("ootengu/backdrop/bg.png").is_file());
    assert!(!default_root.join("ootengu").exists());
    assert!(!default_root.join(".staging").exists());
    assert_eq!(
        fs::read(default_root.join("user-note.txt")).unwrap(),
        b"keep-me"
    );

    // 2. 在自定义目录放一个用户无关文件，恢复默认目录时仅迁回模型并保留该无关文件。
    fs::write(custom_root.join("personal.txt"), b"stay-here").unwrap();
    let reset = migrate_pet_models(&default_root, &config, None).unwrap();
    assert!(!reset.is_custom);
    assert_eq!(reset.migrated_count, 2);
    assert_eq!(
        resolve_pet_models_root_with(&default_root, &config).unwrap(),
        default_root
    );
    assert_eq!(read_installed_in(&default_root).unwrap().len(), 2);
    assert!(!custom_root.join("shiranui").exists());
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

    // 目标为已有普通文件时迁移拒绝，旧模型与配置保持完好。
    assert!(migrate_pet_models(&default_root, &config, Some(&file_target)).is_err());
    assert!(default_root.join("ootengu/ootengu.glb").is_file());
    assert_eq!(
        resolve_pet_models_root_with(&default_root, &config).unwrap(),
        default_root
    );

    // 活跃下载期间禁止发起目录迁移，且迁移期间禁止新下载。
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
