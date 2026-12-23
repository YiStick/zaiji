// 验证开机自启命令行格式化、路径规范化比对及隔离注册表键读写删除全流程。
use super::{command_matches_executable, format_run_command};
use crate::autostart_registry::{read_hkcu_string, write_hkcu_string};
use std::path::Path;
use windows_sys::Win32::System::Registry::{HKEY_CURRENT_USER, RegDeleteKeyW};

/// 编码 UTF-16 用于测试结束后清理独占临时注册表键。
fn to_wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain(std::iter::once(0)).collect()
}

#[test]
fn formats_and_matches_quoted_chinese_and_spaced_executable_paths() {
    let exe = Path::new(r"C:\Program Files\Zaiji\Zaiji.exe");
    let formatted = format_run_command(exe).unwrap();
    assert_eq!(formatted, r#""C:\Program Files\Zaiji\Zaiji.exe""#);
    assert!(command_matches_executable(&formatted, exe));
    assert!(command_matches_executable(
        r#""c:/program files/zaiji/zaiji.exe" --minimized"#,
        exe
    ));
    assert!(command_matches_executable(
        r#"\\?\C:\Program Files\Zaiji\Zaiji.exe"#,
        Path::new(r"C:\Program Files\Zaiji\Zaiji.exe")
    ));
    assert!(!command_matches_executable(r#""D:\Other\Zaiji.exe""#, exe));
    let cn_exe = Path::new(r"C:\测试目录\Zaiji.exe");
    assert_eq!(
        format_run_command(cn_exe).unwrap(),
        r#""C:\测试目录\Zaiji.exe""#
    );
    assert!(!command_matches_executable("", exe));
    assert!(format_run_command(Path::new("C:\\bad\"path\\app.exe")).is_err());
}

#[test]
fn roundtrips_isolated_hkcu_test_registry_value_without_touching_real_run_key() {
    let subkey = format!("Software\\ZaijiAutostartUnitTest-{}", std::process::id());
    let value_name = "崽记";
    let expected = r#""C:\Zaiji\Zaiji.exe""#;

    assert_eq!(read_hkcu_string(&subkey, value_name).unwrap(), None);
    write_hkcu_string(&subkey, value_name, Some(expected)).unwrap();
    assert_eq!(
        read_hkcu_string(&subkey, value_name).unwrap().as_deref(),
        Some(expected)
    );
    write_hkcu_string(&subkey, value_name, None).unwrap();
    assert_eq!(read_hkcu_string(&subkey, value_name).unwrap(), None);
    // 再次删除不存在的键也应幂等返回成功。
    write_hkcu_string(&subkey, value_name, None).unwrap();

    let subkey_wide = to_wide(&subkey);
    unsafe {
        RegDeleteKeyW(HKEY_CURRENT_USER, subkey_wide.as_ptr());
    }
}
