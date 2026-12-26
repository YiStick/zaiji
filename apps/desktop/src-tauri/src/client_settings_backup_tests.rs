//! 验证本机设置在主文件缺失时按 `.previous.json` -> L2 影子快照自愈，以及损坏保护与非阻塞快照同步。

use super::*;
use crate::client_settings::{ClientSettings, read_with_backup, save};
use std::{
    collections::BTreeMap,
    path::PathBuf,
    sync::atomic::{AtomicU64, Ordering},
};
use zaiji_multi_launch::{SLOT_ACCOUNTS, safe_remove_tree};

static NEXT_ID: AtomicU64 = AtomicU64::new(0);

/// 在系统临时目录构造独立测试工作区（含设置目录与 L2 影子备份目录）。
fn create_workspace(tag: &str) -> (PathBuf, PathBuf, PathBuf) {
    let root = std::env::temp_dir().join(format!(
        "zaiji-settings-backup-{tag}-{}-{}",
        std::process::id(),
        NEXT_ID.fetch_add(1, Ordering::Relaxed)
    ));
    let settings_dir = root.join("app/settings");
    let backup_dir = root.join("backup/com.test.bundle");
    fs::create_dir_all(&settings_dir).unwrap();
    fs::create_dir_all(&backup_dir).unwrap();
    (root, settings_dir.join("multi-launch.json"), backup_dir)
}

/// 构造不含真实账号或路径的合法客户端设置样本。
fn sample_settings(root_name: &str) -> ClientSettings {
    ClientSettings {
        version: 1,
        values: BTreeMap::from([(
            "pinganchong-multi-v1".into(),
            serde_json::json!({ "root": root_name, "profiles": [] }).to_string(),
        )]),
    }
}

#[test]
fn recovers_from_previous_file_when_primary_is_missing() {
    let (workspace, path, backup_dir) = create_workspace("prev");
    save(&path, &sample_settings("first")).unwrap();
    save(&path, &sample_settings("second")).unwrap();
    fs::remove_file(&path).unwrap();

    let recovered = read_with_backup(&path, Some(&backup_dir)).unwrap();
    assert_eq!(recovered.values, sample_settings("first").values);

    let _ = safe_remove_tree(&workspace, &std::env::temp_dir());
}

#[test]
fn recovers_from_l2_snapshot_when_primary_and_previous_are_missing() {
    let (workspace, path, backup_dir) = create_workspace("l2");
    let saved = sample_settings("from-snapshot");
    save(&path, &saved).unwrap();
    sync_after_save(&path, None, Some(&backup_dir), false);

    // 删除主文件与上一版备份，模拟旧卸载器清空 AppData。
    fs::remove_file(&path).unwrap();
    let previous = path.with_extension("previous.json");
    if previous.exists() {
        fs::remove_file(&previous).unwrap();
    }

    let recovered = read_with_backup(&path, Some(&backup_dir)).unwrap();
    assert_eq!(recovered.values, saved.values);
    assert!(read_snapshot_settings_bytes(&backup_dir).is_some());

    let _ = safe_remove_tree(&workspace, &std::env::temp_dir());
}

#[test]
fn corrupt_primary_fails_without_overwriting_or_masking_with_backup() {
    let (workspace, path, backup_dir) = create_workspace("corrupt");
    let saved = sample_settings("good");
    save(&path, &saved).unwrap();
    save(&path, &sample_settings("newer")).unwrap();
    sync_after_save(&path, None, Some(&backup_dir), false);

    fs::write(&path, b"{not-json").unwrap();
    assert!(read_with_backup(&path, Some(&backup_dir)).is_err());
    assert_eq!(fs::read(&path).unwrap(), b"{not-json");

    let _ = safe_remove_tree(&workspace, &std::env::temp_dir());
}

fn seed_snapshot_slots(
    backup_dir: &Path,
    slots: BTreeMap<String, Vec<u8>>,
) -> Result<bool, String> {
    save_snapshot(backup_dir, &slots)
}

#[test]
fn snapshot_sync_preserves_other_slots_and_never_blocks_primary_save() {
    let (workspace, path, backup_dir) = create_workspace("merge");
    let existing_accounts = br#"{"version":1,"accounts":[]}"#.to_vec();
    seed_snapshot_slots(
        &backup_dir,
        BTreeMap::from([(SLOT_ACCOUNTS.to_owned(), existing_accounts.clone())]),
    )
    .unwrap();

    let saved = sample_settings("merged");
    save(&path, &saved).unwrap();
    sync_after_save(&path, None, Some(&backup_dir), false);

    let latest = load_latest_valid_snapshot(&backup_dir).unwrap().unwrap();
    assert_eq!(latest.files.get(SLOT_ACCOUNTS), Some(&existing_accounts));
    assert!(latest.files.contains_key(SLOT_SETTINGS));

    // 将备份路径指向普通文件制造写快照失败，主设置仍保持完好且不抛错。
    let invalid_backup_target = workspace.join("not-a-directory");
    fs::write(&invalid_backup_target, b"file").unwrap();
    let updated = sample_settings("after-failed-snapshot");
    save(&path, &updated).unwrap();
    sync_after_save(&path, None, Some(&invalid_backup_target), false);
    assert_eq!(
        read_with_backup(&path, None).unwrap().values,
        updated.values
    );

    let _ = safe_remove_tree(&workspace, &std::env::temp_dir());
}
