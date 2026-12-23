// 验证内置默认桌崽模型的首次释放、删除后不再复原、保护已有文件及过滤开发文件。
use super::seed_builtin_model_in;
use crate::{
    pet_character::DEFAULT_PET_CHARACTER_ID, pet_model_store::read_installed_in,
    pet_startup_guard::has_usable_model_in,
};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
};

// 隔离并发测试用例目录的递增序号。
static SEQ: AtomicU64 = AtomicU64::new(0);

/// 生成独立临时测试目录。
fn temp_dir(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!(
        "zaiji-pet-builtin-{tag}-{}-{}",
        std::process::id(),
        SEQ.fetch_add(1, Ordering::Relaxed)
    ));
    fs::create_dir_all(&dir).unwrap();
    dir
}

/// 在给定源目录构造包含主模型、子目录贴图与开发说明的模拟内置资源。
fn create_mock_builtin_source(source: &Path) {
    fs::create_dir_all(source.join("backdrop")).unwrap();
    fs::create_dir_all(source.join("butterfly")).unwrap();
    fs::write(source.join("shiranui.glb"), b"builtin-shiranui-glb").unwrap();
    fs::write(source.join("texture-0.png"), b"png-0").unwrap();
    fs::write(source.join("animations.json"), b"[]").unwrap();
    fs::write(source.join("backdrop/moon.png"), b"moon-png").unwrap();
    fs::write(source.join("butterfly/book2-butterfly.glb"), b"bf-glb").unwrap();
    // 以下开发期溯源与文档文件不应被释放到运行目录。
    fs::write(source.join("source.json"), b"{}").unwrap();
    fs::write(source.join("effects.json"), b"{}").unwrap();
    fs::write(source.join("素材说明.md"), b"doc").unwrap();
}

#[test]
fn seeds_builtin_model_once_and_writes_marker_and_meta() {
    let dir = temp_dir("first-run");
    let marker = dir.join("config/desktop-pet-builtin-seeded.json");
    let models = dir.join("pet-models");
    let source = dir.join("resources/pet-models/shiranui");
    create_mock_builtin_source(&source);

    let seeded =
        seed_builtin_model_in(&marker, &models, Some(&source), DEFAULT_PET_CHARACTER_ID).unwrap();
    assert!(seeded);
    assert!(has_usable_model_in(&models, DEFAULT_PET_CHARACTER_ID));
    assert!(models.join("shiranui/shiranui.glb").is_file());
    assert!(models.join("shiranui/backdrop/moon.png").is_file());
    assert!(
        models
            .join("shiranui/butterfly/book2-butterfly.glb")
            .is_file()
    );
    assert!(!models.join("shiranui/source.json").exists());
    assert!(!models.join("shiranui/effects.json").exists());
    assert!(!models.join("shiranui/素材说明.md").exists());

    let installed = read_installed_in(&models).unwrap();
    assert_eq!(installed.len(), 1);
    assert_eq!(installed[0].id, "shiranui");
    assert_eq!(installed[0].source, "builtin");
    assert!(installed[0].size_bytes > 0);
    assert_eq!(installed[0].sha256.len(), 64);

    let recorded: Vec<String> = serde_json::from_slice(&fs::read(&marker).unwrap()).unwrap();
    assert_eq!(recorded, vec!["shiranui".to_string()]);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn respects_seed_marker_after_user_deletes_model() {
    let dir = temp_dir("respect-delete");
    let marker = dir.join("config/desktop-pet-builtin-seeded.json");
    let models = dir.join("pet-models");
    let source = dir.join("resources/pet-models/shiranui");
    create_mock_builtin_source(&source);

    assert!(
        seed_builtin_model_in(&marker, &models, Some(&source), DEFAULT_PET_CHARACTER_ID).unwrap()
    );
    // 模拟用户在本地空间手动删除内置模型。
    fs::remove_dir_all(models.join("shiranui")).unwrap();
    assert!(!models.join("shiranui").exists());

    // 再次启动时应尊重标记文件，不再强制重新复制。
    let reseeded =
        seed_builtin_model_in(&marker, &models, Some(&source), DEFAULT_PET_CHARACTER_ID).unwrap();
    assert!(!reseeded);
    assert!(!models.join("shiranui").exists());
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn preserves_existing_user_model_and_records_marker() {
    let dir = temp_dir("existing-user");
    let marker = dir.join("config/desktop-pet-builtin-seeded.json");
    let models = dir.join("pet-models");
    let source = dir.join("resources/pet-models/shiranui");
    create_mock_builtin_source(&source);

    let existing_dir = models.join("shiranui");
    fs::create_dir_all(&existing_dir).unwrap();
    fs::write(existing_dir.join("shiranui.glb"), b"custom-user-glb").unwrap();

    let seeded =
        seed_builtin_model_in(&marker, &models, Some(&source), DEFAULT_PET_CHARACTER_ID).unwrap();
    assert!(!seeded);
    assert_eq!(
        fs::read(existing_dir.join("shiranui.glb")).unwrap(),
        b"custom-user-glb"
    );
    let recorded: Vec<String> = serde_json::from_slice(&fs::read(&marker).unwrap()).unwrap();
    assert_eq!(recorded, vec!["shiranui".to_string()]);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn does_not_write_marker_when_source_is_unavailable() {
    let dir = temp_dir("missing-source");
    let marker = dir.join("config/desktop-pet-builtin-seeded.json");
    let models = dir.join("pet-models");

    let seeded = seed_builtin_model_in(&marker, &models, None, DEFAULT_PET_CHARACTER_ID).unwrap();
    assert!(!seeded);
    assert!(!marker.exists());
    let _ = fs::remove_dir_all(&dir);
}
