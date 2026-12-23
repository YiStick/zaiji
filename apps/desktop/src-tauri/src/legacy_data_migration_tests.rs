//! 验证旧版应用标识目录整目录迁移、嵌套递归补移与占用错误分类逻辑。

use super::{is_in_use_error, migrate_dir_pair};
use std::fs;
use std::io::{Error, ErrorKind};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};

static SEQ: AtomicU64 = AtomicU64::new(1);

fn temp_root(tag: &str) -> PathBuf {
    let id = SEQ.fetch_add(1, Ordering::Relaxed);
    let dir = std::env::temp_dir().join(format!(
        "zaiji-legacy-migrate-{tag}-{}-{id}",
        std::process::id()
    ));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
fn renames_whole_legacy_directory_when_target_does_not_exist() {
    let root = temp_root("whole");
    let old_dir = root.join("com.stick.yys-tauri-smoke");
    let new_dir = root.join("com.zaiji.desktop");
    fs::create_dir_all(old_dir.join("settings")).unwrap();
    fs::write(old_dir.join("settings/multi-launch.json"), "{\"v\":1}").unwrap();

    migrate_dir_pair(&old_dir, &new_dir);

    assert!(!old_dir.exists());
    assert_eq!(
        fs::read_to_string(new_dir.join("settings/multi-launch.json")).unwrap(),
        "{\"v\":1}"
    );
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn merges_only_missing_nested_entries_without_overwriting_existing_new_data() {
    let root = temp_root("merge");
    let old_dir = root.join("old");
    let new_dir = root.join("new");
    fs::create_dir_all(old_dir.join("settings")).unwrap();
    fs::create_dir_all(new_dir.join("settings")).unwrap();
    fs::write(old_dir.join("settings/only-old.txt"), "old-payload").unwrap();
    fs::write(old_dir.join("settings/shared.txt"), "old-shared").unwrap();
    fs::write(new_dir.join("settings/shared.txt"), "new-shared").unwrap();

    migrate_dir_pair(&old_dir, &new_dir);

    assert_eq!(
        fs::read_to_string(new_dir.join("settings/only-old.txt")).unwrap(),
        "old-payload"
    );
    assert_eq!(
        fs::read_to_string(new_dir.join("settings/shared.txt")).unwrap(),
        "new-shared"
    );
    assert!(old_dir.join("settings/shared.txt").exists());
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn classifies_windows_in_use_errors_for_summary_logging() {
    assert!(is_in_use_error(&Error::from_raw_os_error(5)));
    assert!(is_in_use_error(&Error::from_raw_os_error(32)));
    assert!(is_in_use_error(&Error::from_raw_os_error(33)));
    assert!(is_in_use_error(&Error::new(
        ErrorKind::PermissionDenied,
        "denied"
    )));
    assert!(!is_in_use_error(&Error::new(
        ErrorKind::NotFound,
        "missing"
    )));
}

#[test]
fn descends_into_busy_multi_accounts_container_without_splitting_locked_account_dir() {
    let root = temp_root("busy-nested");
    let old_dir = root.join("com.stick.yys-tauri-smoke");
    let new_dir = root.join("com.zaiji.desktop");
    let old_accounts = old_dir.join("multi-accounts");
    let idle_acc = old_accounts.join("11111111-1111-4111-8111-111111111111");
    let busy_acc = old_accounts.join("22222222-2222-4222-8222-222222222222");
    fs::create_dir_all(idle_acc.join("profile")).unwrap();
    fs::create_dir_all(busy_acc.join("profile")).unwrap();
    fs::write(old_accounts.join("accounts.json"), r#"{"version":1}"#).unwrap();
    fs::write(idle_acc.join("profile/idle.dat"), b"idle").unwrap();
    fs::write(busy_acc.join("profile/other.dat"), b"keep-intact").unwrap();
    let held = fs::OpenOptions::new()
        .create(true)
        .write(true)
        .truncate(true)
        .open(busy_acc.join("profile/active.lock"))
        .unwrap();

    migrate_dir_pair(&old_dir, &new_dir);

    assert_eq!(
        fs::read_to_string(new_dir.join("multi-accounts/accounts.json")).unwrap(),
        r#"{"version":1}"#
    );
    assert_eq!(
        fs::read(
            new_dir.join("multi-accounts/11111111-1111-4111-8111-111111111111/profile/idle.dat")
        )
        .unwrap(),
        b"idle"
    );
    // 被占用账号目录必须保持完整留在旧处，不得在目标处生成半拆目录。
    assert!(
        !new_dir
            .join("multi-accounts/22222222-2222-4222-8222-222222222222")
            .exists()
    );
    assert!(busy_acc.join("profile/other.dat").is_file());
    drop(held);
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn never_merges_existing_ebwebview_profiles_on_subsequent_restart() {
    let root = temp_root("no-merge-webview");
    let old_dir = root.join("com.stick.yys-tauri-smoke");
    let new_dir = root.join("com.zaiji.desktop");
    fs::create_dir_all(old_dir.join("EBWebView/Default")).unwrap();
    fs::create_dir_all(new_dir.join("EBWebView/Default")).unwrap();
    fs::write(old_dir.join("EBWebView/Default/old-only.ldb"), b"old").unwrap();
    fs::write(new_dir.join("EBWebView/Default/new-only.ldb"), b"new").unwrap();

    migrate_dir_pair(&old_dir, &new_dir);

    assert!(!new_dir.join("EBWebView/Default/old-only.ldb").exists());
    assert!(old_dir.join("EBWebView/Default/old-only.ldb").is_file());
    let _ = fs::remove_dir_all(&root);
}
