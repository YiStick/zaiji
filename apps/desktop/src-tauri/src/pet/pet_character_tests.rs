// 验证桌崽模型标识校验、窗口标题映射与默认回退至不知火 · 蝶步韶华规则。
use super::{
    DEFAULT_PET_CHARACTER_ID, read_character_at, validate_character_selection, validate_model_id,
    window_title,
};
use crate::{
    pet_model_staging::now_utc_iso,
    pet_model_store::{InstalledPetModel, write_meta_atomic},
};
use std::{
    fs,
    path::Path,
    sync::atomic::{AtomicU64, Ordering},
};

// 隔离并发测试临时目录的递增序号。
static SEQ: AtomicU64 = AtomicU64::new(0);

/// 在给定模型目录下写入最小可用的模拟模型。
fn install_mock_model(models_root: &Path, id: &str) {
    let dir = models_root.join(id);
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join(format!("{id}.glb")), b"glb-bytes").unwrap();
    write_meta_atomic(
        &dir,
        &InstalledPetModel {
            id: id.into(),
            version: "0.1.0".into(),
            size_bytes: 9,
            sha256: "a".repeat(64),
            source: "builtin".into(),
            installed_at: now_utc_iso(),
        },
    )
    .unwrap();
}

// 验证旧版三角色、新增动态式神 ID、空选中态及路径穿越防御。
#[test]
fn validates_dynamic_ids_and_preserves_legacy_compatibility() {
    for legacy in ["ootengu", "shiranui", "sp-huojinshen"] {
        assert!(validate_model_id(legacy).is_ok());
        assert!(validate_character_selection(legacy).is_ok());
    }
    assert!(validate_model_id("ur_amaterasu-skin01").is_ok());
    assert!(validate_character_selection("").is_ok());
    assert!(validate_model_id("").is_err());
    assert!(validate_model_id("../etc").is_err());
    assert!(validate_model_id(".staging").is_err());
    assert!(validate_model_id("UpperCase").is_err());
    assert!(validate_model_id("a/b").is_err());
    assert!(validate_model_id(&"a".repeat(65)).is_err());
    assert_eq!(window_title("ootengu"), "崽记 · 高天铁羽");
    assert_eq!(window_title("shiranui"), "崽记 · 蝶步韶华");
    assert_eq!(window_title(""), "崽记 · 桌崽");
    assert_eq!(window_title("susanoo"), "崽记 · susanoo");
}

// 验证配置缺失/为空时按 shiranui 是否已安装决定默认选中，且保留用户显式选择。
#[test]
fn defaults_to_shiranui_when_installed_and_keeps_explicit_selection() {
    let dir = std::env::temp_dir().join(format!(
        "zaiji-pet-char-{}-{}",
        std::process::id(),
        SEQ.fetch_add(1, Ordering::Relaxed)
    ));
    let pref = dir.join("desktop-pet-character.json");
    let models = dir.join("pet-models");
    fs::create_dir_all(&models).unwrap();

    assert_eq!(read_character_at(&pref, Some(&models)).unwrap(), "");
    install_mock_model(&models, DEFAULT_PET_CHARACTER_ID);
    assert_eq!(read_character_at(&pref, Some(&models)).unwrap(), "shiranui");

    fs::write(&pref, br#""""#).unwrap();
    assert_eq!(read_character_at(&pref, Some(&models)).unwrap(), "shiranui");

    fs::write(&pref, br#""ootengu""#).unwrap();
    assert_eq!(read_character_at(&pref, Some(&models)).unwrap(), "ootengu");
    let _ = fs::remove_dir_all(&dir);
}
