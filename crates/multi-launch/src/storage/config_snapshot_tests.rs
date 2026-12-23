//! 影子快照仓库滚动保留、内容去重、SHA-256 防篡改回退与 StoragePaths 采集单测。

use super::*;
use crate::runtime::StoragePaths;

/// 临时快照测试目录封装。
struct TempDir(PathBuf);

impl TempDir {
    fn new(tag: &str) -> Self {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir =
            std::env::temp_dir().join(format!("zaiji-snap-{tag}-{}-{stamp}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        Self(dir)
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = safe_remove_tree(&self.0, &std::env::temp_dir());
    }
}

/// 验证去重跳过、最多滚动保留 5 份，以及最新快照被篡改时自动回退上一份完整快照。
#[test]
fn rolls_five_snapshots_deduplicates_and_falls_back_on_tamper() {
    let temp = TempDir::new("roll");
    let backup = temp.0.join("backup");

    for index in 1..=7_u32 {
        let mut files = BTreeMap::new();
        files.insert(
            SLOT_ACCOUNTS.to_owned(),
            format!(r#"{{"version":1,"accounts":[],"seq":{index}}}"#).into_bytes(),
        );
        assert!(save_snapshot(&backup, &files).unwrap());
        // 相同内容二次保存应跳过冗余写盘。
        assert!(!save_snapshot(&backup, &files).unwrap());
        std::thread::sleep(std::time::Duration::from_millis(2));
    }

    let dirs = list_snapshot_dirs(&snapshots_dir(&backup)).unwrap();
    assert_eq!(dirs.len(), SNAPSHOT_KEEP_COUNT);

    let latest = load_latest_valid_snapshot(&backup).unwrap().unwrap();
    assert!(
        String::from_utf8_lossy(&latest.files[SLOT_ACCOUNTS]).contains(r#""seq":7"#),
        "最新快照应为第 7 份"
    );

    // 篡改最新一份快照的 accounts.json，验证校验失败后自动回退到第 6 份有效快照。
    fs::write(dirs[0].join(SLOT_ACCOUNTS), b"tampered").unwrap();
    let fallback = load_latest_valid_snapshot(&backup).unwrap().unwrap();
    assert!(
        String::from_utf8_lossy(&fallback.files[SLOT_ACCOUNTS]).contains(r#""seq":6"#),
        "篡改最新份后应自动回退到第 6 份"
    );
}

/// 验证拒绝非白名单槽位以及 `capture_from_storage` 采集三份 JSON 配置。
#[test]
fn rejects_unknown_slot_and_captures_from_storage_paths() {
    let temp = TempDir::new("capture");
    let app_data = temp.0.join("app");
    let backup = temp.0.join("backup");
    let paths = StoragePaths::new(app_data.clone(), None, app_data.join("audio"))
        .with_backup_dir(Some(backup.clone()));

    let mut bad = BTreeMap::new();
    bad.insert("mpay.db".to_owned(), b"secret".to_vec());
    assert!(save_snapshot(&backup, &bad).is_err());

    fs::create_dir_all(paths.accounts_dir()).unwrap();
    fs::create_dir_all(paths.windows_dir()).unwrap();
    fs::create_dir_all(paths.settings_dir()).unwrap();
    fs::write(
        paths.accounts_dir().join("accounts.json"),
        br#"{"version":1,"accounts":[]}"#,
    )
    .unwrap();
    fs::write(
        paths.windows_dir().join("processes.json"),
        br#"{"version":1,"processes":[]}"#,
    )
    .unwrap();
    fs::write(
        paths.settings_dir().join("multi-launch.json"),
        br#"{"version":1,"values":{}}"#,
    )
    .unwrap();

    assert!(capture_from_storage(&paths).unwrap());
    let bundle = load_latest_valid_snapshot(&backup).unwrap().unwrap();
    assert_eq!(bundle.files.len(), 3);
    assert!(bundle.files.contains_key(SLOT_ACCOUNTS));
    assert!(bundle.files.contains_key(SLOT_PROCESSES));
    assert!(bundle.files.contains_key(SLOT_SETTINGS));
}
