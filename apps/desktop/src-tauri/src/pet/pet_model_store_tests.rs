// 验证桌崽模型目录读写、原子切换升级、暂存清理与开发期本地导入。
use super::{
    InstalledPetModel, PostRemoveAction, commit_staged_model, read_installed_in,
    remove_model_with_pref_in, select_fallback_character, write_meta_atomic,
};
use crate::{
    pet_model_dev_import::import_dev_models_from,
    pet_model_staging::{clear_staging_in, now_utc_iso},
};
use std::{
    collections::HashSet,
    fs,
    path::PathBuf,
    sync::atomic::{AtomicU64, Ordering},
};

// 隔离测试目录序号。
static SEQ: AtomicU64 = AtomicU64::new(0);

/// 生成独立临时测试目录。
fn temp_dir(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!(
        "zaiji-pet-store-{tag}-{}-{}",
        std::process::id(),
        SEQ.fetch_add(1, Ordering::Relaxed)
    ));
    fs::create_dir_all(&dir).unwrap();
    dir
}

/// 构造测试用模型元信息。
fn sample_meta(id: &str, version: &str) -> InstalledPetModel {
    InstalledPetModel {
        id: id.into(),
        version: version.into(),
        size_bytes: 128,
        sha256: "a".repeat(64),
        source: "github-release".into(),
        installed_at: now_utc_iso(),
    }
}

#[test]
fn commits_reads_and_upgrades_installed_models() {
    let root = temp_dir("commit");
    let staged_v1 = root.join(".staging/ootengu.v1");
    fs::create_dir_all(&staged_v1).unwrap();
    fs::write(staged_v1.join("ootengu.glb"), b"v1").unwrap();
    write_meta_atomic(&staged_v1, &sample_meta("ootengu", "1.0.0")).unwrap();
    commit_staged_model(&root, "ootengu", &staged_v1).unwrap();

    let list_v1 = read_installed_in(&root).unwrap();
    assert_eq!(list_v1.len(), 1);
    assert_eq!(list_v1[0].version, "1.0.0");

    // 覆盖升级到 v2，旧目录应被替换且新版本文件生效。
    let staged_v2 = root.join(".staging/ootengu.v2");
    fs::create_dir_all(&staged_v2).unwrap();
    fs::write(staged_v2.join("ootengu.glb"), b"v2").unwrap();
    write_meta_atomic(&staged_v2, &sample_meta("ootengu", "2.0.0")).unwrap();
    commit_staged_model(&root, "ootengu", &staged_v2).unwrap();

    let list_v2 = read_installed_in(&root).unwrap();
    assert_eq!(list_v2.len(), 1);
    assert_eq!(list_v2[0].version, "2.0.0");
    assert_eq!(fs::read(root.join("ootengu/ootengu.glb")).unwrap(), b"v2");
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn clears_staging_while_preserving_active_downloads() {
    let root = temp_dir("staging");
    let staging = root.join(".staging");
    fs::create_dir_all(staging.join("shiranui.extract")).unwrap();
    fs::write(staging.join("shiranui.extract/a.glb"), b"123456").unwrap();
    fs::write(staging.join("ootengu.part"), b"active-data").unwrap();
    fs::write(staging.join("stale.part"), b"old-data").unwrap();

    let mut active = HashSet::new();
    active.insert("ootengu".to_string());
    let freed = clear_staging_in(&staging, &active).unwrap();

    assert_eq!(freed, (b"123456".len() + b"old-data".len()) as u64);
    assert!(staging.join("ootengu.part").exists());
    assert!(!staging.join("stale.part").exists());
    assert!(!staging.join("shiranui.extract").exists());
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn imports_dev_models_and_filters_disallowed_files() {
    let dir = temp_dir("dev-import");
    let src = dir.join("public/assets/pets");
    let dst = dir.join("pet-models");
    fs::create_dir_all(src.join("ootengu-3d/backdrop")).unwrap();
    fs::write(src.join("ootengu-3d/ootengu.glb"), b"glb-bytes").unwrap();
    fs::write(src.join("ootengu-3d/backdrop/moon.png"), b"png-bytes").unwrap();
    fs::write(src.join("ootengu-3d/ignored.exe"), b"MZ").unwrap();

    let imported = import_dev_models_from(&src, &dst).unwrap();
    assert_eq!(imported.len(), 1);
    assert_eq!(imported[0].id, "ootengu");
    assert_eq!(imported[0].source, "local-dev");
    assert_eq!(imported[0].version, "dev-local");
    assert!(dst.join("ootengu/ootengu.glb").is_file());
    assert!(dst.join("ootengu/backdrop/moon.png").is_file());
    assert!(!dst.join("ootengu/ignored.exe").exists());
    assert_eq!(now_utc_iso().len(), 20);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn prefers_shiranui_on_delete_fallback_before_alphabetical_first() {
    let with_default = vec![
        sample_meta("ootengu", "1.0.0"),
        sample_meta("shiranui", "1.0.0"),
        sample_meta("sp-huojinshen", "1.0.0"),
    ];
    assert_eq!(select_fallback_character(&with_default), Some("shiranui"));

    let without_default = vec![
        sample_meta("ootengu", "1.0.0"),
        sample_meta("sp-huojinshen", "1.0.0"),
    ];
    assert_eq!(select_fallback_character(&without_default), Some("ootengu"));
    assert_eq!(select_fallback_character(&[]), None);
}

#[test]
fn removing_implicit_default_shiranui_without_pref_file_triggers_fallback_or_disable() {
    let dir = temp_dir("remove-implicit-default");
    let root = dir.join("pet-models");
    let pref = dir.join("desktop-pet-character.json");

    // 安装 shiranui + ootengu 且不创建角色配置文件（模拟首次自动释放内置默认模型）。
    for id in ["shiranui", "ootengu"] {
        let model_dir = root.join(id);
        fs::create_dir_all(&model_dir).unwrap();
        fs::write(model_dir.join(format!("{id}.glb")), b"glb-bytes").unwrap();
        write_meta_atomic(&model_dir, &sample_meta(id, "1.0.0")).unwrap();
    }

    // 删除非活跃模型 ootengu 不应触发切角。
    assert_eq!(
        remove_model_with_pref_in(&root, &pref, "ootengu").unwrap(),
        PostRemoveAction::KeepCurrent
    );
    assert!(!root.join("ootengu").exists());

    // 重新装回 ootengu 后删除隐式活跃的默认 shiranui：应切换至剩余模型 ootengu。
    let ootengu_dir = root.join("ootengu");
    fs::create_dir_all(&ootengu_dir).unwrap();
    fs::write(ootengu_dir.join("ootengu.glb"), b"glb-bytes").unwrap();
    write_meta_atomic(&ootengu_dir, &sample_meta("ootengu", "1.0.0")).unwrap();
    assert_eq!(
        remove_model_with_pref_in(&root, &pref, "shiranui").unwrap(),
        PostRemoveAction::SwitchTo("ootengu".into())
    );
    assert!(!root.join("shiranui").exists());

    // 仅剩默认 shiranui 且无配置文件时删除它：应清空选中并关闭桌宠。
    let solo_dir = temp_dir("remove-solo-default");
    let solo_root = solo_dir.join("pet-models");
    let solo_pref = solo_dir.join("desktop-pet-character.json");
    let shiranui_dir = solo_root.join("shiranui");
    fs::create_dir_all(&shiranui_dir).unwrap();
    fs::write(shiranui_dir.join("shiranui.glb"), b"glb-bytes").unwrap();
    write_meta_atomic(&shiranui_dir, &sample_meta("shiranui", "1.0.0")).unwrap();

    assert_eq!(
        remove_model_with_pref_in(&solo_root, &solo_pref, "shiranui").unwrap(),
        PostRemoveAction::ClearAndDisable
    );
    assert!(!shiranui_dir.exists());
    let _ = fs::remove_dir_all(&dir);
    let _ = fs::remove_dir_all(&solo_dir);
}
