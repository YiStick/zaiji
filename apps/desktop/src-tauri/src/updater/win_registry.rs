//! Windows 当前用户卸载注册表 `DisplayVersion` 同步（仅更新已存在的崽记键，失败不阻断更新）。

/// 尽力同步当前用户卸载注册表的 `DisplayVersion`，使「已安装的应用」列表与增量升级后的版本一致。
pub(crate) fn sync_uninstall_display_version(new_version: &str) {
    #[cfg(windows)]
    {
        use std::ffi::OsStr;
        use std::os::windows::ffi::OsStrExt;
        use windows_sys::Win32::System::Registry::{
            HKEY, HKEY_CURRENT_USER, KEY_SET_VALUE, REG_SZ, RegCloseKey, RegOpenKeyExW,
            RegSetValueExW,
        };
        let to_wide = |s: &str| -> Vec<u16> { OsStr::new(s).encode_wide().chain([0]).collect() };
        let subkey = to_wide("Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\崽记");
        let value_name = to_wide("DisplayVersion");
        let version_wide = to_wide(new_version);
        let mut hkey: HKEY = std::ptr::null_mut();
        // SAFETY: 传入以 NUL 结尾的 UTF-16 字符串与有效输出句柄指针，打开成功时配对调用 RegCloseKey。
        unsafe {
            if RegOpenKeyExW(
                HKEY_CURRENT_USER,
                subkey.as_ptr(),
                0,
                KEY_SET_VALUE,
                &mut hkey,
            ) == 0
            {
                let byte_len = (version_wide.len() * std::mem::size_of::<u16>()) as u32;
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
    #[cfg(not(windows))]
    let _ = new_version;
}
