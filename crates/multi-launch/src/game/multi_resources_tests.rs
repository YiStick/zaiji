// 验证资源联接与旧实例备份只作用于测试目录，不触及真实游戏文件。
use super::*;
use std::sync::atomic::{AtomicU64, Ordering};

// 系统时钟可能连续返回同一时间；序号保证同进程并发用例也不会共用目录。
static NEXT_FIXTURE: AtomicU64 = AtomicU64::new(0);

// 创建唯一的临时游戏和实例目录。
fn fixture() -> (PathBuf, PathBuf) {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    // 每次调用的独立序号，不依赖 Windows 时钟精度。
    let sequence = NEXT_FIXTURE.fetch_add(1, Ordering::Relaxed);
    let root = std::env::temp_dir().join(format!(
        "pinganchong-resource-test-{}-{stamp}-{sequence}",
        std::process::id()
    ));
    let instance = root.join("instance");
    fs::create_dir_all(root.join("Documents/cache_server_data")).unwrap();
    fs::create_dir_all(root.join("Documents/res")).unwrap();
    fs::create_dir_all(instance.join("Documents")).unwrap();
    (root, instance)
}

// 已下载的数据会备份，实例独立文件不被覆盖，资源联接指向原游戏目录。
#[test]
fn shares_resources_and_preserves_existing_files() {
    let (root, instance) = fixture();
    fs::create_dir_all(instance.join("Documents/res")).unwrap();
    fs::write(instance.join("Documents/res/partial"), b"keep").unwrap();
    fs::write(instance.join("Documents/private"), b"private").unwrap();
    fs::write(root.join("Documents/res/shared"), b"shared").unwrap();
    // 已有着色器文件沿用公共资源联接；重复准备不得重建或清空有效缓存。
    fs::create_dir(root.join("Documents/local_shader_cache")).unwrap();
    fs::write(
        root.join("Documents/local_shader_cache/compiled"),
        b"shader",
    )
    .unwrap();
    assert!(needs_sync(&root, &instance).unwrap());
    sync_resources(&root, &instance).unwrap();
    assert!(!needs_sync(&root, &instance).unwrap());
    assert!(instance.join("Documents/res/shared").is_file());
    sync_resources(&root, &instance).unwrap();
    assert_eq!(
        fs::read(instance.join("Documents/local_shader_cache/compiled")).unwrap(),
        b"shader"
    );
    assert_eq!(
        fs::read(instance.join("Documents/private")).unwrap(),
        b"private"
    );
    let backup = fs::read_dir(instance.join(".resource-backups"))
        .unwrap()
        .next()
        .unwrap()
        .unwrap()
        .path();
    assert_eq!(fs::read(backup.join("res/partial")).unwrap(), b"keep");
    junction::delete(instance.join("Documents/res")).unwrap();
    junction::delete(instance.join("Documents/cache_server_data")).unwrap();
    junction::delete(instance.join("Documents/local_shader_cache")).unwrap();
    fs::remove_dir_all(root).unwrap();
}

// 已有联接指向未知位置时拒绝处理，不替换或删除该链接。
#[test]
fn rejects_unexpected_junction() {
    let (root, instance) = fixture();
    let other = root.join("other");
    fs::create_dir(&other).unwrap();
    junction::create(&other, instance.join("Documents/res")).unwrap();
    assert!(sync_resources(&root, &instance).is_err());
    assert_eq!(
        fs::canonicalize(instance.join("Documents/res")).unwrap(),
        fs::canonicalize(other).unwrap()
    );
    junction::delete(instance.join("Documents/res")).unwrap();
    fs::remove_dir_all(root).unwrap();
}
