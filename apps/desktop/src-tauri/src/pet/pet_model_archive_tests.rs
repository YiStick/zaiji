// 验证桌崽模型包 SHA-256 校验、Zip Slip 拦截、扩展名白名单与解压炸弹保护。
use super::{extract_zip_safe, normalize_sha256, sha256_file, validate_entry_path};
use std::{
    fs::{self, File},
    io::Write,
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
};
use zip::{CompressionMethod, ZipWriter, write::SimpleFileOptions};

// 隔离每个测试用例的临时目录序号。
static SEQ: AtomicU64 = AtomicU64::new(0);

/// 创建独立临时测试目录。
fn temp_dir(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!(
        "zaiji-pet-archive-{tag}-{}-{}",
        std::process::id(),
        SEQ.fetch_add(1, Ordering::Relaxed)
    ));
    fs::create_dir_all(&dir).unwrap();
    dir
}

/// 按给定条目列表生成测试 ZIP 归档（entries 为 (路径, 内容, 可选 unix_mode)）。
fn write_test_zip(path: &Path, entries: &[(&str, &[u8], Option<u32>)]) {
    let file = File::create(path).unwrap();
    let mut writer = ZipWriter::new(file);
    for (name, data, unix_mode) in entries {
        let mut options =
            SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
        if let Some(mode) = unix_mode {
            options = options.unix_permissions(*mode);
        }
        writer.start_file(*name, options).unwrap();
        writer.write_all(data).unwrap();
    }
    writer.finish().unwrap();
}

#[test]
fn validates_sha256_and_entry_paths() {
    let upper = "A".repeat(64);
    assert_eq!(normalize_sha256(&upper).unwrap(), "a".repeat(64));
    assert!(normalize_sha256("abc").is_err());
    assert!(normalize_sha256(&"g".repeat(64)).is_err());

    assert!(validate_entry_path("ootengu.glb", false).is_ok());
    assert!(validate_entry_path("backdrop/moon.png", false).is_ok());
    for bad in [
        "../evil.glb",
        "/etc/passwd.json",
        "a\\b.png",
        "C:/evil.glb",
        "shell.exe",
        "index.html",
    ] {
        assert!(validate_entry_path(bad, false).is_err(), "应拒绝：{bad}");
    }
}

#[test]
fn extracts_valid_zip_and_computes_file_sha256() {
    let dir = temp_dir("ok");
    let zip_path = dir.join("model.zip");
    let dest = dir.join("out");
    write_test_zip(
        &zip_path,
        &[
            ("ootengu.glb", b"glTF-binary-payload", None),
            ("backdrop/moon.png", b"PNG-data", None),
        ],
    );
    let digest = sha256_file(&zip_path).unwrap();
    assert_eq!(digest.len(), 64);

    let bytes = extract_zip_safe(&zip_path, &dest, None).unwrap();
    assert_eq!(
        bytes,
        (b"glTF-binary-payload".len() + b"PNG-data".len()) as u64
    );
    assert!(dest.join("ootengu.glb").is_file());
    assert!(dest.join("backdrop/moon.png").is_file());
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn blocks_zip_slip_symlink_bad_extension_and_zip_bomb() {
    let dir = temp_dir("sec");

    // Zip Slip 路径穿越必须拒绝，且不能在目标目录外写出任何文件。
    let slip_zip = dir.join("slip.zip");
    write_test_zip(&slip_zip, &[("../escaped.glb", b"bad", None)]);
    assert!(extract_zip_safe(&slip_zip, &dir.join("out-slip"), None).is_err());
    assert!(!dir.join("escaped.glb").exists());

    // 真实符号链接条目（add_symlink 写入 S_IFLNK）必须拒绝。
    let symlink_zip = dir.join("sym.zip");
    {
        let file = File::create(&symlink_zip).unwrap();
        let mut writer = ZipWriter::new(file);
        writer
            .add_symlink("link.glb", "/etc/passwd", SimpleFileOptions::default())
            .unwrap();
        writer.finish().unwrap();
    }
    assert!(extract_zip_safe(&symlink_zip, &dir.join("out-sym"), None).is_err());

    // 白名单外扩展名必须拒绝。
    let exe_zip = dir.join("exe.zip");
    write_test_zip(&exe_zip, &[("payload.exe", b"MZ", None)]);
    assert!(extract_zip_safe(&exe_zip, &dir.join("out-exe"), None).is_err());

    // 超过解压体积上限（模拟解压炸弹）必须中止并报错。
    let bomb_zip = dir.join("bomb.zip");
    let big = vec![b'A'; 4096];
    write_test_zip(&bomb_zip, &[("ootengu.glb", &big, None)]);
    assert!(extract_zip_safe(&bomb_zip, &dir.join("out-bomb"), Some(512)).is_err());

    let _ = fs::remove_dir_all(&dir);
}
