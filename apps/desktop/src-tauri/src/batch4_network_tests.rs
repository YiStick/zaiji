//! 批次 4 桌面端 Tauri 安全加固回归单测（二）：企业正向代理域名提取、OneDrive 云文件重解析点白名单与 Nominatim 地名检索。

use crate::{
    location_geocode::{
        GeocodedPlace, build_nominatim_query_url, parse_nominatim_response, reserve_geocode_delay,
    },
    memory_probe::{
        ImageFileId, query_main_module_base_on_handle, resolve_image_file_id,
        same_process_identity, strip_nt_or_verbatim_prefix,
    },
    pet_model_protocol::resolve_model_file,
    pet_model_store::read_installed_in,
    pet_proxy_hosts::{
        current_proxy_fingerprint, extract_proxy_hosts_from_spec, spec_applies_to_https,
    },
    protocol_utils::is_cloud_reparse_tag,
};
use std::{
    fs,
    path::PathBuf,
    sync::atomic::{AtomicU64, Ordering},
    time::{Duration, Instant},
};
use windows_sys::Win32::{
    System::Diagnostics::Debug::ReadProcessMemory, System::Threading::GetCurrentProcess,
};
use zaiji_multi_launch::{AccountProcess, storage::safe_remove::safe_remove_tree};

static NET_CASE_SEQ: AtomicU64 = AtomicU64::new(1);

fn temp_case_dir(tag: &str) -> PathBuf {
    let id = NET_CASE_SEQ.fetch_add(1, Ordering::Relaxed);
    let dir = std::env::temp_dir().join(format!("zaiji-b4-net-{tag}-{}-{id}", std::process::id()));
    fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
fn proxy_hosts_onedrive_reparse_and_nominatim_geocode_helpers_work() {
    assert!(is_cloud_reparse_tag(0x8000_001A));
    assert!(is_cloud_reparse_tag(0x8000_0021));
    assert!(is_cloud_reparse_tag(0x9000_301A));
    assert!(!is_cloud_reparse_tag(0xA000_0003));

    let spec = "http=proxy1.corp.cn:8080;https=https://Proxy2.Corp.cn:8443;http://localhost:7890;http://127.0.0.1:7890";
    assert_eq!(
        extract_proxy_hosts_from_spec(spec),
        vec!["proxy1.corp.cn".to_string(), "proxy2.corp.cn".to_string()]
    );

    let root = temp_case_dir("reparse-pet");
    let real_model = root.join("real");
    let junc_model = root.join("ootengu");
    fs::create_dir_all(&real_model).unwrap();
    fs::write(real_model.join("ootengu.glb"), b"glTF").unwrap();
    junction::create(&real_model, &junc_model).unwrap();
    assert!(resolve_model_file(&root, "/ootengu/ootengu.glb").is_err());
    assert!(read_installed_in(&root).unwrap().is_empty());
    let _ = junction::delete(&junc_model);

    assert!(build_nominatim_query_url("   ").unwrap().is_none());
    assert!(build_nominatim_query_url("北京\n故宫").is_err());
    let (_, url) = build_nominatim_query_url("京都").unwrap().unwrap();
    assert_eq!(url.host_str(), Some("nominatim.openstreetmap.org"));
    let sample = r#"[{"lat":"35.0116","lon":"135.7681","display_name":"京都市, 京都府, 日本"}]"#;
    let expected = GeocodedPlace {
        name: "京都市".into(),
        lat: 35.0116,
        lng: 135.7681,
    };
    assert_eq!(
        parse_nominatim_response(sample.as_bytes(), "京都").unwrap(),
        Some(expected)
    );
    assert_eq!(parse_nominatim_response(b"[]", "京都").unwrap(), None);
    assert_eq!(
        parse_nominatim_response(br#"[{"lat":"999","lon":"0"}]"#, "京都").unwrap(),
        None
    );

    // M-10: 预约限流在 <= 1000ms 时正常排队，> 1000ms（含并发第 3 请求）立即拒绝且不推进限速水位。
    let t0 = Instant::now();
    let mut slot = None;
    assert_eq!(
        reserve_geocode_delay(&mut slot, t0).unwrap(),
        Duration::ZERO
    );
    assert_eq!(
        reserve_geocode_delay(&mut slot, t0 + Duration::from_millis(600)).unwrap(),
        Duration::from_millis(400)
    );
    let saved_slot = slot;
    assert!(reserve_geocode_delay(&mut slot, t0 + Duration::from_millis(600)).is_err());
    assert_eq!(slot, saved_slot);

    // M-02 / M-03 / M-09: 代理分协议匹配、尾点剥离、动态指纹、多字节 UTF-8 路径、哨兵/exFAT 回退与同句柄 MZ 读取。
    assert!(!spec_applies_to_https(""));
    assert!(!spec_applies_to_https("http=127.0.0.1:8080"));
    assert!(spec_applies_to_https("127.0.0.1:7890"));
    assert!(spec_applies_to_https(
        "http=127.0.0.1:8080;https=127.0.0.1:8443"
    ));
    assert!(spec_applies_to_https("socks5=127.0.0.1:1080"));
    assert!(spec_applies_to_https("all=127.0.0.1:7890"));
    assert_eq!(
        extract_proxy_hosts_from_spec("https=Proxy.Corp.cn.:8443"),
        vec!["proxy.corp.cn".to_string()]
    );
    assert!(current_proxy_fingerprint().contains("wininet:"));

    assert_eq!(
        strip_nt_or_verbatim_prefix(r"\??\UNC\a阴阳\share/Onmyoji/bin/onmyoji.exe"),
        r"\\a阴阳\share\Onmyoji\bin\onmyoji.exe"
    );
    assert_eq!(
        strip_nt_or_verbatim_prefix(r"\\a阴阳\share\game_a.exe"),
        r"\\a阴阳\share\game_a.exe"
    );
    assert_eq!(
        strip_nt_or_verbatim_prefix("阴阳师/bin/onmyoji.exe"),
        r"阴阳师\bin\onmyoji.exe"
    );
    assert_eq!(
        resolve_image_file_id(Some((9, [0xFF; 16])), 77, 0, 42),
        Some(ImageFileId::V64(77, 42))
    );
    assert_eq!(resolve_image_file_id(Some((9, [0; 16])), 77, 0, 0), None);
    assert_eq!(resolve_image_file_id(None, 77, u32::MAX, u32::MAX), None);

    let file_a = root.join("game_a.exe");
    let file_b = root.join("game_b.exe");
    fs::write(&file_a, b"MZ_A").unwrap();
    fs::write(&file_b, b"MZ_B").unwrap();
    let exp_proc = AccountProcess {
        window_id: "w".into(),
        pid: 1,
        created: 777,
        image: file_a.to_string_lossy().into_owned(),
    };
    let nt_prefixed = format!(r"\??\{}", file_a.display());
    assert!(same_process_identity(777, &nt_prefixed, &exp_proc));
    assert!(!same_process_identity(
        777,
        &file_b.to_string_lossy(),
        &exp_proc
    ));

    // SAFETY: `GetCurrentProcess()` 为当前单测进程伪句柄，在同一句柄上只读验证主模块首 2 字节确为 `MZ`。
    unsafe {
        let self_handle = GetCurrentProcess();
        let base = query_main_module_base_on_handle(self_handle).unwrap();
        let (mut mz, mut read) = ([0_u8; 2], 0_usize);
        let ok = ReadProcessMemory(self_handle, base, mz.as_mut_ptr().cast(), 2, &mut read);
        assert!(ok != 0 && read == 2 && &mz == b"MZ");
    }
    let _ = safe_remove_tree(&root, &std::env::temp_dir());
}
