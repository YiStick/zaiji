// 离线验证头像域名白名单、魔数校验、SHA-256 原子缓存复用及失败降级，不访问公网。
use super::*;
use std::sync::atomic::{AtomicU64, Ordering};

// 测试隔离目录序号，避免并行测试冲突。
static TEST_DIR_SEQ: AtomicU64 = AtomicU64::new(0);

// 创建独立的临时缓存目录。
fn temp_cache_dir() -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!(
        "zaiji-avatar-cache-{}-{}",
        std::process::id(),
        TEST_DIR_SEQ.fetch_add(1, Ordering::Relaxed)
    ));
    fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
fn allows_bundled_assets_and_rejects_untrusted_urls() {
    assert!(is_safe_bundled_asset_path("/assets/roles/10.png"));
    assert!(is_safe_bundled_asset_path("/assets/shikigami/200.webp"));
    assert!(!is_safe_bundled_asset_path("/assets/../secret.png"));
    assert!(!is_safe_bundled_asset_path("/assets/roles/10.svg"));
    assert!(!is_safe_bundled_asset_path("https://evil.example/a.png"));

    assert!(
        parse_trusted_netease_avatar_url("http://onmyoji.fp.ps.netease.com/file/abc123").is_some()
    );
    assert!(
        parse_trusted_netease_avatar_url("https://onmyoji.fp.ps.netease.com/file/abc123").is_some()
    );
    for bad in [
        "https://evil.example/file/abc123",
        "http://onmyoji.fp.ps.netease.com.evil.com/file/abc",
        "http://onmyoji.fp.ps.netease.com:8080/file/abc",
        "http://user@onmyoji.fp.ps.netease.com/file/abc",
        "http://onmyoji.fp.ps.netease.com/other/abc",
        "http://onmyoji.fp.ps.netease.com/file/../secret",
        "file:///C:/Windows/win.ini",
        "javascript:alert(1)",
    ] {
        assert!(
            parse_trusted_netease_avatar_url(bad).is_none(),
            "非法地址必须被拒绝：{bad}"
        );
    }
}

#[test]
fn detects_bitmap_magic_and_rejects_html_or_svg() {
    assert_eq!(
        detect_image_extension(b"\x89PNG\r\n\x1a\n\x00\x00"),
        Some("png")
    );
    assert_eq!(
        detect_image_extension(&[0xFF, 0xD8, 0xFF, 0xE0]),
        Some("jpg")
    );
    assert_eq!(
        detect_image_extension(b"RIFF\x24\x00\x00\x00WEBPVP8 "),
        Some("webp")
    );
    assert_eq!(
        detect_image_extension(b"<html><body>404</body></html>"),
        None
    );
    assert_eq!(
        detect_image_extension(b"<svg xmlns='http://www.w3.org/2000/svg'/>"),
        None
    );
    assert_eq!(detect_image_extension(b""), None);
}

#[test]
fn caches_valid_avatar_atomically_and_reuses_without_refetch() {
    // dir 模拟本机 app_local_data_dir/avatars；png_bytes 为合法 PNG 头。
    let dir = temp_cache_dir();
    let url = "http://onmyoji.fp.ps.netease.com/file/samplehash01";
    let png_bytes = b"\x89PNG\r\n\x1a\nfake-png-payload".to_vec();
    let mut fetch_calls = 0usize;

    let first = resolve_avatar_url_with_fetcher(Some(url), Some(&dir), |_| {
        fetch_calls += 1;
        Ok(png_bytes.clone())
    })
    .expect("合法头像应成功落盘");
    assert_eq!(fetch_calls, 1);
    assert!(first.starts_with(AVATAR_PROTOCOL_PREFIX));
    assert!(first.ends_with(".png"));

    // 同一资源改为 https 再次解析，必须命中同一缓存且不再触发下载。
    let second = resolve_avatar_url_with_fetcher(
        Some("https://onmyoji.fp.ps.netease.com/file/samplehash01"),
        Some(&dir),
        |_| {
            fetch_calls += 1;
            Err("不应重复请求网络".into())
        },
    );
    assert_eq!(second.as_deref(), Some(first.as_str()));
    assert_eq!(fetch_calls, 1);

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn degrades_gracefully_on_fetch_error_oversize_or_invalid_format() {
    let dir = temp_cache_dir();
    let url = "http://onmyoji.fp.ps.netease.com/file/badpayload01";

    // 网络失败降级为 None，不中断读号流程。
    assert_eq!(
        resolve_avatar_url_with_fetcher(Some(url), Some(&dir), |_| Err("timeout".into())),
        None
    );
    // 非位图响应（如 HTML 错误页）必须拒绝落盘。
    assert_eq!(
        resolve_avatar_url_with_fetcher(
            Some(url),
            Some(&dir),
            |_| Ok(b"<html>err</html>".to_vec())
        ),
        None
    );
    // 超过 2 MiB 上限的响应必须拒绝。
    let mut huge = b"\x89PNG\r\n\x1a\n".to_vec();
    huge.resize(MAX_AVATAR_BYTES + 1, 0);
    assert_eq!(
        resolve_avatar_url_with_fetcher(Some(url), Some(&dir), |_| Ok(huge)),
        None
    );
    // 内置 /assets/ 路径直接放行，不触发网络下载。
    assert_eq!(
        resolve_avatar_url_with_fetcher(Some("/assets/roles/10.png"), None, |_| {
            panic!("内置路径不应下载")
        }),
        Some("/assets/roles/10.png".into())
    );
    // 非白名单外链直接丢弃。
    assert_eq!(
        resolve_avatar_url_with_fetcher(Some("https://evil.example/a.png"), Some(&dir), |_| {
            panic!("非白名单外链不应下载")
        }),
        None
    );

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn live_reader_rewrites_cached_avatar_and_drops_untrusted_url() {
    // 端到端检验 read_result_with_avatar_dir 的白名单缓存重写与非法外链过滤。
    let cache_dir = temp_cache_dir();
    let result_file = cache_dir.join("result-123.json");
    let raw_url = "http://onmyoji.fp.ps.netease.com/file/cachedavatar01";
    let hash = cache_key_hex(&parse_trusted_netease_avatar_url(raw_url).unwrap());
    fs::write(cache_dir.join(format!("{hash}.png")), b"\x89PNG\r\n\x1a\n").unwrap();

    let data = serde_json::json!({
        "pid": 123, "ok": true,
        "player": {"name": "缓存号", "avatar_url": raw_url, "avatar_frame_id": 101, "avatar_frame_item_id": 0}
    });
    fs::write(&result_file, data.to_string()).unwrap();
    let cached = serde_json::to_value(
        crate::live_reader::read_result_with_avatar_dir(123, &result_file, None, Some(&cache_dir))
            .unwrap(),
    )
    .unwrap();
    assert_eq!(
        cached["avatar_url"],
        format!("{AVATAR_PROTOCOL_PREFIX}{hash}.png")
    );
    assert_eq!(cached["avatar_frame_id"], 101);
    assert!(cached.get("avatar_frame_item_id").is_none());

    let untrusted = serde_json::json!({
        "pid": 123, "ok": true,
        "player": {"name": "外链号", "avatar_url": "https://evil.example/x.png", "avatar_frame_id": 0}
    });
    fs::write(&result_file, untrusted.to_string()).unwrap();
    let dropped = serde_json::to_value(
        crate::live_reader::read_result_with_avatar_dir(123, &result_file, None, Some(&cache_dir))
            .unwrap(),
    )
    .unwrap();
    assert!(dropped.get("avatar_url").is_none());
    assert!(dropped.get("avatar_frame_id").is_none());

    let _ = fs::remove_dir_all(&cache_dir);
}
