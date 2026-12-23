// 验证官方更新后的版本与公共缓存索引同步，实例账号字段、偏好及新版本不能被覆盖。
use super::*;
use std::{
    sync::atomic::{AtomicU64, Ordering},
    time::{SystemTime, UNIX_EPOCH},
};

// 同进程并发测试也使用独立路径，避免依赖系统时钟精度。
static SEQUENCE: AtomicU64 = AtomicU64::new(0);

// 测试夹具仅包含受控 JSON 和资源空目录，不读取真实游戏或账号缓存。
struct Fixture {
    root: std::path::PathBuf,
    instance: std::path::PathBuf,
}
impl Fixture {
    fn new() -> Self {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!(
            "zaiji-cache-{}-{stamp}-{}",
            std::process::id(),
            SEQUENCE.fetch_add(1, Ordering::Relaxed)
        ));
        let instance = root.join("instance");
        fs::create_dir_all(root.join("Documents/res")).unwrap();
        fs::create_dir_all(root.join("Documents/cache_server_data")).unwrap();
        fs::create_dir_all(instance.join("Documents")).unwrap();
        junction::create(root.join("Documents/res"), instance.join("Documents/res")).unwrap();
        junction::create(
            root.join("Documents/cache_server_data"),
            instance.join("Documents/cache_server_data"),
        )
        .unwrap();
        Self { root, instance }
    }
}
impl Drop for Fixture {
    fn drop(&mut self) {
        assert_eq!(self.root.parent(), Some(std::env::temp_dir().as_path()));
        assert!(
            self.root
                .file_name()
                .unwrap()
                .to_string_lossy()
                .starts_with("zaiji-cache-")
        );
        for name in ["res", "cache_server_data"] {
            let path = self.instance.join("Documents").join(name);
            if junction::exists(&path).unwrap_or(false) {
                junction::delete(path).unwrap();
            }
        }
        fs::remove_dir_all(&self.root).unwrap();
    }
}

// 合并版本字段而不是复制整个官方 clientconfig；保留本账号身份和偏好。
#[test]
fn merges_new_versions_without_copying_identity_or_download_flags() {
    let fixture = Fixture::new();
    fs::write(fixture.root.join("Documents/clientconfig"), br#"{"last_res_version":"0.0.789","last_engine_version":"2.8.94","account":"other","download_new_video":false}"#).unwrap();
    fs::write(
        fixture.instance.join("Documents/clientconfig"),
        br#"{"last_res_version":"0.0.774","account":"own","volume":0.3,"download_new_video":true}"#,
    )
    .unwrap();
    sync(&fixture.root, &fixture.instance).unwrap();
    let (value, _) = config(&fixture.instance.join("Documents/clientconfig"))
        .unwrap()
        .unwrap();
    assert_eq!(value["last_res_version"], "0.0.789");
    assert_eq!(value["last_engine_version"], "2.8.94");
    assert_eq!(value["account"], "own");
    assert_eq!(value["volume"], 0.3);
    assert_eq!(value["download_new_video"], true);
}

// 后续新增的公共索引也能补入，实例已有较新版本不能因源目录落后而回退。
#[test]
fn refreshes_missing_indexes_and_preserves_ahead_version() {
    let fixture = Fixture::new();
    fs::write(
        fixture.root.join("Documents/clientconfig"),
        br#"{"last_res_version":"0.0.789"}"#,
    )
    .unwrap();
    fs::write(
        fixture.instance.join("Documents/clientconfig"),
        br#"{"last_res_version":"0.0.790"}"#,
    )
    .unwrap();
    sync(&fixture.root, &fixture.instance).unwrap();
    fs::write(
        fixture.root.join("Documents/videoconfig"),
        b"public-media-index",
    )
    .unwrap();
    fs::write(fixture.root.join("win_version"), b"new-install-version").unwrap();
    sync(&fixture.root, &fixture.instance).unwrap();
    let (value, _) = config(&fixture.instance.join("Documents/clientconfig"))
        .unwrap()
        .unwrap();
    assert_eq!(value["last_res_version"], "0.0.790");
    assert_eq!(
        fs::read(fixture.instance.join("Documents/videoconfig")).unwrap(),
        b"public-media-index"
    );
    assert_eq!(
        fs::read(fixture.instance.join("win_version")).unwrap(),
        b"new-install-version"
    );
}

// 十六进制编码须保持可读，并且不能向未知链接目录写入版本记录。
#[test]
fn preserves_hex_encoding_and_rejects_foreign_resources() {
    let fixture = Fixture::new();
    fs::write(
        fixture.root.join("Documents/clientconfig"),
        b"7b226c6173745f7265735f76657273696f6e223a22302e302e373839227d",
    )
    .unwrap();
    sync(&fixture.root, &fixture.instance).unwrap();
    assert!(
        config(&fixture.instance.join("Documents/clientconfig"))
            .unwrap()
            .unwrap()
            .1
    );
    junction::delete(fixture.instance.join("Documents/res")).unwrap();
    fs::create_dir_all(fixture.instance.join("Documents/res")).unwrap();
    assert!(sync(&fixture.root, &fixture.instance).is_err());
    fs::remove_dir(fixture.instance.join("Documents/res")).unwrap();
    junction::create(
        fixture.root.join("Documents/res"),
        fixture.instance.join("Documents/res"),
    )
    .unwrap();
}
