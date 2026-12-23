// 只枚举本测试进程中的系统模块，验证重定位，不连接真实游戏。
use super::{find_module, loader_address};
use windows_sys::Win32::System::LibraryLoader::{GetModuleHandleW, GetProcAddress};

// 系统模块按大小写无关名称匹配，不存在的模块必须返回空值。
#[test]
fn finds_system_module_and_preserves_missing_state() {
    // pid 为测试进程本身，kernel 为 Windows 已加载的系统模块。
    let pid = std::process::id();
    let kernel =
        unsafe { GetModuleHandleW("kernel32.dll\0".encode_utf16().collect::<Vec<_>>().as_ptr()) };
    assert!(!kernel.is_null());
    assert_eq!(
        unsafe { find_module(pid, "KERNEL32.DLL") }.unwrap(),
        Some(kernel as usize)
    );
    assert_eq!(
        unsafe { find_module(pid, "zaiji-not-loaded-module.dll") }.unwrap(),
        None
    );
}

// 当前进程上的重定位结果应与系统直接查询一致，包括可能的导出转发。
#[test]
fn resolves_loader_in_its_actual_owner_module() {
    // kernel 是系统模块，loader 是 GetProcAddress 处理导出转发后的真实函数地址。
    let kernel =
        unsafe { GetModuleHandleW("kernel32.dll\0".encode_utf16().collect::<Vec<_>>().as_ptr()) };
    let loader =
        unsafe { GetProcAddress(kernel, c"LoadLibraryW".as_ptr().cast()) }.unwrap() as usize;
    assert_eq!(
        unsafe { loader_address(std::process::id()) }.unwrap(),
        loader
    );
}
