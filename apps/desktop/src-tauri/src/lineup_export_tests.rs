// 验证攻略一图流 PNG 导出的文件名清洗、Base64/PNG 魔数校验、重名递增写盘、目录配置持久化与定位安全边界。
use crate::{
    lineup_export_codec::{decode_validated_png_base64, sanitize_png_file_name},
    lineup_export_fs::{
        read_custom_export_dir, validate_export_dir, validate_reveal_png_path,
        write_custom_export_dir, write_unique_png_atomic,
    },
};
use std::{
    fs,
    path::PathBuf,
    sync::atomic::{AtomicU64, Ordering},
};

// 临时测试目录自增序号。
static SEQ: AtomicU64 = AtomicU64::new(0);

// 合法 1x1 透明 PNG 样本的 Base64 载荷（含 8 字节标准 PNG 魔数）。
const SAMPLE_PNG_BASE64: &str =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

/// 托管隔离测试临时目录，离开作用域自动清理。
struct TempDir(PathBuf);

impl TempDir {
    fn new(tag: &str) -> Self {
        let id = SEQ.fetch_add(1, Ordering::Relaxed);
        let path = std::env::temp_dir().join(format!(
            "zaiji-lineup-export-{tag}-{}-{id}",
            std::process::id()
        ));
        fs::create_dir_all(&path).unwrap();
        Self(path)
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[test]
fn sanitize_png_file_name_blocks_traversal_illegal_chars_and_reserved_names() {
    assert_eq!(sanitize_png_file_name("魂土18秒"), "魂土18秒.png");
    assert_eq!(sanitize_png_file_name("魂土18秒.PNG"), "魂土18秒.png");
    assert_eq!(
        sanitize_png_file_name("..\\..\\evil/a:b*c?d<e>f|g.png"),
        "evil_a_b_c_d_e_f_g.png"
    );
    assert_eq!(sanitize_png_file_name("   ...  "), "zaiji-lineup-guide.png");
    assert_eq!(sanitize_png_file_name("CON.png"), "lineup-CON.png");
    assert_eq!(sanitize_png_file_name("nul"), "lineup-nul.png");
    let long_name = "神".repeat(120);
    let sanitized = sanitize_png_file_name(&long_name);
    assert!(sanitized.ends_with(".png"));
    assert_eq!(sanitized.chars().count(), 84);
}

#[test]
fn decode_validated_png_base64_accepts_valid_png_and_rejects_bad_magic_or_encoding() {
    let raw = decode_validated_png_base64(SAMPLE_PNG_BASE64).unwrap();
    assert_eq!(&raw[..8], b"\x89PNG\r\n\x1a\n");

    let with_prefix =
        decode_validated_png_base64(&format!("data:image/png;base64,{SAMPLE_PNG_BASE64}")).unwrap();
    assert_eq!(with_prefix, raw);

    // 非 PNG 字节（例如纯文本 "hello" 的 Base64）必须拒绝。
    let err_magic = decode_validated_png_base64("aGVsbG8=").unwrap_err();
    assert!(err_magic.contains("不是合法的 PNG"));

    // 非法长度或非法字符必须拒绝。
    assert!(decode_validated_png_base64("abc").is_err());
    assert!(decode_validated_png_base64("@@@@").is_err());
    assert!(decode_validated_png_base64("").is_err());
}

#[test]
fn write_unique_png_atomic_increments_name_without_overwriting() {
    let dir = TempDir::new("unique");
    let png = decode_validated_png_base64(SAMPLE_PNG_BASE64).unwrap();

    let first = write_unique_png_atomic(&dir.0, "魂土-guide.png", &png).unwrap();
    let second = write_unique_png_atomic(&dir.0, "魂土-guide.png", &png).unwrap();
    let third = write_unique_png_atomic(&dir.0, "魂土-guide.png", &png).unwrap();

    assert_eq!(first.file_name().unwrap(), "魂土-guide.png");
    assert_eq!(second.file_name().unwrap(), "魂土-guide (1).png");
    assert_eq!(third.file_name().unwrap(), "魂土-guide (2).png");
    assert_eq!(fs::read(&first).unwrap(), png);
    assert_eq!(fs::read(&second).unwrap(), png);
    assert_eq!(fs::read(&third).unwrap(), png);
}

#[test]
fn custom_export_dir_config_persists_resets_and_rejects_invalid_paths() {
    let root = TempDir::new("cfg");
    let cfg_path = root.0.join("cfg").join("lineup-export-dir.json");
    let custom = root.0.join("custom-out");
    fs::create_dir_all(&custom).unwrap();

    // 初始配置文件不存在时返回 None。
    assert_eq!(read_custom_export_dir(&cfg_path).unwrap(), None);

    // 持久化自定义目录后可准确读回。
    write_custom_export_dir(&cfg_path, Some(&custom)).unwrap();
    assert_eq!(
        read_custom_export_dir(&cfg_path).unwrap(),
        Some(custom.clone())
    );

    // 重置为默认目录后读回 None。
    write_custom_export_dir(&cfg_path, None).unwrap();
    assert_eq!(read_custom_export_dir(&cfg_path).unwrap(), None);

    // 相对路径、包含 ..、ADS、混合斜杠 UNC、设备前缀、尾空格句点或指向普通文件的路径必须拒绝。
    for bad in [
        PathBuf::from("relative\\dir"),
        root.0.join("..").join("escape"),
        root.0.join("custom:ads"),
        PathBuf::from(r"/\192.168.1.1\share\out"),
        PathBuf::from(r"\\?\C:\exports"),
        PathBuf::from(format!("{}\\trailing ", root.0.display())),
        PathBuf::from(format!("{}\\CON", root.0.display())),
        PathBuf::from(format!("{}\\NUL .dir", root.0.display())),
        PathBuf::from(format!("{}\\CONOUT$", root.0.display())),
        PathBuf::from(format!("{}\\\\double", root.0.display())),
    ] {
        assert!(validate_export_dir(&bad).is_err());
    }
    let file_path = root.0.join("not-a-dir.txt");
    fs::write(&file_path, b"x").unwrap();
    assert!(validate_export_dir(&file_path).is_err());
}

#[test]
fn validate_reveal_png_path_allows_only_png_inside_allowed_dirs() {
    let allowed = TempDir::new("reveal-ok");
    let outside = TempDir::new("reveal-out");
    let png = decode_validated_png_base64(SAMPLE_PNG_BASE64).unwrap();
    let saved = write_unique_png_atomic(&allowed.0, "guide.png", &png).unwrap();
    let txt_in_allowed = allowed.0.join("note.txt");
    fs::write(&txt_in_allowed, b"hi").unwrap();
    let png_outside = write_unique_png_atomic(&outside.0, "other.png", &png).unwrap();

    let allowed_list = vec![allowed.0.clone()];
    let verified = validate_reveal_png_path(&saved, &allowed_list).unwrap();
    assert!(verified.ends_with("guide.png"));
    let dos_variant = write_unique_png_atomic(&allowed.0, "CON .v1.png", &png).unwrap();
    assert_eq!(dos_variant.file_name().unwrap(), "lineup-CON .v1.png");
    assert!(validate_reveal_png_path(&dos_variant, &allowed_list).is_ok());

    // 非 PNG、目录外文件、ADS、混合斜杠 UNC、含引号或穿越路径均必须被拦截。
    assert!(validate_reveal_png_path(&txt_in_allowed, &allowed_list).is_err());
    assert!(validate_reveal_png_path(&png_outside, &allowed_list).is_err());
    assert!(validate_reveal_png_path(&allowed.0.join("..\\guide.png"), &allowed_list).is_err());
    assert!(
        validate_reveal_png_path(
            &PathBuf::from(format!("{}:ads.png", saved.display())),
            &allowed_list
        )
        .is_err()
    );
    assert!(
        validate_reveal_png_path(&PathBuf::from(r"/\attacker\share\guide.png"), &allowed_list)
            .is_err()
    );
}
