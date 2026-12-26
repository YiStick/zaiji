// 验证异常重启后的真实原值、独占锁、损坏文件保护与原生偏好恢复。
use super::*;
use std::time::{SystemTime, UNIX_EPOCH};

fn fixture() -> std::path::PathBuf {
    std::env::temp_dir().join(format!(
        "yys-audio-{}-{}",
        std::process::id(),
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ))
}
// 删除前核实解析后的临时目标，禁止清理其他目录。
fn cleanup(root: std::path::PathBuf) {
    assert!(
        root.canonicalize()
            .unwrap()
            .starts_with(std::env::temp_dir().canonicalize().unwrap())
    );
    assert!(
        root.file_name()
            .unwrap()
            .to_string_lossy()
            .starts_with("yys-audio-")
    );
    fs::remove_dir_all(root).unwrap();
}
#[test]
fn recovery_survives_restart_with_exact_identity_volume_and_mute() {
    let root = fixture();
    let guard = lock(&root, false).unwrap();
    let mut sessions = HashMap::new();
    sessions.insert(
        "endpoint/session-instance".into(),
        Original {
            process: AccountProcess {
                pid: 10,
                created: 134382705888953936,
                image: "C:/game/bin/onmyoji.exe".into(),
                window_id: "owned-window".into(),
            },
            volume: 0.37,
            muted: true,
        },
    );
    save(&root, &sessions).unwrap();
    drop(guard);
    drop(sessions);
    let guard = lock(&root, false).unwrap();
    let loaded = load(&root).unwrap();
    assert_eq!(
        loaded["endpoint/session-instance"].process.created,
        134382705888953936
    );
    assert_eq!(loaded["endpoint/session-instance"].volume, 0.37);
    assert!(loaded["endpoint/session-instance"].muted);
    drop(guard);
    cleanup(root);
}
#[test]
fn second_manager_cannot_overwrite_recovery_and_corruption_is_preserved() {
    let root = fixture();
    let guard = lock(&root, false).unwrap();
    assert!(lock(&root, false).is_err());
    fs::write(root.join("recovery.json"), b"interrupted-data").unwrap();
    assert!(load(&root).is_err());
    assert_eq!(
        fs::read(root.join("recovery.json")).unwrap(),
        b"interrupted-data"
    );
    drop(guard);
    cleanup(root);
}
#[test]
fn disabled_preference_survives_without_frontend_mounting() {
    let root = fixture();
    assert!(settings(&root).unwrap().is_none());
    save_settings(
        &root,
        Settings {
            enabled: false,
            volume: 5,
        },
    )
    .unwrap();
    let loaded = settings(&root).unwrap().unwrap();
    assert!(!loaded.enabled);
    assert_eq!(loaded.volume, 5);
    fs::write(
        root.join("settings.json"),
        br#"{"enabled":true,"volume":101}"#,
    )
    .unwrap();
    assert!(settings(&root).is_err());
    cleanup(root);
}

#[test]
fn recovery_load_accepts_onmyoji_future_executable() {
    let root = fixture();
    let mut sessions = HashMap::new();
    sessions.insert(
        "s1".into(),
        Original {
            process: AccountProcess {
                pid: 42,
                created: 123,
                image: r"C:\Games\Onmyoji\onmyoji_future.exe".into(),
                window_id: "w1".into(),
            },
            volume: 0.7,
            muted: false,
        },
    );
    save(&root, &sessions).unwrap();
    assert_eq!(load(&root).unwrap().len(), 1);
    cleanup(root);
}

#[test]
fn recovery_load_heals_dirty_non_game_or_out_of_range_entries() {
    let root = fixture();
    fs::create_dir_all(&root).unwrap();
    let raw = serde_json::json!({
        "version": 1,
        "sessions": {
            "valid": {
                "process": {
                    "pid": 10,
                    "created": 111,
                    "image": "C:/game/bin/onmyoji.exe",
                    "window_id": "w1"
                },
                "volume": 0.5,
                "muted": false
            },
            "non_game": {
                "process": {
                    "pid": 20,
                    "created": 222,
                    "image": "C:/Program Files/Browser/chrome.exe",
                    "window_id": "w2"
                },
                "volume": 0.8,
                "muted": false
            },
            "bad_vol": {
                "process": {
                    "pid": 30,
                    "created": 333,
                    "image": "C:/game/bin/onmyoji.exe",
                    "window_id": "w3"
                },
                "volume": 2.5,
                "muted": false
            }
        }
    });
    fs::write(
        root.join("recovery.json"),
        serde_json::to_vec(&raw).unwrap(),
    )
    .unwrap();
    let loaded = load(&root).unwrap();
    assert_eq!(loaded.len(), 1);
    assert!(loaded.contains_key("valid"));
    cleanup(root);
}
