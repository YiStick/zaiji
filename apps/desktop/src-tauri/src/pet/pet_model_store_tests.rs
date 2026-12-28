// 验证桌崽模型目录读写、meta.json 归属核验防误删、原子切换升级、暂存清理与开发期导入。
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

static SEQ: AtomicU64 = AtomicU64::new(0);

fn temp_dir(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!(
        "zaiji-pet-store-{tag}-{}-{}",
        std::process::id(),
        SEQ.fetch_add(1, Ordering::Relaxed)
    ));
    fs::create_dir_all(&dir).unwrap();
    dir
}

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
fn commits_reads_upgrades_and_protects_non_model_user_directories() {
    let root = temp_dir("commit");
    let staged_v1 = root.join(".staging/ootengu.v1");
    fs::create_dir_all(&staged_v1).unwrap();
    fs::write(staged_v1.join("ootengu.glb"), b"v1").unwrap();
    write_meta_atomic(&staged_v1, &sample_meta("ootengu", "1.0.0")).unwrap();
    commit_staged_model(&root, "ootengu", &staged_v1).unwrap();
    assert_eq!(read_installed_in(&root).unwrap()[0].version, "1.0.0");

    let staged_v2 = root.join(".staging/ootengu.v2");
    fs::create_dir_all(&staged_v2).unwrap();
    fs::write(staged_v2.join("ootengu.glb"), b"v2").unwrap();
    write_meta_atomic(&staged_v2, &sample_meta("ootengu", "2.0.0")).unwrap();
    commit_staged_model(&root, "ootengu", &staged_v2).unwrap();
    assert_eq!(fs::read(root.join("ootengu/ootengu.glb")).unwrap(), b"v2");

    // 无 meta.json 或 meta.id 不匹配的用户无关文件夹在删除与覆盖提交时均必须被拒绝保护。
    let pref = root.join("pref.json");
    let user_folder = root.join("susanoo");
    fs::create_dir_all(&user_folder).unwrap();
    fs::write(user_folder.join("precious.txt"), b"do-not-delete").unwrap();
    assert!(remove_model_with_pref_in(&root, &pref, "susanoo").is_err());
    assert_eq!(
        fs::read(user_folder.join("precious.txt")).unwrap(),
        b"do-not-delete"
    );

    let staged_susanoo = root.join(".staging/susanoo.v1");
    fs::create_dir_all(&staged_susanoo).unwrap();
    write_meta_atomic(&staged_susanoo, &sample_meta("susanoo", "1.0.0")).unwrap();
    assert!(commit_staged_model(&root, "susanoo", &staged_susanoo).is_err());
    assert_eq!(
        fs::read(user_folder.join("precious.txt")).unwrap(),
        b"do-not-delete"
    );

    write_meta_atomic(&user_folder, &sample_meta("wrong-id", "1.0.0")).unwrap();
    assert!(remove_model_with_pref_in(&root, &pref, "susanoo").is_err());
    assert!(
        read_installed_in(&root)
            .unwrap()
            .iter()
            .all(|m| m.id != "susanoo")
    );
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
    assert!(dst.join("ootengu/ootengu.glb").is_file());
    assert!(dst.join("ootengu/backdrop/moon.png").is_file());
    assert!(!dst.join("ootengu/ignored.exe").exists());
    assert_eq!(now_utc_iso().len(), 20);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn prefers_shiranui_on_delete_fallback_and_handles_implicit_default_removal() {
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

    let dir = temp_dir("remove-implicit-default");
    let (root, pref) = (
        dir.join("pet-models"),
        dir.join("desktop-pet-character.json"),
    );
    for id in ["shiranui", "ootengu"] {
        let model_dir = root.join(id);
        fs::create_dir_all(&model_dir).unwrap();
        fs::write(model_dir.join(format!("{id}.glb")), b"glb-bytes").unwrap();
        write_meta_atomic(&model_dir, &sample_meta(id, "1.0.0")).unwrap();
    }
    assert_eq!(
        remove_model_with_pref_in(&root, &pref, "ootengu").unwrap(),
        PostRemoveAction::KeepCurrent
    );
    assert!(!root.join("ootengu").exists());

    let ootengu_dir = root.join("ootengu");
    fs::create_dir_all(&ootengu_dir).unwrap();
    fs::write(ootengu_dir.join("ootengu.glb"), b"glb-bytes").unwrap();
    write_meta_atomic(&ootengu_dir, &sample_meta("ootengu", "1.0.0")).unwrap();
    assert_eq!(
        remove_model_with_pref_in(&root, &pref, "shiranui").unwrap(),
        PostRemoveAction::SwitchTo("ootengu".into())
    );
    assert!(!root.join("shiranui").exists());

    fs::write(&pref, br#""ootengu""#).unwrap();
    assert_eq!(
        remove_model_with_pref_in(&root, &pref, "ootengu").unwrap(),
        PostRemoveAction::ClearAndDisable
    );
    assert!(!ootengu_dir.exists());

    let _ = fs::remove_file(&pref);
    let solo_shiranui = root.join("shiranui");
    fs::create_dir_all(&solo_shiranui).unwrap();
    fs::write(solo_shiranui.join("shiranui.glb"), b"glb-bytes").unwrap();
    write_meta_atomic(&solo_shiranui, &sample_meta("shiranui", "1.0.0")).unwrap();
    assert_eq!(
        remove_model_with_pref_in(&root, &pref, "shiranui").unwrap(),
        PostRemoveAction::ClearAndDisable
    );
    assert!(!solo_shiranui.exists());
    let _ = fs::remove_dir_all(&dir);
}
