//! 验证按需接管旧版标识遗留账号目录、空父目录回收、句柄占用拦截与非法路径防御。

use super::*;
use std::fs::OpenOptions;
use std::sync::atomic::{AtomicU64, Ordering};

static SEQ: AtomicU64 = AtomicU64::new(1);

fn make_temp(tag: &str) -> PathBuf {
    let id = SEQ.fetch_add(1, Ordering::Relaxed);
    let dir = std::env::temp_dir().join(format!("zaiji-env-{tag}-{}-{id}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
fn adopts_legacy_account_dir_atomically_and_prunes_empty_legacy_parents() {
    let root = make_temp("adopt");
    let account_id = "11111111-1111-4111-8111-111111111111";
    let legacy_app = root.join(LEGACY_APP_DIR);
    let legacy_acc = legacy_app.join("multi-accounts").join(account_id);
    let current_accounts = root.join(CURRENT_APP_DIR).join("multi-accounts");
    fs::create_dir_all(legacy_acc.join("profile/AppData")).unwrap();
    fs::write(legacy_acc.join("profile/AppData/session.dat"), b"ok").unwrap();

    let moved = adopt_legacy_account_dir(&current_accounts, account_id).unwrap();
    assert!(moved);
    assert!(!legacy_acc.exists());
    assert!(!legacy_app.exists());
    assert_eq!(
        fs::read(
            current_accounts
                .join(account_id)
                .join("profile/AppData/session.dat")
        )
        .unwrap(),
        b"ok"
    );
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn adopts_legacy_profile_when_empty_target_account_dir_already_exists() {
    let root = make_temp("adopt-profile");
    let account_id = "22222222-2222-4222-8222-222222222222";
    let legacy_acc = root
        .join(LEGACY_APP_DIR)
        .join("multi-accounts")
        .join(account_id);
    let current_accounts = root.join(CURRENT_APP_DIR).join("multi-accounts");
    let target_acc = current_accounts.join(account_id);
    fs::create_dir_all(legacy_acc.join("profile/AppData")).unwrap();
    fs::write(legacy_acc.join("profile/AppData/token.bin"), b"saved").unwrap();
    fs::create_dir_all(&target_acc).unwrap();

    let moved = adopt_legacy_account_dir(&current_accounts, account_id).unwrap();
    assert!(moved);
    assert_eq!(
        fs::read(target_acc.join("profile/AppData/token.bin")).unwrap(),
        b"saved"
    );
    assert!(!legacy_acc.exists());
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn blocks_launch_with_clear_error_when_legacy_dir_is_held_open() {
    let root = make_temp("in-use");
    let account_id = "33333333-3333-4333-8333-333333333333";
    let legacy_acc = root
        .join(LEGACY_APP_DIR)
        .join("multi-accounts")
        .join(account_id);
    let current_accounts = root.join(CURRENT_APP_DIR).join("multi-accounts");
    let target_acc = current_accounts.join(account_id);
    fs::create_dir_all(legacy_acc.join("profile")).unwrap();
    let held_file = legacy_acc.join("profile/active.lock");
    let _handle = OpenOptions::new()
        .create(true)
        .write(true)
        .truncate(true)
        .open(&held_file)
        .unwrap();

    let err = adopt_legacy_account_dir(&current_accounts, account_id).unwrap_err();
    assert!(err.contains("旧版登录目录正被运行中的游戏占用"));
    assert!(!target_acc.exists());
    drop(_handle);
    assert!(adopt_legacy_account_dir(&current_accounts, account_id).unwrap());
    assert!(target_acc.join("profile/active.lock").is_file());
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn ignores_non_matching_roots_and_invalid_account_ids() {
    let root = make_temp("ignore");
    let other_accounts = root.join("other-app").join("multi-accounts");
    let current_accounts = root.join(CURRENT_APP_DIR).join("multi-accounts");
    assert_eq!(legacy_app_data_dir(&root.join("other-app")), None);
    assert_eq!(
        legacy_app_data_dir(&root.join(CURRENT_APP_DIR)),
        Some(root.join(LEGACY_APP_DIR))
    );
    assert!(
        !adopt_legacy_account_dir(&other_accounts, "11111111-1111-4111-8111-111111111111").unwrap()
    );
    assert!(!adopt_legacy_account_dir(&current_accounts, "../escape").unwrap());
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn refuses_to_traverse_or_prune_junction_legacy_ancestors() {
    let root = make_temp("junction-ancestor");
    let account_id = "44444444-4444-4444-8444-444444444444";
    let external = root.join("external-target");
    fs::create_dir_all(
        external
            .join("multi-accounts")
            .join(account_id)
            .join("profile"),
    )
    .unwrap();
    fs::write(
        external
            .join("multi-accounts")
            .join(account_id)
            .join("profile/keep.dat"),
        b"protected",
    )
    .unwrap();
    let legacy_app = root.join(LEGACY_APP_DIR);
    junction::create(&external, &legacy_app).unwrap();
    let current_accounts = root.join(CURRENT_APP_DIR).join("multi-accounts");

    let moved = adopt_legacy_account_dir(&current_accounts, account_id).unwrap();
    assert!(!moved);
    assert!(
        external
            .join("multi-accounts")
            .join(account_id)
            .join("profile/keep.dat")
            .is_file()
    );
    assert!(!current_accounts.join(account_id).exists());
    let _ = fs::remove_dir(&legacy_app);
    let _ = fs::remove_dir_all(&root);
}
