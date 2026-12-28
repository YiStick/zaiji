//! 验证滚动 JSONL 日志落盘、ERROR 独立同步落盘与脱敏诊断包 `.zip` 导出。

use super::backend_log::write_record_to_dir;
use super::bundle_export::{build_diagnostic_zip, sanitize_windows_user_paths};
use super::log_retention::civil_date_from_days;
use super::log_writer::{ClientBreadcrumb, ClientLogRecord, append_logs_to_dir, extract_date_key};
use serde_json::json;
use std::fs::{self, File};
use std::io::Read;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};
use zip::ZipArchive;

fn make_temp_dir(tag: &str) -> PathBuf {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let dir = std::env::temp_dir().join(format!("zaiji-diag-{tag}-{nanos}"));
    fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
fn formats_civil_dates_and_extracts_iso_prefix() {
    assert_eq!(civil_date_from_days(0), "1970-01-01");
    assert_eq!(extract_date_key("2026-12-04T14:00:00.000Z"), "2026-12-04");
    assert_eq!(extract_date_key("invalid").len(), 10);
}

#[test]
fn writes_rolling_jsonl_and_flushes_error_file_with_breadcrumbs() {
    let dir = make_temp_dir("write");
    let entries = vec![
        ClientLogRecord {
            timestamp: "2026-12-04T10:00:00Z".into(),
            level: "INFO".into(),
            category: "ui".into(),
            code: None,
            message: "切换至黑金御魂匣".into(),
            retryable: None,
            context: Some(json!({"style": "vault"})),
            breadcrumbs: None,
        },
        ClientLogRecord {
            timestamp: "2026-12-04T10:00:05Z".into(),
            level: "ERROR".into(),
            category: "reader".into(),
            code: Some("READER_TIMEOUT".into()),
            message: "局部采集御魂域超时".into(),
            retryable: Some(true),
            context: Some(json!({"scope": "souls"})),
            breadcrumbs: Some(vec![ClientBreadcrumb {
                timestamp: "2026-12-04T10:00:01Z".into(),
                level: "INFO".into(),
                category: "reader".into(),
                message: "发起单角色局部刷新".into(),
                code: None,
            }]),
        },
    ];

    let count = append_logs_to_dir(&dir, &entries).unwrap();
    assert_eq!(count, 2);

    let jsonl = fs::read_to_string(dir.join("zaiji-2026-12-04.jsonl")).unwrap();
    assert_eq!(jsonl.lines().count(), 2);
    assert!(jsonl.contains("切换至黑金御魂匣"));

    let err_log = fs::read_to_string(dir.join("error-2026-12-04.log")).unwrap();
    assert!(err_log.contains("READER_TIMEOUT"));
    assert!(err_log.contains("局部采集御魂域超时"));
    assert!(err_log.contains("发起单角色局部刷新"));

    let _ = fs::remove_dir_all(dir);
}

#[test]
fn exports_sanitized_diagnostic_zip_archive() {
    let dir = make_temp_dir("zip");
    let logs_dir = dir.join("logs");
    let sep = 92 as char;
    let raw_msg =
        format!("读取路径 C:{sep}Users{sep}alice{sep}AppData{sep}Local{sep}com.zaiji.desktop");
    assert!(sanitize_windows_user_paths(&raw_msg).contains("<REDACTED>"));
    assert!(!sanitize_windows_user_paths(&raw_msg).contains("alice"));
    let slash_msg = "读取路径 C:/Users/bob/AppData/Local/com.zaiji.desktop 与 /Users/carol/tmp";
    let slash_sanitized = sanitize_windows_user_paths(slash_msg);
    assert!(!slash_sanitized.contains("bob"));
    assert!(!slash_sanitized.contains("carol"));

    let spaced_and_cjk =
        format!("路径 C:{sep}Users{sep}John Doe{sep}AppData 与 C:{sep}Users{sep}alice，打开失败");
    let spaced_clean = sanitize_windows_user_paths(&spaced_and_cjk);
    assert!(!spaced_clean.contains("John Doe"));
    assert!(!spaced_clean.contains("alice"));
    assert!(spaced_clean.contains("，打开失败"));
    let large_blob = format!("C:{sep}Users{sep}perf_user{sep}AppData\n").repeat(60_000);
    let started = std::time::Instant::now();
    let large_clean = sanitize_windows_user_paths(&large_blob);
    assert!(started.elapsed().as_millis() < 500);
    assert!(!large_clean.contains("perf_user"));

    append_logs_to_dir(
        &logs_dir,
        &[ClientLogRecord {
            timestamp: "2026-12-04T12:00:00Z".into(),
            level: "ERROR".into(),
            category: "storage".into(),
            code: Some("IO_FAIL".into()),
            message: raw_msg,
            retryable: Some(false),
            context: None,
            breadcrumbs: None,
        }],
    )
    .unwrap();

    let zip_path = dir.join("bundle.zip");
    build_diagnostic_zip(&logs_dir, &zip_path, "0.2.0").unwrap();

    let file = File::open(&zip_path).unwrap();
    let mut archive = ZipArchive::new(file).unwrap();
    assert!(archive.by_name("environment.json").is_ok());

    let mut err_entry = archive.by_name("logs/error-2026-12-04.log").unwrap();
    let mut content = String::new();
    err_entry.read_to_string(&mut content).unwrap();
    assert!(content.contains("<REDACTED>"));
    assert!(!content.contains("alice"));
    drop(err_entry);

    let mut jsonl_entry = archive.by_name("logs/zaiji-2026-12-04.jsonl").unwrap();
    let mut jsonl_content = String::new();
    jsonl_entry.read_to_string(&mut jsonl_content).unwrap();
    assert!(!jsonl_content.contains("alice"));
    for line in jsonl_content.lines() {
        let parsed: serde_json::Value =
            serde_json::from_str(line).expect("exported jsonl line must remain valid JSON");
        assert!(parsed["message"].as_str().unwrap().contains("<REDACTED>"));
    }
    drop(jsonl_entry);
    drop(archive);

    // 验证 ADS、混合斜杠 UNC、设备前缀、保留名及变体、ProgramData、Users 根与跨用户目录均被拦截，合法本地路径正常放行。
    #[rustfmt::skip]
    let bad_paths = [
        r"C:\pwn.zip", "C:/Windows/pwn.zip", "C:/ProgramData/pwn.zip", r"C:\Users\pwn.zip", r"C:\Users\__Other_Account__\pwn.zip",
        r"\\?\C:\Windows\pwn.zip", "//?/C:/out/pwn.zip", r"\\attacker\share\pwn.zip", r"/\attacker\share\pwn.zip",
        r"C:\out\CON.zip", r"C:\out\CON .zip", r"C:\out\CONIN$.zip", "C:\\out\\COM\u{00b9}.zip",
        &format!("{}:ads.zip", dir.join("bundle.zip").display()), &format!("{}\\pwn.zip ", dir.display()),
    ];
    for bad in bad_paths {
        assert!(
            super::validate_diagnostic_destination(bad).is_err(),
            "应拦截：{bad}"
        );
    }
    let ok_zip = dir.join("ok-bundle.zip");
    assert!(super::validate_diagnostic_destination(&ok_zip.to_string_lossy()).is_ok());

    let _ = fs::remove_dir_all(dir);
}

#[test]
fn backend_log_sanitizes_user_paths_and_flushes_errors() {
    let dir = make_temp_dir("backend-log");
    let sep = 92 as char;
    let raw = format!("配置迁移失败：C:{sep}Users{sep}alice{sep}AppData{sep}Local{sep}zaiji");
    write_record_to_dir(&dir, "ERROR", "storage", &raw);

    let entries: Vec<_> = fs::read_dir(&dir)
        .unwrap()
        .filter_map(Result::ok)
        .map(|e| e.file_name().to_string_lossy().into_owned())
        .collect();
    let jsonl_name = entries
        .iter()
        .find(|n| n.starts_with("zaiji-") && n.ends_with(".jsonl"))
        .expect("should create rolling jsonl");
    let err_name = entries
        .iter()
        .find(|n| n.starts_with("error-") && n.ends_with(".log"))
        .expect("should create error log");

    let jsonl = fs::read_to_string(dir.join(jsonl_name)).unwrap();
    let err_log = fs::read_to_string(dir.join(err_name)).unwrap();
    assert!(jsonl.contains("<REDACTED>"));
    assert!(!jsonl.contains("alice"));
    assert!(err_log.contains("storage"));
    assert!(!err_log.contains("alice"));

    let _ = fs::remove_dir_all(dir);
}
