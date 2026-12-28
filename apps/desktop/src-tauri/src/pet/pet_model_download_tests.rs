// 验证模型下载 HTTPS/SSRF（含双栈 TUN Fake-IPv6、尾点域名与非 443 端口）拦截、并发状态守卫与断点续传记录读写。
use super::{
    PartMeta, PetDownloadState, filter_safe_dns_addrs, is_forbidden_dns_ip,
    is_official_github_download_host, read_part_meta, validate_download_url, write_part_meta,
};
use std::{
    fs,
    net::SocketAddr,
    sync::atomic::{AtomicU64, Ordering},
};

static SEQ: AtomicU64 = AtomicU64::new(0);

#[test]
fn allows_public_https_and_dual_stack_fake_ip_while_blocking_ula_trailing_dot_and_non_443() {
    for good in [
        "https://github.com/owner/repo/releases/download/v1/ootengu.zip",
        "https://github.com./owner/repo/releases/download/v1/ootengu.zip",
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
        "https://localhost./ootengu.zip",
        "https://sub.localhost./ootengu.zip",
        "https://nas.local./ootengu.zip",
        "https://svc.internal./ootengu.zip",
        "https://intranet/ootengu.zip",
        "https://github.com:8443/owner/repo/ootengu.zip",
        "https://127.0.0.1/ootengu.zip",
        "https://10.0.0.8/ootengu.zip",
        "https://172.16.1.1/ootengu.zip",
        "https://192.168.1.1/ootengu.zip",
        "https://198.18.0.42/ootengu.zip",
        "https://169.254.169.254/latest/meta-data/",
        "https://[::1]/ootengu.zip",
        "https://[::ffff:127.0.0.1]/ootengu.zip",
        "https://[64:ff9b:1::127.0.0.1]/ootengu.zip",
        "https://user:pass@github.com/ootengu.zip",
    ] {
        assert!(validate_download_url(bad).is_err(), "应拦截非法地址：{bad}");
    }

    let dual = vec![
        "198.18.0.42:0".parse().unwrap(),
        "[fc00::42]:0".parse().unwrap(),
    ];
    assert_eq!(
        filter_safe_dns_addrs(dual, false).unwrap(),
        vec!["198.18.0.42:0".parse::<SocketAddr>().unwrap()]
    );
    assert!(filter_safe_dns_addrs(vec!["[fc00::42]:443".parse().unwrap()], false).is_err());
    assert!(
        filter_safe_dns_addrs(
            vec![
                "198.18.0.42:443".parse().unwrap(),
                "[fd00::1]:443".parse().unwrap()
            ],
            false
        )
        .is_err()
    );
    assert!(!is_forbidden_dns_ip(
        "64:ff9b::140.82.112.4".parse().unwrap()
    ));
    assert!(is_forbidden_dns_ip("64:ff9b::127.0.0.1".parse().unwrap()));

    for gh in [
        "github.com",
        "codeload.github.com",
        "raw.githubusercontent.com",
        "objects.githubusercontent.com",
        "release-assets.githubusercontent.com",
        "github-releases.githubusercontent.com",
    ] {
        assert!(is_official_github_download_host(gh));
    }
    for non_gh in [
        "evil-githubusercontent.com",
        "127.0.0.1.nip.io",
        "intranet.corp.example",
    ] {
        assert!(!is_official_github_download_host(non_gh));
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

    // 存量下载进行中允许清理非活跃暂存且快照精确保留活跃 ID；清理期间阻断二次清理、新下载与迁移。
    let active_dl = state.try_begin("shiranui").unwrap();
    let (clean_guard, active_set) = state.try_begin_staging_clean().unwrap();
    assert!(active_set.contains("shiranui"));
    assert!(state.try_begin_staging_clean().is_err());
    assert!(state.try_begin("ootengu").is_err());
    assert!(state.try_begin_migration().is_err());
    drop(clean_guard);
    drop(active_dl);

    // 目录迁移或开发素材导入期间严禁启动暂存清理，释放后立即恢复。
    let mig_guard = state.try_begin_migration().unwrap();
    assert!(state.try_begin_staging_clean().is_err());
    drop(mig_guard);
    assert!(state.try_begin_staging_clean().is_ok());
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
