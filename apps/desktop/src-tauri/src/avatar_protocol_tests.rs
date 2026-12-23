// 验证 avatar:// 协议的 SHA-256 文件名白名单、MIME 映射与目录穿越防护。
use super::{parse_avatar_filename, resolve_avatar_file};
use std::{
    fs,
    sync::atomic::{AtomicU64, Ordering},
};

// 并发单元测试目录序号，避免临时路径冲突。
static SEQ: AtomicU64 = AtomicU64::new(0);

#[test]
fn resolves_valid_sha256_avatars_and_blocks_traversal() {
    // root 为隔离的头像缓存根目录；hash 为 64 位小写十六进制文件名。
    let root = std::env::temp_dir().join(format!(
        "zaiji-avatar-proto-{}-{}",
        std::process::id(),
        SEQ.fetch_add(1, Ordering::Relaxed)
    ));
    fs::create_dir_all(&root).unwrap();
    let hash = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    fs::write(root.join(format!("{hash}.png")), b"\x89PNG").unwrap();
    fs::write(root.join(format!("{hash}.jpg")), b"\xFF\xD8\xFF").unwrap();
    fs::write(root.join(format!("{hash}.webp")), b"RIFF0000WEBP").unwrap();
    fs::write(root.join("evil.svg"), b"<svg/>").unwrap();

    let (png_path, png_mime) = resolve_avatar_file(&root, &format!("/{hash}.png")).unwrap();
    assert!(png_path.is_file());
    assert_eq!(png_mime, "image/png");
    assert_eq!(
        parse_avatar_filename(&format!("/{hash}.jpg")),
        Some((format!("{hash}.jpg").as_str(), "image/jpeg"))
    );
    assert_eq!(
        parse_avatar_filename(&format!("/{hash}.webp")),
        Some((format!("{hash}.webp").as_str(), "image/webp"))
    );

    // 拦截路径穿越、子目录、大小写不符、短哈希、编码片段及非白名单扩展名。
    let upper = hash.to_ascii_uppercase();
    for bad in [
        format!("/../{hash}.png"),
        format!("/sub/{hash}.png"),
        format!("/{hash}.svg"),
        format!("/{hash}.jpeg"),
        format!("/{hash}.html"),
        format!("/{upper}.png"),
        "/short.png".into(),
        format!("/%2e%2e/{hash}.png"),
        format!("/{hash}\\..\\a.png"),
        "/evil.svg".into(),
    ] {
        assert!(
            resolve_avatar_file(&root, &bad).is_err(),
            "非法头像路径不应放行：{bad}"
        );
    }

    let _ = fs::remove_dir_all(&root);
}
