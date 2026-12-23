//! Windows HKCU 字符串注册表值 UTF-16 安全读写与删除原语，仅服务本应用开机自启。

use std::{ffi::OsStr, os::windows::ffi::OsStrExt};
use windows_sys::Win32::{
    Foundation::{ERROR_FILE_NOT_FOUND, ERROR_SUCCESS},
    System::Registry::{
        HKEY, HKEY_CURRENT_USER, KEY_QUERY_VALUE, KEY_SET_VALUE, REG_SZ, RegCloseKey,
        RegCreateKeyExW, RegDeleteValueW, RegOpenKeyExW, RegQueryValueExW, RegSetValueExW,
    },
};

/// 将 Rust 字符串编码为以 NUL 结尾的 UTF-16 宽字符切片，完整支持中文与空格路径。
fn encode_wide(text: &str) -> Vec<u16> {
    OsStr::new(text)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect()
}

/// 读取指定 HKCU 子键下指定字符串值；键或值不存在时返回 Ok(None)。
pub(crate) fn read_hkcu_string(subkey: &str, value_name: &str) -> Result<Option<String>, String> {
    let subkey_wide = encode_wide(subkey);
    let value_wide = encode_wide(value_name);
    let mut handle: HKEY = std::ptr::null_mut();
    let open_code = unsafe {
        RegOpenKeyExW(
            HKEY_CURRENT_USER,
            subkey_wide.as_ptr(),
            0,
            KEY_QUERY_VALUE,
            &mut handle,
        )
    };
    if open_code == ERROR_FILE_NOT_FOUND {
        return Ok(None);
    }
    if open_code != ERROR_SUCCESS {
        return Err(format!("无法读取系统启动项注册表（错误码 {open_code}）。"));
    }

    let result = query_open_handle(handle, &value_wide);
    unsafe {
        RegCloseKey(handle);
    }
    result
}

/// 从已打开的 HKCU 句柄查询 REG_SZ 宽字符内容，缺失值返回 Ok(None)。
fn query_open_handle(handle: HKEY, value_wide: &[u16]) -> Result<Option<String>, String> {
    let mut reg_type: u32 = 0;
    let mut byte_len: u32 = 0;
    let probe_code = unsafe {
        RegQueryValueExW(
            handle,
            value_wide.as_ptr(),
            std::ptr::null_mut(),
            &mut reg_type,
            std::ptr::null_mut(),
            &mut byte_len,
        )
    };
    if probe_code == ERROR_FILE_NOT_FOUND {
        return Ok(None);
    }
    if probe_code != ERROR_SUCCESS {
        return Err(format!("无法查询开机自启配置（错误码 {probe_code}）。"));
    }
    if reg_type != REG_SZ {
        return Err("开机自启注册表值类型不是字符串。".into());
    }
    if byte_len == 0 {
        return Ok(Some(String::new()));
    }
    let mut buffer = vec![0u16; (byte_len as usize).div_ceil(2)];
    let read_code = unsafe {
        RegQueryValueExW(
            handle,
            value_wide.as_ptr(),
            std::ptr::null_mut(),
            &mut reg_type,
            buffer.as_mut_ptr().cast::<u8>(),
            &mut byte_len,
        )
    };
    if read_code != ERROR_SUCCESS {
        return Err(format!("无法读取开机自启配置内容（错误码 {read_code}）。"));
    }
    let end = buffer.iter().position(|&c| c == 0).unwrap_or(buffer.len());
    Ok(Some(String::from_utf16_lossy(&buffer[..end])))
}

/// 在指定 HKCU 子键写入或删除开机自启字符串值，删除不存在值按成功处理。
pub(crate) fn write_hkcu_string(
    subkey: &str,
    value_name: &str,
    value: Option<&str>,
) -> Result<(), String> {
    let subkey_wide = encode_wide(subkey);
    let value_wide = encode_wide(value_name);
    let mut handle: HKEY = std::ptr::null_mut();
    let open_code = unsafe {
        RegCreateKeyExW(
            HKEY_CURRENT_USER,
            subkey_wide.as_ptr(),
            0,
            std::ptr::null(),
            0,
            KEY_SET_VALUE,
            std::ptr::null(),
            &mut handle,
            std::ptr::null_mut(),
        )
    };
    if open_code != ERROR_SUCCESS {
        return Err(format!("无法打开系统启动项注册表（错误码 {open_code}）。"));
    }

    let result = apply_open_handle(handle, &value_wide, value);
    unsafe {
        RegCloseKey(handle);
    }
    result
}

/// 向已打开的 HKCU 句柄写入或删除单个字符串值。
fn apply_open_handle(handle: HKEY, value_wide: &[u16], value: Option<&str>) -> Result<(), String> {
    match value {
        Some(text) => {
            let data = encode_wide(text);
            let byte_len = u32::try_from(data.len() * std::mem::size_of::<u16>())
                .map_err(|_| "开机自启路径长度超出系统上限。".to_string())?;
            let set_code = unsafe {
                RegSetValueExW(
                    handle,
                    value_wide.as_ptr(),
                    0,
                    REG_SZ,
                    data.as_ptr().cast::<u8>(),
                    byte_len,
                )
            };
            if set_code == ERROR_SUCCESS {
                Ok(())
            } else {
                Err(format!("写入开机自启配置失败（错误码 {set_code}）。"))
            }
        }
        None => {
            let delete_code = unsafe { RegDeleteValueW(handle, value_wide.as_ptr()) };
            if delete_code == ERROR_SUCCESS || delete_code == ERROR_FILE_NOT_FOUND {
                Ok(())
            } else {
                Err(format!("关闭开机自启失败（错误码 {delete_code}）。"))
            }
        }
    }
}
