// 验证三项启动偏好与已有画质、身份、下载记录之间的合并边界。
use super::*;

// 新窗口只补充独立开关，由游戏生成完整画质预设，不能复制另一个账号的配置。
#[test]
fn seeds_only_verified_preferences_for_new_config() {
    // config 模拟新建扫码或常规窗口，初始没有游戏生成的画质结构。
    let mut config = serde_json::json!({});
    assert!(configure(&mut config, &GameSettings::default()).unwrap());
    assert_eq!(
        config,
        serde_json::json!({"launchVideoState":true,"font_hd_new":true,"ShowAttrDetail":true})
    );
    assert!(!configure(&mut config, &GameSettings::default()).unwrap());
}

// 缺失的详情选项补入公共值，窗口自己的动画、字体及其他画质和身份均保留。
#[test]
fn fills_only_missing_settings_and_preserves_unknown_data() {
    // original 是不含真实账号的替代配置；expected 逐项声明允许变化的字段。
    let original = serde_json::json!({
        "launchVideoState":false,"font_hd_new":false,
        "graphics_quality_state":{"version":3,"preset":"custom","values":{"hd_font":0,"frame_rate":1,"future":{"keep":true}}},
        "account":{"fixture":"own"},"SkillCloseupState":false,"patch_video_played_time":0,
        "download_new_video":false,"last_res_version":"0.0.789","future":[null,5]
    });
    let mut expected = original.clone();
    expected["ShowAttrDetail"] = Value::Bool(true);
    let mut config = original;
    assert!(configure(&mut config, &GameSettings::default()).unwrap());
    assert_eq!(config, expected);
    assert!(!configure(&mut config, &GameSettings::default()).unwrap());
}

// 不识别新版或损坏的画质结构时明确失败，不猜测如何替换整个预设。
#[test]
fn rejects_unrecognized_quality_structure() {
    for config in [
        serde_json::json!([]),
        serde_json::json!({"graphics_quality_state":null}),
        serde_json::json!({"graphics_quality_state":{"values":[]}}),
    ] {
        // candidate 是待试配置副本，失败后不能产生部分已修改的对象。
        let mut candidate = config.clone();
        assert!(configure(&mut candidate, &GameSettings::default()).is_err());
        assert_eq!(candidate, config);
    }
}

// 窗口在游戏内保存了三项独立设置，下一次启动不得被公共设置改回去。
#[test]
fn preserves_saved_window_overrides_across_launches() {
    // original 模拟玩家将三项设置全部改成与公共初值相反的状态。
    let original = serde_json::json!({"launchVideoState":false,"font_hd_new":false,"ShowAttrDetail":false,
        "graphics_quality_state":{"version":3,"values":{"hd_font":0}}});
    let mut config = original.clone();
    assert!(!configure(&mut config, &GameSettings::default()).unwrap());
    assert_eq!(config, original);
}

// 新窗口读取指定公共值，不能把默认常量写死在实例合并逻辑里。
#[test]
fn uses_the_shared_preferences_for_missing_settings() {
    // defaults 模拟公共文件被合法修改后的初值；config 是尚未保存过设置的新窗口。
    let defaults = GameSettings {
        login_animation: true,
        hd_font: false,
        soul_attribute_details: false,
    };
    let mut config = serde_json::json!({});
    configure(&mut config, &defaults).unwrap();
    assert_eq!(
        config,
        serde_json::json!({"launchVideoState":false,"font_hd_new":false,"ShowAttrDetail":false})
    );
}

// 两处字体记录只缺一处时，以本窗口已有的一处为准，保留独立关闭字体的选择。
#[test]
fn fills_missing_font_record_from_the_windows_own_choice() {
    for mut config in [
        serde_json::json!({"font_hd_new":false,"graphics_quality_state":{"values":{}}}),
        serde_json::json!({"graphics_quality_state":{"values":{"hd_font":0}}}),
    ] {
        configure(&mut config, &GameSettings::default()).unwrap();
        assert_eq!(config["font_hd_new"], false);
        assert_eq!(config["graphics_quality_state"]["values"]["hd_font"], 0);
    }
}

// 显式修改 hd_font 时联动更新双键且不凭空创建画质结构，正常启动仍保持缺失补写。
#[test]
fn apply_changed_updates_only_changed_fields_and_syncs_dual_hd_font_keys() {
    let root = std::env::temp_dir().join(format!(
        "zaiji-game-defaults-changed-{}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    let with_quality = root.join("with-quality");
    let minimal = root.join("minimal");
    for (dir, content, hex) in [
        (
            &with_quality,
            serde_json::json!({
                "launchVideoState": true,
                "font_hd_new": true,
                "ShowAttrDetail": true,
                "graphics_quality_state": { "version": 3, "values": { "hd_font": 1, "frame_rate": 2 } },
                "custom_flag": "keep"
            }),
            true,
        ),
        (
            &minimal,
            serde_json::json!({ "launchVideoState": true, "font_hd_new": true, "ShowAttrDetail": true }),
            false,
        ),
    ] {
        std::fs::create_dir_all(dir.join("Documents")).unwrap();
        crate::multi_config_files::write(dir, &content, hex).unwrap();
    }
    let next = GameSettings {
        login_animation: false,
        hd_font: false,
        soul_attribute_details: true,
    };
    let changed = ChangedGameSettings::diff(&GameSettings::default(), &next);
    assert!(apply_changed(&with_quality, &next, changed).unwrap());
    assert!(apply_changed(&minimal, &next, changed).unwrap());
    let (saved_q, hex_q) =
        crate::multi_config_files::read(&with_quality.join("Documents/clientconfig"))
            .unwrap()
            .unwrap();
    assert!(hex_q);
    assert_eq!(saved_q["font_hd_new"], false);
    assert_eq!(saved_q["graphics_quality_state"]["values"]["hd_font"], 0);
    assert_eq!(saved_q["graphics_quality_state"]["values"]["frame_rate"], 2);
    assert_eq!(saved_q["launchVideoState"], true);
    assert_eq!(saved_q["ShowAttrDetail"], true);
    assert_eq!(saved_q["custom_flag"], "keep");
    let (saved_m, hex_m) = crate::multi_config_files::read(&minimal.join("Documents/clientconfig"))
        .unwrap()
        .unwrap();
    assert!(!hex_m);
    assert_eq!(saved_m["font_hd_new"], false);
    assert!(saved_m.get("graphics_quality_state").is_none());
    let _ = std::fs::remove_dir_all(&root);
}
