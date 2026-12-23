//! 验证官网绘卷白名单、图像魔数、SHA-256 去重、周三 `07:00` 槽位与协议防越界。

use super::manifest::{
    BUILTIN_BANNER_ID, remove_cached_banner_in_dir, set_active_banner_in_dir,
    wednesday_0700_cst_slot,
};
use super::protocol::resolve_banner_file;
use super::sync::{
    detect_verified_image_ext, extract_banner_url_from_html, ingest_verified_banner,
    validate_official_banner_url,
};
use std::fs;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

fn temp_banners_dir(tag: &str) -> PathBuf {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let dir = std::env::temp_dir().join(format!("zaiji-banner-{tag}-{nanos}"));
    fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
fn validates_wednesday_0700_slot_and_official_domains() {
    // 1970-01-06 23:00:00 UTC === 1970-01-07 07:00:00 CST（周三早 7 点切换分界）。
    assert_eq!(wednesday_0700_cst_slot(514_799), 0);
    assert_eq!(wednesday_0700_cst_slot(514_800), 1);

    assert!(
        validate_official_banner_url("https://yys.res.netease.com/pc/gw/banner_v1.jpg").is_ok()
    );
    assert!(validate_official_banner_url("https://yys.163.com/kv.png").is_ok());
    assert!(validate_official_banner_url("http://yys.163.com/kv.png").is_err());
    assert!(validate_official_banner_url("https://evil.example/yys.163.com/kv.png").is_err());
    assert!(validate_official_banner_url("https://yys.163.com@evil.example/kv.png").is_err());

    let html =
        r#"<div style="background:url(//yys.res.netease.com/pc/index_banner_01.webp)"></div>"#;
    assert_eq!(
        extract_banner_url_from_html(html).as_deref(),
        Some("https://yys.res.netease.com/pc/index_banner_01.webp")
    );
}

#[test]
fn checks_magic_bytes_deduplicates_sha256_and_guards_protocol_paths() {
    let dir = temp_banners_dir("ingest");
    let png_bytes: Vec<u8> = vec![0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4];
    let jpg_bytes: Vec<u8> = vec![0xff, 0xd8, 0xff, 0xe0, 5, 6, 7, 8];

    assert_eq!(detect_verified_image_ext(&png_bytes).unwrap(), "png");
    assert!(detect_verified_image_ext(b"<html>not image</html>").is_err());

    let m1 = ingest_verified_banner(
        &dir,
        "https://yys.res.netease.com/kv1.png",
        &png_bytes,
        "2026-12-02",
        2970,
    )
    .unwrap();
    assert_eq!(m1.items.len(), 2); // 1 官网图 + 1 内置保底
    let first_id = m1.active_id.clone();

    // 重复相同字节流必须按 SHA-256 去重，不重复创建记录。
    let m2 = ingest_verified_banner(
        &dir,
        "https://yys.res.netease.com/kv1_mirror.png",
        &png_bytes,
        "2026-12-04",
        2970,
    )
    .unwrap();
    assert_eq!(m2.items.len(), 2);

    // 写入第二张不同绘卷后，旧绘卷处于非激活态，可安全删除；内置绘卷始终禁止删除。
    let m3 = ingest_verified_banner(
        &dir,
        "https://yys.res.netease.com/kv2.jpg",
        &jpg_bytes,
        "2026-12-09",
        2971,
    )
    .unwrap();
    assert_eq!(m3.items.len(), 3);
    assert!(remove_cached_banner_in_dir(&dir, BUILTIN_BANNER_ID).is_err());
    assert!(remove_cached_banner_in_dir(&dir, &m3.active_id).is_err());

    let file_name = m1.items[0].file_name.clone();
    assert!(resolve_banner_file(&dir, &format!("/{file_name}")).is_ok());
    assert!(resolve_banner_file(&dir, "/../manifest.json").is_err());
    assert!(resolve_banner_file(&dir, "/manifest.json").is_err());
    assert!(super::protocol::banner_content_type(std::path::Path::new("x.svg")).is_none());

    let m4 = remove_cached_banner_in_dir(&dir, &first_id).unwrap();
    assert_eq!(m4.items.len(), 2);

    let m5 = set_active_banner_in_dir(&dir, BUILTIN_BANNER_ID).unwrap();
    assert_eq!(m5.active_id, BUILTIN_BANNER_ID);

    let _ = fs::remove_dir_all(dir);
}
