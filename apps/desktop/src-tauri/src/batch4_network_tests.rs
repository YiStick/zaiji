//! 批次 4 桌面端 Tauri 安全加固回归单测（二）：企业正向代理域名提取、OneDrive 云文件重解析点白名单与 Nominatim 地名检索。

use crate::{
    location_geocode::{GeocodedPlace, build_nominatim_query_url, parse_nominatim_response},
    pet_model_protocol::resolve_model_file,
    pet_model_store::read_installed_in,
    pet_proxy_hosts::extract_proxy_hosts_from_spec,
    protocol_utils::is_cloud_reparse_tag,
};
use std::{
    fs,
    path::PathBuf,
    sync::atomic::{AtomicU64, Ordering},
};
use zaiji_multi_launch::storage::safe_remove::safe_remove_tree;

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
    let _ = safe_remove_tree(&root, &std::env::temp_dir());
}
