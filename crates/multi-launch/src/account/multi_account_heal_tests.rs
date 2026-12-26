//! 账号档案大小写归一化、大小写冲突拦截、读端存量控制字符自愈与写端严校验回归单测。

use super::*;
use crate::storage::safe_remove::safe_remove_tree;
use std::time::{SystemTime, UNIX_EPOCH};

#[test]
fn normalizes_case_rejects_case_duplicates_and_heals_legacy_control_char_labels() {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let dir = std::env::temp_dir().join(format!("zaiji-acct-heal-{}-{stamp}", std::process::id()));
    fs::create_dir_all(&dir).unwrap();

    // 1. 写端严格拦截含控制字符的备注，不落脏盘。
    let mut bad_save = AccountFile {
        version: 1,
        accounts: vec![AccountRecord {
            id: "AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE".into(),
            label: "脏备注\u{0007}".into(),
            role: None,
            active: None,
            expected_role: None,
            binding_window_id: None,
            binding_verified: false,
            auto_label: false,
            binding_logged_in: false,
            binding_closed: false,
            binding_reminded: false,
            binding_error: None,
        }],
    };
    assert!(save(&dir, &bad_save).is_err());
    assert!(!dir.join("accounts.json").exists());

    // 2. 合法备注保存时自动归一化为全小写 UUID。
    bad_save.accounts[0].label = "大号".into();
    save(&dir, &bad_save).unwrap();
    let loaded = load(&dir).unwrap();
    assert_eq!(
        loaded.accounts[0].id,
        "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"
    );

    // 3. 存量历史脏文件含控制字符备注时，读端容错净化自愈而不锁死整个账号列表。
    let legacy_dirty = serde_json::json!({
        "version": 1,
        "accounts": [{
            "id": "AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE",
            "label": "存量\u{0007}昵称\n",
            "role": null,
            "active": null
        }]
    });
    fs::write(
        dir.join("accounts.json"),
        serde_json::to_vec(&legacy_dirty).unwrap(),
    )
    .unwrap();
    let healed = load(&dir).unwrap();
    assert_eq!(healed.accounts[0].label, "存量昵称");

    // 4. 大小写不同但指向同一 NTFS 目录的重复 UUID 必须拒绝。
    let case_dup = serde_json::json!({
        "version": 1,
        "accounts": [
            {"id": "AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE", "label": "一", "role": null, "active": null},
            {"id": "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", "label": "二", "role": null, "active": null}
        ]
    });
    fs::write(
        dir.join("accounts.json"),
        serde_json::to_vec(&case_dup).unwrap(),
    )
    .unwrap();
    assert!(load(&dir).is_err());

    let _ = safe_remove_tree(&dir, &std::env::temp_dir());
}
