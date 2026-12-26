// 只枚举本测试进程中的系统模块，验证路径匹配与重定位，不连接真实游戏。
use super::{find_agent_module_by_path, find_system_module_by_name, loader_address};
use std::path::PathBuf;
use windows_sys::Win32::System::LibraryLoader::{
    GetModuleFileNameW, GetModuleHandleW, GetProcAddress,
};

#[test]
fn finds_system_module_and_verifies_full_path_matching() {
    let pid = std::process::id();
    let kernel =
        unsafe { GetModuleHandleW("kernel32.dll\0".encode_utf16().collect::<Vec<_>>().as_ptr()) };
    assert!(!kernel.is_null());
    assert_eq!(
        unsafe { find_system_module_by_name(pid, "KERNEL32.DLL") }.unwrap(),
        Some(kernel as usize)
    );
    assert_eq!(
        unsafe { find_system_module_by_name(pid, "zaiji-not-loaded-module.dll") }.unwrap(),
        None
    );

    let mut buf = [0u16; 1024];
    let len = unsafe { GetModuleFileNameW(kernel, buf.as_mut_ptr(), buf.len() as u32) } as usize;
    let real_kernel_path = PathBuf::from(String::from_utf16_lossy(&buf[..len]));
    assert_eq!(
        unsafe { find_agent_module_by_path(pid, &real_kernel_path) }.unwrap(),
        Some(kernel as usize)
    );
    // 同名不同路径的模块必须立即报错拦截，防止旧基址配新偏移炸毁目标进程。
    let fake_same_name = PathBuf::from(r"C:\NonExistentDir\kernel32.dll");
    let conflict = unsafe { find_agent_module_by_path(pid, &fake_same_name) }.unwrap_err();
    assert!(conflict.contains("不同路径"));
}

#[test]
fn resolves_loader_in_its_actual_owner_module() {
    let kernel =
        unsafe { GetModuleHandleW("kernel32.dll\0".encode_utf16().collect::<Vec<_>>().as_ptr()) };
    let loader =
        unsafe { GetProcAddress(kernel, c"LoadLibraryW".as_ptr().cast()) }.unwrap() as usize;
    assert_eq!(
        unsafe { loader_address(std::process::id()) }.unwrap(),
        loader
    );
}
