// 只枚举本测试进程中的系统模块并验证跨 Windows 版本/ACP 代码页路径前缀（\??\、\\?\、8.3）与物理同文件核验。
use super::{
    classify_module_match, find_agent_module_by_path, find_system_module_by_name,
    find_system_module_by_path, loader_address,
};
use std::{fs, os::windows::ffi::OsStrExt, path::PathBuf};
use windows_sys::Win32::Storage::FileSystem::GetShortPathNameW;
use windows_sys::Win32::System::LibraryLoader::{
    GetModuleFileNameW, GetModuleHandleW, GetProcAddress,
};
use windows_sys::Win32::System::Threading::GetCurrentProcess;

#[test]
fn finds_system_module_and_verifies_full_path_matching() {
    let current = unsafe { GetCurrentProcess() };
    let kernel =
        unsafe { GetModuleHandleW("kernel32.dll\0".encode_utf16().collect::<Vec<_>>().as_ptr()) };
    assert!(!kernel.is_null());
    assert_eq!(
        unsafe { find_system_module_by_name(current, "KERNEL32.DLL") }.unwrap(),
        Some(kernel as usize)
    );
    assert_eq!(
        unsafe { find_system_module_by_name(current, "zaiji-not-loaded-module.dll") }.unwrap(),
        None
    );

    let mut buf = [0u16; 1024];
    let len = unsafe { GetModuleFileNameW(kernel, buf.as_mut_ptr(), buf.len() as u32) } as usize;
    let real_kernel_path = PathBuf::from(String::from_utf16_lossy(&buf[..len]));
    assert_eq!(
        unsafe { find_agent_module_by_path(current, &real_kernel_path) }.unwrap(),
        Some(kernel as usize)
    );
    // 同名不同路径的模块必须立即报错拦截，防止旧基址配新偏移炸毁目标进程。
    let fake_same_name = PathBuf::from(r"C:\NonExistentDir\kernel32.dll");
    let conflict = unsafe { find_agent_module_by_path(current, &fake_same_name) }.unwrap_err();
    assert!(conflict.contains("不同路径"));
}

#[test]
fn matches_nt_object_prefix_extended_prefix_short_path_and_rejects_distinct_copy() {
    let base = std::env::temp_dir().join(format!("zaiji-mod-id-{}", std::process::id()));
    let dir_a = base.join("运行 组件 Ա 甲");
    let dir_b = base.join("旧版 组件 Ա 乙");
    fs::create_dir_all(&dir_a).unwrap();
    fs::create_dir_all(&dir_b).unwrap();
    let dll_name = "zaiji_live_agent_v1.dll";
    let file_a = dir_a.join(dll_name);
    let file_b = dir_b.join(dll_name);
    fs::write(&file_a, b"same-content").unwrap();
    fs::write(&file_b, b"different-copy").unwrap();

    let canonical_a = fs::canonicalize(&file_a).unwrap();
    let plain_a = canonical_a
        .to_string_lossy()
        .trim_start_matches(r"\\?\")
        .to_string();
    let nt_prefixed = format!(r"\??\{plain_a}");
    assert!(classify_module_match(dll_name, &nt_prefixed, &canonical_a).unwrap());
    assert!(classify_module_match(dll_name, &plain_a, &canonical_a).unwrap());

    let wide_a: Vec<u16> = PathBuf::from(&plain_a)
        .as_os_str()
        .encode_wide()
        .chain(Some(0))
        .collect();
    let mut short_buf = [0u16; 1024];
    let short_len = unsafe {
        GetShortPathNameW(
            wide_a.as_ptr(),
            short_buf.as_mut_ptr(),
            short_buf.len() as u32,
        )
    } as usize;
    if short_len > 0 && short_len < short_buf.len() {
        let short_path = String::from_utf16_lossy(&short_buf[..short_len]);
        assert!(classify_module_match(dll_name, &short_path, &canonical_a).unwrap());
    }

    let err = classify_module_match(dll_name, &file_b.to_string_lossy(), &canonical_a).unwrap_err();
    assert!(err.contains("不同路径"));

    let _ = fs::remove_dir_all(&base);
}

#[test]
fn resolves_loader_in_its_actual_owner_module() {
    let current = unsafe { GetCurrentProcess() };
    let kernel =
        unsafe { GetModuleHandleW("kernel32.dll\0".encode_utf16().collect::<Vec<_>>().as_ptr()) };
    let loader =
        unsafe { GetProcAddress(kernel, c"LoadLibraryW".as_ptr().cast()) }.unwrap() as usize;
    assert_eq!(unsafe { loader_address(current) }.unwrap(), loader);

    let mut buf = [0u16; 1024];
    let len = unsafe { GetModuleFileNameW(kernel, buf.as_mut_ptr(), buf.len() as u32) } as usize;
    let real_kernel_path = PathBuf::from(String::from_utf16_lossy(&buf[..len]));
    assert_eq!(
        unsafe { find_system_module_by_path(current, &real_kernel_path) }.unwrap(),
        Some(kernel as usize)
    );
    let spoofed_kernel = PathBuf::from(r"C:\Temp\Spoofed\kernel32.dll");
    let spoof_err = unsafe { find_system_module_by_path(current, &spoofed_kernel) }.unwrap_err();
    assert!(spoof_err.contains("同名系统模块"));
}
