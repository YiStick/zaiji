// 使用独立临时配置验证编码、备份及目录边界，不访问实际账号或游戏文件。
use super::*;
use crate::multi_game_settings::GameSettings;
use std::{
    path::PathBuf,
    sync::atomic::{AtomicU64, Ordering},
};

// SEQUENCE 区分同进程并行夹具；Fixture 仅拥有系统临时目录下的专用子目录。
static SEQUENCE: AtomicU64 = AtomicU64::new(0);
struct Fixture {
    root: PathBuf,
}
impl Fixture {
    // 创建独立 Documents 目录，返回在析构时校验清理边界的夹具。
    fn new() -> Self {
        // stamp 与 root 组合进程、时间及序号，避免并发测试写到同一配置。
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!(
            "zaiji-config-{}-{stamp}-{}",
            std::process::id(),
            SEQUENCE.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir_all(root.join("Documents")).unwrap();
        Self { root }
    }
}
impl Drop for Fixture {
    // 只清理当前夹具拥有的目录；存在 Documents 联接时先删除联接本身。
    fn drop(&mut self) {
        assert_eq!(self.root.parent(), Some(std::env::temp_dir().as_path()));
        assert!(
            self.root
                .file_name()
                .unwrap()
                .to_string_lossy()
                .starts_with("zaiji-config-")
        );
        if junction::exists(self.root.join("Documents")).unwrap_or(false) {
            junction::delete(self.root.join("Documents")).unwrap();
        }
        fs::remove_dir_all(&self.root).unwrap();
    }
}

// 两种已支持的编码均可完整往返，保留未知嵌套数据与中文内容。
#[test]
fn applies_defaults_to_new_and_existing_files_without_backup_churn() {
    for hexadecimal in [false, true] {
        // fixture 与 target 是当前编码的实例；original 含应当保留的替代身份数据。
        let fixture = Fixture::new();
        let target = fixture.root.join("Documents/clientconfig");
        let original = serde_json::json!({"account":"fixture"});
        write(&fixture.root, &original, hexadecimal).unwrap();
        crate::multi_game_defaults::apply(&fixture.root, &GameSettings::default()).unwrap();
        // value 与 encoding 验证设置合并后仍使用本窗口的原始编码。
        let (mut value, encoding) = read(&target).unwrap().unwrap();
        assert_eq!(encoding, hexadecimal);
        assert_eq!(value["account"], "fixture");
        assert_eq!(value["launchVideoState"], true);
        assert_eq!(value["font_hd_new"], true);
        assert_eq!(value["ShowAttrDetail"], true);
        crate::multi_game_defaults::apply(&fixture.root, &GameSettings::default()).unwrap();
        assert_eq!(
            fs::read_dir(fixture.root.join(".update-backups"))
                .unwrap()
                .count(),
            1
        );
        value["launchVideoState"] = Value::Bool(false);
        write(&fixture.root, &value, hexadecimal).unwrap();
        crate::multi_game_defaults::apply(&fixture.root, &GameSettings::default()).unwrap();
        assert_eq!(read(&target).unwrap().unwrap().0["launchVideoState"], false);
    }
    // fixture 模拟从未启动过的新账号目录，首次写入须为游戏支持的十六进制 JSON。
    let fixture = Fixture::new();
    crate::multi_game_defaults::apply(&fixture.root, &GameSettings::default()).unwrap();
    assert!(
        read(&fixture.root.join("Documents/clientconfig"))
            .unwrap()
            .unwrap()
            .1
    );
}

// 无法识别的配置必须完整留存，不能把启动偏好写入损坏文件或外部目录。
#[test]
fn defaults_preserve_invalid_configuration_and_refuse_directory_links() {
    // fixture 与 target 是损坏配置，other 是受保护的外部目录。
    let fixture = Fixture::new();
    let other = Fixture::new();
    let target = fixture.root.join("Documents/clientconfig");
    fs::write(&target, b"{broken").unwrap();
    assert!(crate::multi_game_defaults::apply(&fixture.root, &GameSettings::default()).is_err());
    assert_eq!(fs::read(&target).unwrap(), b"{broken");
    fs::write(&target, br#"{"graphics_quality_state":{"values":[]}}"#).unwrap();
    assert!(crate::multi_game_defaults::apply(&fixture.root, &GameSettings::default()).is_err());
    assert_eq!(
        fs::read(&target).unwrap(),
        br#"{"graphics_quality_state":{"values":[]}}"#
    );
    fs::remove_file(&target).unwrap();
    fs::remove_dir(fixture.root.join("Documents")).unwrap();
    junction::create(other.root.join("Documents"), fixture.root.join("Documents")).unwrap();
    assert!(crate::multi_game_defaults::apply(&fixture.root, &GameSettings::default()).is_err());
    assert!(!other.root.join("Documents/clientconfig").exists());
}

// 公共文件只保存三个偏好；后续读取尊重文件值且不丢弃未知字段或重复写入。
#[test]
fn shared_settings_persist_once_and_read_existing_preferences() {
    // fixture 是替代应用目录；path 是不包含账号资料的公共设置文件。
    let fixture = Fixture::new();
    let path = fixture.root.join("game-settings.json");
    assert_eq!(
        crate::multi_game_settings::load_at(&fixture.root).unwrap(),
        GameSettings::default()
    );
    assert_eq!(
        crate::multi_game_settings::load_at(&fixture.root).unwrap(),
        GameSettings::default()
    );
    assert!(!fixture.root.join(".update-backups").exists());
    // bytes 包含合法公共偏好和未来字段，读取不能重新序列化而丢失未知内容。
    let bytes = br#"{"version":1,"loginAnimation":true,"hdFont":false,"soulAttributeDetails":false,"future":{"keep":1}}"#;
    fs::write(&path, bytes).unwrap();
    assert_eq!(
        crate::multi_game_settings::load_at(&fixture.root).unwrap(),
        GameSettings {
            login_animation: true,
            hd_font: false,
            soul_attribute_details: false
        }
    );
    assert_eq!(fs::read(path).unwrap(), bytes);
}

// 损坏、缺字段、未知版本的公共设置保留原文件，不能静默回退后覆盖窗口选择。
#[test]
fn shared_settings_reject_invalid_input_without_rewriting_it() {
    // fixture 与 path 是本测试独占的公共文件位置。
    let fixture = Fixture::new();
    let path = fixture.root.join("game-settings.json");
    for bytes in [
        b"{broken".as_slice(),
        br#"{"version":1}"#,
        br#"{"version":2,"loginAnimation":false,"hdFont":true,"soulAttributeDetails":true}"#,
        br#"{"version":1,"loginAnimation":"false","hdFont":true,"soulAttributeDetails":true}"#,
    ] {
        fs::write(&path, bytes).unwrap();
        assert!(crate::multi_game_settings::load_at(&fixture.root).is_err());
        assert_eq!(fs::read(&path).unwrap(), bytes);
    }
}
