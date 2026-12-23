// 验证模型下载 HTTPS/SSRF 拦截、并发下载状态守卫与断点续传记录读写。
use super::{PartMeta, PetDownloadState, read_part_meta, validate_download_url, write_part_meta};
use std::{
    fs,
    sync::atomic::{AtomicU64, Ordering},
};

// 测试临时文件序号。
static SEQ: AtomicU64 = AtomicU64::new(0);

#[test]
fn allows_public_https_and_blocks_http_or_private_hosts() {
    for good in [
        "https://github.com/owner/repo/releases/download/v1/ootengu.zip",
        "https://cdn.jsdelivr.net/gh/owner/repo@main/ootengu.zip",
    ] {
        assert!(
            validate_download_url(good).is_ok(),
            "应放行公网 HTTPS：{good}"
        );
    }
    for bad in [
        "http://github.com/owner/repo/ootengu.zip",
        "file:///C:/Windows/win.ini",
        "https://localhost/ootengu.zip",
        "https://sub.localhost/ootengu.zip",
        "https://127.0.0.1/ootengu.zip",
        "https://10.0.0.8/ootengu.zip",
        "https://172.16.1.1/ootengu.zip",
        "https://192.168.1.1/ootengu.zip",
        "https://169.254.169.254/latest/meta-data/",
        "https://[::1]/ootengu.zip",
        "https://[::ffff:127.0.0.1]/ootengu.zip",
        "https://user:pass@github.com/ootengu.zip",
    ] {
        assert!(validate_download_url(bad).is_err(), "应拦截非法地址：{bad}");
    }
}

#[test]
fn download_state_prevents_duplicate_and_supports_cancel_and_drop() {
    let state = PetDownloadState::default();
    let guard = state.try_begin("ootengu").unwrap();
    assert!(state.is_active("ootengu").unwrap());
    assert!(state.try_begin("ootengu").is_err());
    assert!(!guard.is_cancelled());

    assert!(state.cancel("ootengu").unwrap());
    assert!(guard.is_cancelled());
    assert!(!state.cancel("shiranui").unwrap());

    drop(guard);
    assert!(!state.is_active("ootengu").unwrap());
    assert!(state.try_begin("ootengu").is_ok());
}

#[test]
fn persists_and_reads_part_meta_for_resume_matching() {
    let path = std::env::temp_dir().join(format!(
        "zaiji-part-meta-{}-{}.json",
        std::process::id(),
        SEQ.fetch_add(1, Ordering::Relaxed)
    ));
    let expected = PartMeta {
        url: "https://github.com/a/b.zip".into(),
        sha256: "b".repeat(64),
    };
    write_part_meta(&path, &expected).unwrap();
    assert_eq!(read_part_meta(&path), Some(expected));
    let _ = fs::remove_file(&path);
}
