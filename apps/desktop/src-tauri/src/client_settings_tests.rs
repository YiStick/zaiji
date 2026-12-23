// 验证设置文件缺失、原子提交、上一版备份和损坏保护，不访问玩家实际配置。
use super::*;
use std::sync::atomic::{AtomicU64, Ordering};

// 每个测试只操作独立临时目录内的固定文件。
static NEXT: AtomicU64 = AtomicU64::new(0);

// 为当前测试创建唯一空目录，路径不包含用户账号数据。
fn fixture() -> std::path::PathBuf {
    let directory = std::env::temp_dir().join(format!(
        "zaiji-settings-{}-{}",
        std::process::id(),
        NEXT.fetch_add(1, Ordering::Relaxed)
    ));
    fs::create_dir(&directory).unwrap();
    directory.join("settings.json")
}

// 只清理本测试明确创建的三个设置文件与空父目录，不递归操作其他目录。
fn cleanup(path: &Path) {
    for file in [
        path.to_path_buf(),
        path.with_extension("next.json"),
        path.with_extension("previous.json"),
    ] {
        if file.is_file() {
            fs::remove_file(file).unwrap();
        }
    }
    fs::remove_dir(path.parent().unwrap()).unwrap();
}

// 生成不含实际目录与账号的合法窗口设置。
fn settings(root: &str) -> ClientSettings {
    ClientSettings {
        version: 1,
        values: BTreeMap::from([(
            "pinganchong-multi-v1".into(),
            serde_json::json!({"root":root,"profiles":[]}).to_string(),
        )]),
    }
}

#[test]
fn missing_file_is_distinct_from_a_corrupt_file() {
    let path = fixture();
    assert!(read(&path).unwrap().values.is_empty());
    fs::write(&path, b"damaged").unwrap();
    assert!(read(&path).is_err());
    assert!(save(&path, &settings("")).is_err());
    assert_eq!(fs::read(&path).unwrap(), b"damaged");
    cleanup(&path);
}

#[test]
fn replacing_settings_keeps_the_previous_valid_file() {
    let path = fixture();
    save(&path, &settings("first")).unwrap();
    save(&path, &settings("second")).unwrap();
    assert_eq!(read(&path).unwrap().values, settings("second").values);
    assert_eq!(
        read(&path.with_extension("previous.json")).unwrap().values,
        settings("first").values
    );
    cleanup(&path);
}

#[test]
fn unknown_versions_and_keys_cannot_replace_valid_settings() {
    let path = fixture();
    let valid = settings("first");
    save(&path, &valid).unwrap();
    let mut invalid = valid.clone();
    invalid.version = 2;
    assert!(save(&path, &invalid).is_err());
    invalid = valid.clone();
    invalid.values.insert("unregistered".into(), "[]".into());
    assert!(save(&path, &invalid).is_err());
    assert_eq!(read(&path).unwrap().values, valid.values);
    cleanup(&path);
}

#[test]
fn malformed_inner_json_cannot_be_saved() {
    let path = fixture();
    let mut invalid = settings("first");
    invalid
        .values
        .insert("pinganchong-multi-v1".into(), "broken".into());
    assert!(save(&path, &invalid).is_err());
    assert!(!path.exists());
    cleanup(&path);
}

// 满级旧评分、新规则方案集与窗口设置共存，重读后完整保留且拒绝非对象结构。
#[test]
fn soul_scoring_configuration_survives_native_roundtrip() {
    let path = fixture();
    let mut configured = settings("first");
    let score = serde_json::json!({"version":1,"name":"满级测试","singleKeep":4,"pairKeep":5,"multiKeep":6,"overrides":{"shu-01-01":{"enabled":true,"keys":["speedAdditionVal"],"requireAll":false,"keepFrom":4}}}).to_string();
    let rule_presets = serde_json::json!({"version":1,"activePresetId":"medium-balanced","presets":[{"id":"medium-balanced","name":"中练度 · 均衡保留","groups":[]}]}).to_string();
    configured
        .values
        .insert("zaiji-soul-scoring-v1".into(), score.clone());
    configured
        .values
        .insert("zaiji-soul-rule-presets-v1".into(), rule_presets.clone());
    save(&path, &configured).unwrap();
    let loaded = read(&path).unwrap();
    assert_eq!(loaded.values["zaiji-soul-scoring-v1"], score);
    assert_eq!(loaded.values["zaiji-soul-rule-presets-v1"], rule_presets);
    let mut bad = configured.clone();
    bad.values
        .insert("zaiji-soul-rule-presets-v1".into(), "[]".into());
    assert!(save(&path, &bad).is_err());
    cleanup(&path);
}

// 单项合法但组合后超过文件上限时，正式设置和原有备份均不被超大内容覆盖。
#[test]
fn oversized_snapshot_does_not_replace_the_existing_file() {
    let path = fixture();
    let valid = settings("first");
    save(&path, &valid).unwrap();
    let mut oversized = ClientSettings {
        version: 1,
        values: BTreeMap::new(),
    };
    for key in KEYS {
        let suffix = if matches!(
            key,
            "pinganchong-window-frames-v1" | "zaiji-binding-feedback-v1"
        ) {
            "[]"
        } else {
            "{}"
        };
        oversized
            .values
            .insert(key.into(), format!("{}{suffix}", " ".repeat(230_000)));
    }
    assert!(save(&path, &oversized).is_err());
    assert_eq!(read(&path).unwrap().values, valid.values);
    cleanup(&path);
}

// 多开方案对象与启动页纯文本均可原子读写、生成备份，并拒绝结构错误的内容。
#[test]
fn presets_and_startup_page_settings_roundtrip_and_validate() {
    let path = fixture();
    let presets = serde_json::json!({
        "version": 1,
        "activeId": "preset-1",
        "presets": [{"id": "preset-1", "name": "日常双开", "pinned": true}]
    })
    .to_string();
    let first = ClientSettings {
        version: 1,
        values: BTreeMap::from([
            ("zaiji-multi-presets-v1".into(), presets.clone()),
            ("zaiji-startup-page-v1".into(), "workbench".into()),
            ("zaiji-primary-account-v1".into(), "10017:1001".into()),
        ]),
    };
    save(&path, &first).unwrap();
    let loaded = read(&path).unwrap();
    assert_eq!(loaded.values["zaiji-multi-presets-v1"], presets);
    assert_eq!(loaded.values["zaiji-startup-page-v1"], "workbench");
    assert_eq!(loaded.values["zaiji-primary-account-v1"], "10017:1001");
    // 二次保存更新启动页时应保留上一版备份文件。
    let mut second = first.clone();
    second
        .values
        .insert("zaiji-startup-page-v1".into(), "windows".into());
    save(&path, &second).unwrap();
    assert_eq!(
        read(&path.with_extension("previous.json")).unwrap().values["zaiji-startup-page-v1"],
        "workbench"
    );
    // 多开方案非 JSON 对象、启动页或主玩号含控制字符必须被拒绝且不破坏原文件。
    for (bad_key, bad_value) in [
        ("zaiji-multi-presets-v1", "[]"),
        ("zaiji-startup-page-v1", "workbench\n"),
        ("zaiji-primary-account-v1", "10017:1001\n"),
    ] {
        let mut bad = second.clone();
        bad.values.insert(bad_key.into(), bad_value.into());
        assert!(save(&path, &bad).is_err());
    }
    assert_eq!(read(&path).unwrap().values, second.values);
    // 桌崽右键菜单与下载源 JSON 对象设置均可正常落盘并拦截非对象结构。
    let mut pet_settings = second.clone();
    pet_settings.values.insert(
        "zaiji-pet-menu-config-v1".into(),
        serde_json::json!({"version":1,"items":[]}).to_string(),
    );
    pet_settings.values.insert(
        "zaiji-pet-download-source-v1".into(),
        serde_json::json!({"version":1,"repo":"","releaseTag":"pet-models-v1"}).to_string(),
    );
    save(&path, &pet_settings).unwrap();
    assert_eq!(read(&path).unwrap().values, pet_settings.values);
    pet_settings
        .values
        .insert("zaiji-pet-menu-config-v1".into(), "[]".into());
    assert!(save(&path, &pet_settings).is_err());
    cleanup(&path);
}
