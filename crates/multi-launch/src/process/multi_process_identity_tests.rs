// 使用本测试进程的只读句柄核对身份；不访问或终止真实游戏。
use super::{IdentityError, inspect_handle};
use windows_sys::Win32::System::Threading::GetCurrentProcess;

// 当前进程的时间与系统路径有效，路径大小写变化仍能匹配，伪造身份会被拒绝。
#[test]
fn reads_current_process_and_rejects_changed_identity() {
    // identity 从当前进程伪句柄读取；该系统伪句柄不需要 CloseHandle。
    let identity = unsafe { inspect_handle(GetCurrentProcess()) }
        .unwrap()
        .unwrap();
    assert!(identity.created > 0);
    assert!(std::path::Path::new(&identity.image).is_absolute());
    assert!(identity.matches(
        identity.created,
        &std::env::current_exe().unwrap().to_string_lossy()
    ));
    assert!(identity.matches(identity.created, &identity.image.to_ascii_uppercase()));
    assert!(!identity.matches(identity.created + 1, &identity.image));
    assert!(!identity.matches(identity.created, "another-program.exe"));
}

// 无效句柄必须返回真实的查询失败，不能伪装为进程已退出。
#[test]
fn invalid_handle_keeps_system_error() {
    // result 是刻意传入无效句柄后的查询结果。
    let result = unsafe { inspect_handle(std::ptr::null_mut()) };
    assert!(matches!(result, Err(IdentityError::Times(error)) if error.raw_os_error().is_some()));
}
