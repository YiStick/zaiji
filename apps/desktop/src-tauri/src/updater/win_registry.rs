//! Windows 卸载注册表（`HKLM` 系统级主安装项与存量 `HKCU` 兼容项）`DisplayVersion` 同步。

/// 尽力同步已存在卸载注册表项的 `DisplayVersion`（绝不新建不存在的注册表键，失败不阻断更新）。
pub(crate) fn sync_uninstall_display_version(new_version: &str) {
    #[cfg(windows)]
    {
        use std::ffi::OsStr;
        use std::os::windows::ffi::OsStrExt;
        use windows_sys::Win32::System::Registry::{
            HKEY, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_SET_VALUE, REG_SZ, RegCloseKey,
            RegOpenKeyExW, RegSetValueExW,
        };
        let to_wide = |s: &str| -> Vec<u16> { OsStr::new(s).encode_wide().chain([0]).collect() };
        let subkey = to_wide("Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\崽记");
        let value_name = to_wide("DisplayVersion");
        let version_wide = to_wide(new_version);
        let byte_len = (version_wide.len() * std::mem::size_of::<u16>()) as u32;
        for root in [HKEY_LOCAL_MACHINE, HKEY_CURRENT_USER] {
            let mut hkey: HKEY = std::ptr::null_mut();
            // SAFETY: 传入以 NUL 结尾的 UTF-16 字符串与有效输出句柄，`RegOpenKeyExW` 仅打开已存在子键并配对关闭。
            unsafe {
                if RegOpenKeyExW(root, subkey.as_ptr(), 0, KEY_SET_VALUE, &mut hkey) == 0 {
                    let _ = RegSetValueExW(
                        hkey,
                        value_name.as_ptr(),
                        0,
                        REG_SZ,
                        version_wide.as_ptr().cast::<u8>(),
                        byte_len,
                    );
                    let _ = RegCloseKey(hkey);
                }
            }
        }
    }
    #[cfg(not(windows))]
    let _ = new_version;
}
