// 使用隔离临时档案验证同客户端写入、外部原子替换和损坏文件的缓存失效。
use super::*;

#[test]
fn replacement_and_local_save_invalidate_parsed_accounts() {
    // root是本测试随机目录，锁文件模拟生产读取约束，不包含账号登录数据。
    let root = std::env::temp_dir().join(format!(
        "zaiji-cache-test-{}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    fs::create_dir(&root).unwrap();
    let lock = multi_account_store::lock(&root).unwrap();
    let empty = AccountFile {
        version: 1,
        accounts: vec![],
    };
    multi_account_store::save(&root, &empty).unwrap();
    assert!(load(&root).unwrap().accounts.is_empty());
    // 模拟另一个客户端完成替换；格式长度不同，必须重新验证而非沿用上次解析。
    let replacement = root.join("external.json");
    fs::write(&replacement, r#"{"version":2,"accounts":[]}"#).unwrap();
    fs::rename(&replacement, root.join("accounts.json")).unwrap();
    assert!(load(&root).is_err());
    // 生产保存不能覆盖未知版本；测试用外部文件恢复合法内容后再验证本地保存。
    assert!(multi_account_store::save(&root, &empty).is_err());
    fs::write(
        root.join("accounts.json"),
        serde_json::to_vec(&empty).unwrap(),
    )
    .unwrap();
    multi_account_store::save(&root, &empty).unwrap();
    assert!(load(&root).unwrap().accounts.is_empty());
    fs::write(root.join("accounts.json"), b"corrupt").unwrap();
    assert!(load(&root).is_err());
    drop(lock);
    invalidate(&root);
    assert_eq!(root.parent(), Some(std::env::temp_dir().as_path()));
    assert!(
        root.file_name()
            .unwrap()
            .to_string_lossy()
            .starts_with("zaiji-cache-test-")
    );
    fs::remove_dir_all(root).unwrap();
}
