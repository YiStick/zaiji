// 使用独立临时目录验证旧实例修复的运行中保护与数据备份。
use super::*;
use std::time::{SystemTime, UNIX_EPOCH};

// 游戏仍在运行时不能移动缓存；停止后才备份并联接。
#[test]
fn repairs_only_when_games_are_closed() {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let root = std::env::temp_dir().join(format!(
        "pinganchong-repair-test-{}-{stamp}",
        std::process::id()
    ));
    let instance = root.join(".pinganchong-instances/11111111-1111-4111-8111-111111111111");
    fs::create_dir_all(root.join("Documents/cache_server_data")).unwrap();
    fs::create_dir_all(root.join("Documents/res")).unwrap();
    fs::create_dir_all(instance.join("Documents/res")).unwrap();
    fs::write(instance.join(".pinganchong-ready"), b"1").unwrap();
    fs::write(instance.join("Documents/res/partial"), b"keep").unwrap();
    assert!(repair_with(&root, || Ok(true)).is_err());
    assert!(instance.join("Documents/res/partial").is_file());
    assert!(!instance.join(".resource-backups").exists());
    repair_with(&root, || Ok(false)).unwrap();
    assert!(instance.join(".resource-links-v2").is_file());
    let backup = fs::read_dir(instance.join(".resource-backups"))
        .unwrap()
        .next()
        .unwrap()
        .unwrap()
        .path();
    assert_eq!(fs::read(backup.join("res/partial")).unwrap(), b"keep");
    junction::delete(instance.join("Documents/res")).unwrap();
    junction::delete(instance.join("Documents/cache_server_data")).unwrap();
    fs::remove_dir_all(root).unwrap();
}
