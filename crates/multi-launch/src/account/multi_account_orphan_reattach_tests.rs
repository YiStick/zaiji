//! 孤儿账号目录重挂单元测试：验证缺失目录、顶层联接及中间层 `profile`/`game` 联接拦截。

use super::*;
use crate::storage::safe_remove::safe_remove_tree;
use std::time::{SystemTime, UNIX_EPOCH};

/// 验证重挂拒绝不存在的目录（且不凭空建空目录），并拒绝顶层或中间层目录联接重解析点。
#[test]
fn rejects_missing_directory_and_junction_without_creating_fake_profile() {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let root = std::env::temp_dir().join(format!("zaiji-reattach-{}-{stamp}", std::process::id()));
    let app_data = root.join("app-data");
    let external = root.join("external");
    fs::create_dir_all(app_data.join("multi-accounts")).unwrap();
    fs::create_dir_all(&external).unwrap();
    let services = MultiServices::headless(app_data.clone());

    let missing_id = "88888888-8888-4888-8888-888888888888";
    assert!(reattach_orphan_account(missing_id, None, None, None, &services).is_err());
    assert!(!app_data.join("multi-accounts").join(missing_id).exists());

    let link_id = "99999999-9999-4999-8999-999999999999";
    let link_path = app_data.join("multi-accounts").join(link_id);
    junction::create(&external, &link_path).unwrap();
    assert!(reattach_orphan_account(link_id, None, None, None, &services).is_err());

    let mid_link_id = "77777777-7777-4777-8777-777777777777";
    let mid_dir = app_data.join("multi-accounts").join(mid_link_id);
    fs::create_dir_all(&mid_dir).unwrap();
    junction::create(&external, mid_dir.join("profile")).unwrap();
    assert!(reattach_orphan_account(mid_link_id, None, None, None, &services).is_err());

    assert!(
        accounts::load(&accounts::root(&services.paths))
            .unwrap()
            .accounts
            .is_empty()
    );

    let _ = safe_remove_tree(&root, &std::env::temp_dir());
}
