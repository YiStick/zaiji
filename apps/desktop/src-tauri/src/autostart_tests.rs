// 验证开机自启计划任务 XML 生成与 Windows 实机规范化导出金样本解析（省略 <Enabled>true</Enabled>、DOMAIN\User 转换、跨作用域防篡改）。
use super::{
    build_autostart_task_xml, command_matches_executable, format_run_command,
    task_xml_is_stale_zaiji_for_user, task_xml_matches_active_autostart,
};
use crate::autostart_registry::{
    CurrentUserIdentity, current_token_user_identity, decode_windows_bytes, read_hkcu_string,
    write_hkcu_string,
};
use std::path::Path;
use windows_sys::Win32::System::Registry::{HKEY_CURRENT_USER, RegDeleteKeyW};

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
fn verifies_windows_normalized_task_xml_golden_sample_and_blocks_tampered_variants() {
    let identity =
        current_token_user_identity().expect("current process token must yield valid identity");
    assert!(identity.sid.starts_with("S-1-"));

    let exe = Path::new(r"C:\Program Files\R&D '崽记'\Zaiji\Zaiji.exe");
    let raw_xml = build_autostart_task_xml(exe, &identity.sid).unwrap();
    assert!(raw_xml.contains("<RunLevel>HighestAvailable</RunLevel>"));
    assert!(raw_xml.contains("<LogonType>InteractiveToken</LogonType>"));
    assert!(raw_xml.contains("<DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>"));
    assert!(raw_xml.contains("<StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>"));
    assert!(raw_xml.contains("<ExecutionTimeLimit>PT0S</ExecutionTimeLimit>"));
    assert!(raw_xml.contains("<Command>&quot;C:\\Program Files\\R&amp;D &apos;崽记&apos;\\Zaiji\\Zaiji.exe&quot;</Command>"));
    assert!(task_xml_matches_active_autostart(&raw_xml, exe, &identity));

    // 模拟 Windows Task Scheduler 服务实机规范化后的导出金样本：
    // 1) <Principals> 排在 <Triggers> 之前；2) 省略全部默认 <Enabled>true</Enabled>；
    // 3) <LogonTrigger><UserId> 被转换为 DOMAIN\Username。
    let normalized_login = identity
        .domain_user
        .clone()
        .unwrap_or_else(|| identity.sid.clone());
    let win_normalized_xml = format!(
        "<?xml version=\"1.0\" encoding=\"UTF-16\"?>\r\n\
<Task version=\"1.2\" xmlns=\"http://schemas.microsoft.com/windows/2004/02/mit/task\">\r\n\
  <Principals>\r\n\
    <Principal id=\"Author\">\r\n\
      <UserId>{sid}</UserId>\r\n\
      <LogonType>InteractiveToken</LogonType>\r\n\
      <RunLevel>HighestAvailable</RunLevel>\r\n\
    </Principal>\r\n\
  </Principals>\r\n\
  <Settings>\r\n\
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>\r\n\
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>\r\n\
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>\r\n\
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>\r\n\
  </Settings>\r\n\
  <Triggers>\r\n\
    <LogonTrigger>\r\n\
      <UserId>{login}</UserId>\r\n\
    </LogonTrigger>\r\n\
  </Triggers>\r\n\
  <Actions Context=\"Author\">\r\n\
    <Exec>\r\n\
      <Command>C:\\Program Files\\R&amp;D &apos;崽记&apos;\\Zaiji\\Zaiji.exe</Command>\r\n\
      <WorkingDirectory>C:\\Program Files\\R&amp;D &apos;崽记&apos;\\Zaiji</WorkingDirectory>\r\n\
    </Exec>\r\n\
  </Actions>\r\n\
</Task>",
        sid = identity.sid,
        login = normalized_login
    );
    assert!(task_xml_matches_active_autostart(
        &win_normalized_xml,
        exe,
        &identity
    ));
    assert!(!task_xml_is_stale_zaiji_for_user(
        &win_normalized_xml,
        exe,
        &identity
    ));
    assert!(task_xml_is_stale_zaiji_for_user(
        &win_normalized_xml,
        Path::new(r"C:\Program Files\Zaiji\Zaiji.exe"),
        &identity
    ));

    // 正向阻断：空白包裹禁用、仅触发器禁用、任一作用域跨用户 SID、附加恶意 <Arguments> 或降权均须拒绝。
    let spaced_disabled =
        win_normalized_xml.replace("<Settings>", "<Settings><Enabled> false </Enabled>");
    assert!(!task_xml_matches_active_autostart(
        &spaced_disabled,
        exe,
        &identity
    ));
    let trigger_disabled =
        win_normalized_xml.replace("<LogonTrigger>", "<LogonTrigger><Enabled>False</Enabled>");
    assert!(!task_xml_matches_active_autostart(
        &trigger_disabled,
        exe,
        &identity
    ));
    let other_user = CurrentUserIdentity::from_sid("S-1-5-21-999-999-999-1002");
    assert!(!task_xml_matches_active_autostart(
        &win_normalized_xml,
        exe,
        &other_user
    ));
    let mismatched_trigger_sid = win_normalized_xml.replace(
        &format!("<LogonTrigger>\r\n<UserId>{normalized_login}</UserId>"),
        "<LogonTrigger>\r\n<UserId>OTHERDOMAIN\\attacker</UserId>",
    );
    assert_ne!(mismatched_trigger_sid, win_normalized_xml);
    assert!(!task_xml_matches_active_autostart(
        &mismatched_trigger_sid,
        exe,
        &identity
    ));
    let extra_args =
        win_normalized_xml.replace("</Exec>", "<Arguments>--inject</Arguments></Exec>");
    assert!(!task_xml_matches_active_autostart(
        &extra_args,
        exe,
        &identity
    ));
    let least_priv = win_normalized_xml.replace("HighestAvailable", "LeastPrivilege");
    assert!(!task_xml_matches_active_autostart(
        &least_priv,
        exe,
        &identity
    ));
    assert!(build_autostart_task_xml(exe, "invalid;sid").is_err());

    let mut utf16 = vec![0xFF, 0xFE];
    for u in "D:\\阴阳师\\崽记\\Zaiji.exe".encode_utf16() {
        utf16.extend_from_slice(&u.to_le_bytes());
    }
    assert_eq!(decode_windows_bytes(&utf16), "D:\\阴阳师\\崽记\\Zaiji.exe");
    assert_eq!(
        decode_windows_bytes("D:\\阴阳师\\Zaiji.exe".as_bytes()),
        "D:\\阴阳师\\Zaiji.exe"
    );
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
    write_hkcu_string(&subkey, value_name, None).unwrap();

    let subkey_wide = to_wide(&subkey);
    // SAFETY: 仅删除当前单测进程创建的隔离临时测试键。
    unsafe {
        RegDeleteKeyW(HKEY_CURRENT_USER, subkey_wide.as_ptr());
    }
}
