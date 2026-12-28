// 验证账号快照 JSON 导出的文件名清洗、载荷校验、重名递增原子落盘、目录持久化与定位安全边界。
use super::{
    codec::{MAX_EXPORT_JSON_BYTES, sanitize_json_file_name, validate_json_content},
    io::{
        persist_snapshot_json, record_exported_dir, recorded_exported_dir_keys,
        resolve_dialog_initial_dir, validate_reveal_json_path, write_unique_json_atomic,
    },
};
use crate::lineup_export_fs::{
    read_custom_export_dir, validate_export_dir, write_custom_export_dir,
};
use std::{
    collections::HashSet,
    fs,
    path::PathBuf,
    sync::atomic::{AtomicU64, Ordering},
};

// 临时测试目录自增序号。
static SEQ: AtomicU64 = AtomicU64::new(0);

/// 托管隔离测试临时目录，离开作用域自动清理。
struct TempDir(PathBuf);

impl TempDir {
    fn new(tag: &str) -> Self {
        let id = SEQ.fetch_add(1, Ordering::Relaxed);
        let path = std::env::temp_dir().join(format!(
            "zaiji-snapshot-export-{tag}-{}-{id}",
            std::process::id()
        ));
        fs::create_dir_all(&path).unwrap();
        Self(path)
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[test]
fn sanitize_json_file_name_blocks_traversal_illegal_chars_and_reserved_names() {
    assert_eq!(sanitize_json_file_name("晴明-快照"), "晴明-快照.json");
    assert_eq!(sanitize_json_file_name("晴明-快照.JSON"), "晴明-快照.json");
    assert_eq!(
        sanitize_json_file_name("..\\..\\evil/a:b*c?d<e>f|g.json"),
        "evil_a_b_c_d_e_f_g.json"
    );
    assert_eq!(sanitize_json_file_name("   ...  "), "zaiji-snapshot.json");
    assert_eq!(sanitize_json_file_name("CON.json"), "snapshot-CON.json");
    assert_eq!(
        sanitize_json_file_name("aux.backup"),
        "snapshot-aux.backup.json"
    );
    assert_eq!(sanitize_json_file_name("nul"), "snapshot-nul.json");
    let long_name = "魂".repeat(120);
    let sanitized = sanitize_json_file_name(&long_name);
    assert!(sanitized.ends_with(".json"));
    assert_eq!(sanitized.chars().count(), 85);
}

#[test]
fn validate_json_content_accepts_valid_json_and_rejects_empty_invalid_or_oversize() {
    let ok = validate_json_content(r#"{"version":2,"role":"晴明"}"#).unwrap();
    assert_eq!(ok.len(), r#"{"version":2,"role":"晴明"}"#.len());

    assert!(validate_json_content("").is_err());
    assert!(validate_json_content("   \n\t ").is_err());
    assert!(validate_json_content("{broken json").is_err());

    // 超出体积上限的合法 JSON 必须被拒绝。
    let oversize = format!("\"{}\"", "a".repeat(MAX_EXPORT_JSON_BYTES));
    assert!(validate_json_content(&oversize).is_err());
}

#[test]
fn write_unique_json_atomic_increments_name_without_overwriting() {
    let dir = TempDir::new("unique");
    let first_body = br#"{"seq":1}"#;
    let second_body = br#"{"seq":2}"#;
    let third_body = br#"{"seq":3}"#;

    let (first_path, first_name) =
        write_unique_json_atomic(&dir.0, "晴明-快照.json", first_body).unwrap();
    let (second_path, second_name) =
        write_unique_json_atomic(&dir.0, "晴明-快照.json", second_body).unwrap();
    let (third_path, third_name) =
        write_unique_json_atomic(&dir.0, "晴明-快照.json", third_body).unwrap();

    assert_eq!(first_name, "晴明-快照.json");
    assert_eq!(second_name, "晴明-快照 (1).json");
    assert_eq!(third_name, "晴明-快照 (2).json");
    assert_eq!(fs::read(&first_path).unwrap(), first_body);
    assert_eq!(fs::read(&second_path).unwrap(), second_body);
    assert_eq!(fs::read(&third_path).unwrap(), third_body);
}

#[test]
fn snapshot_export_dir_config_persists_resets_and_rejects_invalid_paths() {
    let root = TempDir::new("cfg");
    let cfg_path = root.0.join("settings").join("snapshot-export-dir.json");
    let custom = root.0.join("custom-snapshots");
    fs::create_dir_all(&custom).unwrap();

    // 初始配置文件不存在时返回 None。
    assert_eq!(read_custom_export_dir(&cfg_path).unwrap(), None);

    // 持久化自定义目录后可准确读回。
    write_custom_export_dir(&cfg_path, Some(&custom)).unwrap();
    assert_eq!(
        read_custom_export_dir(&cfg_path).unwrap(),
        Some(custom.clone())
    );

    // 恢复默认目录后读回 None。
    write_custom_export_dir(&cfg_path, None).unwrap();
    assert_eq!(read_custom_export_dir(&cfg_path).unwrap(), None);

    // 相对路径、目录穿越与普通文件路径必须被拒绝。
    assert!(validate_export_dir(&PathBuf::from("relative\\snapshots")).is_err());
    assert!(validate_export_dir(&root.0.join("..").join("escape")).is_err());
    let file_path = root.0.join("not-a-dir.json");
    fs::write(&file_path, b"{}").unwrap();
    assert!(validate_export_dir(&file_path).is_err());
}

#[test]
fn validate_reveal_json_path_enforces_extension_boundary_and_recorded_dirs() {
    let allowed = TempDir::new("reveal-ok");
    let adhoc = TempDir::new("reveal-adhoc");
    let outside = TempDir::new("reveal-out");

    let (saved_allowed, _) =
        write_unique_json_atomic(&allowed.0, "role.json", br#"{"ok":true}"#).unwrap();
    let (saved_adhoc, _) =
        write_unique_json_atomic(&adhoc.0, "adhoc.json", br#"{"ok":true}"#).unwrap();
    let (saved_outside, _) =
        write_unique_json_atomic(&outside.0, "other.json", br#"{"ok":true}"#).unwrap();
    let txt_in_allowed = allowed.0.join("note.txt");
    fs::write(&txt_in_allowed, b"hi").unwrap();

    let allowed_list = vec![allowed.0.clone()];
    let empty_recorded = HashSet::new();

    // 允许目录内的合法 JSON（含 DOS 保留设备名变体归一化后落盘文件）应正常落盘并放行定位。
    let verified =
        validate_reveal_json_path(&saved_allowed, &allowed_list, &empty_recorded).unwrap();
    assert!(verified.ends_with("role.json"));
    let (dos_saved, dos_name) =
        write_unique_json_atomic(&allowed.0, "CON .v1.json", br#"{"ok":1}"#).unwrap();
    assert_eq!(dos_name, "snapshot-CON .v1.json");
    assert!(validate_reveal_json_path(&dos_saved, &allowed_list, &empty_recorded).is_ok());

    // 非 JSON、未登记目录外文件、ADS、设备/混合斜杠 UNC 及目录穿越路径均必须被拦截。
    assert!(validate_reveal_json_path(&txt_in_allowed, &allowed_list, &empty_recorded).is_err());
    assert!(validate_reveal_json_path(&saved_outside, &allowed_list, &empty_recorded).is_err());
    assert!(
        validate_reveal_json_path(
            &allowed.0.join("..\\role.json"),
            &allowed_list,
            &empty_recorded
        )
        .is_err()
    );
    let ads_json = PathBuf::from(format!("{}:ads.json", saved_allowed.display()));
    assert!(validate_reveal_json_path(&ads_json, &allowed_list, &empty_recorded).is_err());
    let unc_json = PathBuf::from(r"/\attacker\share\role.json");
    assert!(validate_reveal_json_path(&unc_json, &allowed_list, &empty_recorded).is_err());

    // 记录本次显式导出目录后，应允许定位该目录内的已导出快照，但仍拦截未登记目录。
    record_exported_dir(&adhoc.0);
    let recorded = recorded_exported_dir_keys();
    let verified_adhoc = validate_reveal_json_path(&saved_adhoc, &allowed_list, &recorded).unwrap();
    assert!(verified_adhoc.ends_with("adhoc.json"));
    assert!(validate_reveal_json_path(&saved_outside, &allowed_list, &recorded).is_err());
}

#[test]
fn persist_snapshot_json_writes_returns_metadata_and_falls_back_initial_dir() {
    let root = TempDir::new("persist");
    let nested = root.0.join("未创建子目录");
    assert_eq!(resolve_dialog_initial_dir(&nested), Some(root.0.clone()));

    let payload = r#"{"version":2,"domains":["profile"]}"#;
    let (file_path, file_name, bytes) =
        persist_snapshot_json(&nested, "../晴明:导出", payload).unwrap();
    assert_eq!(file_name, "晴明_导出.json");
    assert_eq!(bytes, payload.len());
    assert!(file_path.ends_with("晴明_导出.json"));
    assert_eq!(resolve_dialog_initial_dir(&nested), Some(nested));
    assert_eq!(fs::read_to_string(&file_path).unwrap(), payload);
}
