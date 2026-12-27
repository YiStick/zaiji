// validate.rs 的双客户端可执行名白名单、DLL 大小写后缀与 64 位哈希摘要校验单测。
use super::{match_allowed_stem, AllowedTargetKind, MAX_AGENT_DLL_BYTES};

#[test]
fn matches_case_insensitive_dll_extension_and_64_hex_digest() {
    let valid = format!("zaiji_live_agent_v1-{}.DLL", "a1".repeat(32));
    assert_eq!(match_allowed_stem(&valid), Some("zaiji_live_agent_v1"));
    let upper = format!("ZAIJI_LOCATION_AGENT_V1-{}.dll", "F0".repeat(32));
    assert_eq!(match_allowed_stem(&upper), Some("zaiji_location_agent_v1"));
    assert_eq!(match_allowed_stem("zaiji_live_agent_v1-short.dll"), None);
    assert_eq!(
        match_allowed_stem(&format!("zaiji_live_agent_v1-{}.dll", "zz".repeat(32))),
        None
    );
    assert_eq!(match_allowed_stem("evil.dll"), None);
    assert_eq!(MAX_AGENT_DLL_BYTES, 16 * 1024 * 1024);
}

#[test]
fn accepts_both_onmyoji_and_onmyoji_future_executables_while_rejecting_others() {
    let prod = AllowedTargetKind::ProductionGame;
    assert!(prod.matches_exe_name("onmyoji.exe"));
    assert!(prod.matches_exe_name("Onmyoji.EXE"));
    assert!(prod.matches_exe_name("onmyoji_future.exe"));
    assert!(prod.matches_exe_name("ONMYOJI_FUTURE.EXE"));
    assert!(!prod.matches_exe_name("zaiji-live-mock.exe"));
    assert!(!prod.matches_exe_name("Launch.exe"));
    assert!(!prod.matches_exe_name("notepad.exe"));

    #[cfg(feature = "mock-test")]
    {
        let mock = AllowedTargetKind::MockTest;
        assert!(mock.matches_exe_name("zaiji-live-mock.exe"));
        assert!(!mock.matches_exe_name("onmyoji.exe"));
        assert!(!mock.matches_exe_name("onmyoji_future.exe"));
    }
}
