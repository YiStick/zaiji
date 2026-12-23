// 只核实本测试进程和自行创建的短命子进程，验证缓存不会接受伪造创建时间或路径。
use super::{handle_open_error, is_running};
use std::{os::windows::process::CommandExt, process::Command};
use windows_sys::Win32::Foundation::ERROR_ACCESS_DENIED;

#[test]
fn a_cached_handle_remains_bound_to_the_verified_identity() {
    let identity = crate::multi_account_process::inspect(std::process::id(), String::new())
        .unwrap()
        .unwrap();
    assert!(is_running(&identity).unwrap());
    assert!(is_running(&identity).unwrap());
    let mut different = identity.clone();
    different.created += 1;
    assert!(!is_running(&different).unwrap());
    different = identity;
    different.image.push_str(".other");
    assert!(!is_running(&different).unwrap());
}

// 在系统快照中使用本测试进程的真实 PID，模拟旧记录打开同一 PID 时被拒绝访问。
#[test]
fn access_denied_checks_the_image_before_discarding_a_record() {
    // current 的文件名与快照相同，stale 模拟保存了同一 PID 的旧游戏记录。
    let current = crate::multi_account_process::inspect(std::process::id(), String::new())
        .unwrap()
        .unwrap();
    let mut stale = current.clone();
    stale.image = r"C:\fixture\onmyoji.exe".into();
    // denied 模拟 Windows 拒绝打开查询及等待权限句柄。
    let denied = || std::io::Error::from_raw_os_error(ERROR_ACCESS_DENIED as i32);
    assert!(!handle_open_error(&stale, denied()).unwrap());
    assert!(handle_open_error(&current, denied()).is_err());
}

#[test]
fn an_exited_process_does_not_remain_live_in_the_handle_cache() {
    // child 是本测试拥有的后台等待进程；只终止本次创建的进程，不按名称查找。
    let mut child = Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "Start-Sleep -Seconds 30",
        ])
        .creation_flags(0x08000000)
        .spawn()
        .unwrap();
    let identity = crate::multi_account_process::inspect(child.id(), String::new())
        .unwrap()
        .unwrap();
    assert!(is_running(&identity).unwrap());
    child.kill().unwrap();
    child.wait().unwrap();
    assert!(!is_running(&identity).unwrap());
}
