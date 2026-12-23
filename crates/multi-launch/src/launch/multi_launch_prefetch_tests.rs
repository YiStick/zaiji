// 预读只访问测试目录内的固定入口，默认关闭时不依赖目录存在，费用和字节预算均可观察。
use super::*;

#[test]
fn prefetch_is_opt_in_and_never_exceeds_the_byte_budget() {
    let root = std::env::temp_dir().join(format!(
        "zaiji-prefetch-test-{}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    assert_eq!(run(&root, 0).unwrap().read_bytes, 0);
    assert!(run(&root, 65).is_err());
    std::fs::create_dir_all(root.join("bin")).unwrap();
    let root = root.canonicalize().unwrap();
    let executable = root.join("bin/onmyoji.exe");
    std::fs::write(&executable, vec![42_u8; 2 * 1024 * 1024]).unwrap();
    let report = run(&root, 1).unwrap();
    assert!(report.read_bytes > 0);
    assert!(report.read_bytes <= 1024 * 1024);
    assert_eq!(report.file_count, 1);
    assert!(report.elapsed_ms > 0.0);
    assert_eq!(
        std::fs::metadata(executable).unwrap().len(),
        2 * 1024 * 1024
    );
    assert_eq!(
        root.parent().unwrap().canonicalize().unwrap(),
        std::env::temp_dir().canonicalize().unwrap()
    );
    assert!(
        root.file_name()
            .unwrap()
            .to_string_lossy()
            .starts_with("zaiji-prefetch-test-")
    );
    std::fs::remove_dir_all(root).unwrap();
}
