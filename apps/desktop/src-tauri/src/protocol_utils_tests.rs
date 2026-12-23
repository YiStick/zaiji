// 验证受限只读自定义协议的 CORS 白名单、响应头构造与 NTFS 重解析点检测。
use super::{
    allowed_origin, build_response, is_cloud_reparse_tag, is_forbidden_ancestor_reparse,
    is_symlink_or_reparse,
};
use std::{
    fs,
    path::PathBuf,
    sync::atomic::{AtomicU64, Ordering},
};
use tauri::http::{Request, StatusCode, header};

// 测试临时目录自增序号，确保并发测试目录互不冲突。
static TEMP_SEQ: AtomicU64 = AtomicU64::new(0);

/// 管理受控临时目录，离开作用域自动清理联接点与目录。
struct TempDir(PathBuf);

impl TempDir {
    fn new(prefix: &str) -> Self {
        let seq = TEMP_SEQ.fetch_add(1, Ordering::Relaxed);
        let dir = std::env::temp_dir().join(format!("zaiji-{prefix}-{}-{seq}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        Self(dir)
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[test]
fn allowed_origin_echoes_trusted_origins_and_falls_back_for_untrusted() {
    for trusted in [
        "http://tauri.localhost",
        "https://tauri.localhost",
        "tauri://localhost",
        "http://localhost:1420",
        "http://127.0.0.1:5173",
    ] {
        let req = Request::builder()
            .uri("petmodel://localhost/a.glb")
            .header(header::ORIGIN, trusted)
            .body(Vec::new())
            .unwrap();
        assert_eq!(allowed_origin(&req), trusted);
    }

    // 缺失 Origin、跨站域名或前缀伪装域名必须统一回退到默认受信任源。
    let without_origin = Request::builder()
        .uri("petmodel://localhost/a.glb")
        .body(Vec::new())
        .unwrap();
    assert_eq!(allowed_origin(&without_origin), "http://tauri.localhost");

    for untrusted in [
        "https://evil.example.com",
        "http://localhost.evil.com:1420",
        "http://127.0.0.1.evil.com:80",
        "https://localhost:1420",
        "null",
    ] {
        let req = Request::builder()
            .uri("petmodel://localhost/a.glb")
            .header(header::ORIGIN, untrusted)
            .body(Vec::new())
            .unwrap();
        assert_eq!(allowed_origin(&req), "http://tauri.localhost");
    }

    // 非 UTF-8 Origin 头字节应静默回退默认源，不发生 panic。
    let invalid_utf8 = Request::builder()
        .uri("petmodel://localhost/a.glb")
        .header(
            header::ORIGIN,
            header::HeaderValue::from_bytes(&[0xff, 0xfe]).unwrap(),
        )
        .body(Vec::new())
        .unwrap();
    assert_eq!(allowed_origin(&invalid_utf8), "http://tauri.localhost");
}

#[test]
fn build_response_sets_security_headers_and_handles_invalid_header_values() {
    let resp = build_response(
        StatusCode::OK,
        "http://tauri.localhost",
        "model/gltf-binary",
        "public, max-age=3600",
        b"glb-bytes".to_vec(),
    );
    assert_eq!(resp.status(), StatusCode::OK);
    assert_eq!(
        resp.headers().get(header::CONTENT_TYPE).unwrap(),
        "model/gltf-binary"
    );
    assert_eq!(
        resp.headers().get(header::X_CONTENT_TYPE_OPTIONS).unwrap(),
        "nosniff"
    );
    assert_eq!(
        resp.headers()
            .get(header::ACCESS_CONTROL_ALLOW_ORIGIN)
            .unwrap(),
        "http://tauri.localhost"
    );
    assert_eq!(
        resp.headers()
            .get(header::ACCESS_CONTROL_ALLOW_METHODS)
            .unwrap(),
        "GET, HEAD, OPTIONS"
    );
    assert_eq!(
        resp.headers().get(header::CACHE_CONTROL).unwrap(),
        "public, max-age=3600"
    );
    assert_eq!(resp.body(), b"glb-bytes");

    // 含有非法换行的响应头值应安全回退空响应而不是 panic。
    let fallback = build_response(
        StatusCode::OK,
        "bad\r\norigin",
        "text/plain",
        "no-cache",
        b"ignored".to_vec(),
    );
    assert!(fallback.body().is_empty());
}

#[test]
fn detects_regular_files_and_windows_directory_junction_reparse_points() {
    let root = TempDir::new("protocol-reparse");
    let target_dir = root.0.join("target");
    let link_dir = root.0.join("link");
    let regular_file = target_dir.join("model.bin");
    fs::create_dir_all(&target_dir).unwrap();
    fs::write(&regular_file, b"ok").unwrap();

    assert!(!is_symlink_or_reparse(
        &fs::symlink_metadata(&regular_file).unwrap()
    ));
    assert!(!is_symlink_or_reparse(
        &fs::symlink_metadata(&target_dir).unwrap()
    ));

    // Windows 目录联接点（NTFS reparse point）必须被识别以防止路径逃逸。
    junction::create(&target_dir, &link_dir).unwrap();
    let link_meta = fs::symlink_metadata(&link_dir).unwrap();
    assert!(is_symlink_or_reparse(&link_meta));
    assert!(is_forbidden_ancestor_reparse(&link_dir, &link_meta));
    assert!(!is_forbidden_ancestor_reparse(
        &target_dir,
        &fs::symlink_metadata(&target_dir).unwrap()
    ));
    // 云按需目录标签放行，符号链接与目录联接标签严格拒绝。
    assert!(is_cloud_reparse_tag(0x9000_001A));
    assert!(is_cloud_reparse_tag(0x9000_301A));
    assert!(is_cloud_reparse_tag(0x8000_001A));
    assert!(!is_cloud_reparse_tag(0xA000_0003));
    assert!(!is_cloud_reparse_tag(0xA000_000C));
    let _ = junction::delete(&link_dir);
}
