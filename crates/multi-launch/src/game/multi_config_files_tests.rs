// 使用独立临时配置验证编码、备份及目录边界，不访问实际账号或游戏文件。
use super::*;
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
fn roundtrips_both_encodings_and_unknown_data() {
    for hexadecimal in [false, true] {
        // fixture 与 value 是当前编码的专用目录及无真实身份的替代配置。
        let fixture = Fixture::new();
        let value = serde_json::json!({"unknown":{"中文":[false,3,null]},"account":"fixture"});
        write(&fixture.root, &value, hexadecimal).unwrap();
        assert_eq!(
            read(&fixture.root.join("Documents/clientconfig")).unwrap(),
            Some((value, hexadecimal))
        );
    }
}

// 相同字节保持原文件，真正替换时保留原始内容且只增加一份备份。
#[test]
fn backs_up_changes_without_rewriting_equal_files() {
    // fixture 与 target 是隔离目录及其中的客户端配置。
    let fixture = Fixture::new();
    let target = fixture.root.join("Documents/clientconfig");
    replace(&fixture.root, "Documents/clientconfig", b"original").unwrap();
    replace(&fixture.root, "Documents/clientconfig", b"original").unwrap();
    assert!(!fixture.root.join(".update-backups").exists());
    replace(&fixture.root, "Documents/clientconfig", b"changed").unwrap();
    // backups 按替换批次分目录；重复提交相同内容不能再生成备份。
    let backups = fs::read_dir(fixture.root.join(".update-backups"))
        .unwrap()
        .collect::<Result<Vec<_>, _>>()
        .unwrap();
    assert_eq!(backups.len(), 1);
    assert_eq!(
        fs::read(backups[0].path().join("clientconfig")).unwrap(),
        b"original"
    );
    replace(&fixture.root, "Documents/clientconfig", b"changed").unwrap();
    assert_eq!(
        fs::read_dir(fixture.root.join(".update-backups"))
            .unwrap()
            .count(),
        1
    );
    assert_eq!(fs::read(target).unwrap(), b"changed");
}

// 缺失和损坏配置有明确区别，错误输入不得在读取时被修复或覆盖。
#[test]
fn preserves_invalid_files() {
    // fixture 与 target 限定当前测试的读取位置。
    let fixture = Fixture::new();
    let target = fixture.root.join("Documents/clientconfig");
    assert_eq!(read(&target).unwrap(), None);
    for bytes in [b"not-json".as_slice(), b"5b5d", b"[]", b"{broken"] {
        fs::write(&target, bytes).unwrap();
        assert!(read(&target).is_err());
        assert_eq!(fs::read(&target).unwrap(), bytes);
    }
    fs::remove_file(&target).unwrap();
    fs::create_dir(&target).unwrap();
    assert!(read(&target).is_err());
}

// Documents 被替换为外部目录联接时拒绝写入，越界相对路径同样拒绝。
#[test]
fn refuses_linked_documents_and_path_escape() {
    // fixture 是写入实例，other 模拟不能被配置功能修改的外部目录。
    let fixture = Fixture::new();
    let other = Fixture::new();
    fs::remove_dir(fixture.root.join("Documents")).unwrap();
    junction::create(other.root.join("Documents"), fixture.root.join("Documents")).unwrap();
    assert!(write(&fixture.root, &serde_json::json!({}), true).is_err());
    assert!(!other.root.join("Documents/clientconfig").exists());
    assert!(replace(&fixture.root, "../outside", b"blocked").is_err());
}

// 连续多次更新配置时，`.update-backups` 自动轮转清理并仅保留最近 10 份历史备份。
#[test]
fn prunes_update_backups_to_latest_ten_entries() {
    let fixture = Fixture::new();
    for idx in 0..15 {
        let content = format!(r#"{{"rev":{idx}}}"#);
        replace(&fixture.root, "Documents/clientconfig", content.as_bytes()).unwrap();
    }
    let mut dirs: Vec<_> = fs::read_dir(fixture.root.join(".update-backups"))
        .unwrap()
        .map(|e| e.unwrap().path())
        .collect();
    dirs.sort();
    assert_eq!(dirs.len(), 10);
    assert_eq!(
        fs::read(dirs.last().unwrap().join("clientconfig")).unwrap(),
        br#"{"rev":13}"#
    );
}

// 公共初值保留编码；窗口后来保存的独立设置再次启动时保留，不产生额外备份。
