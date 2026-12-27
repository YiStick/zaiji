// 基于已校验进程句柄的原版 UTF-16 模块枚举（规避 ToolHelp32 在非中文 ACP 系统将中文路径损毁为 '?'）与加载函数重定位。
use crate::bridge::err;
use crate::file_identity::{normalize_win_path, paths_refer_to_same_target};
use std::{path::Path, ptr};
use windows_sys::Win32::Foundation::{HANDLE, HMODULE};
use windows_sys::Win32::System::LibraryLoader::{
    GetModuleFileNameW, GetModuleHandleExW, GetModuleHandleW, GetProcAddress,
    GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS, GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
};
use windows_sys::Win32::System::ProcessStatus::{
    K32EnumProcessModulesEx, K32GetModuleFileNameExW, LIST_MODULES_ALL,
};

/// 判定枚举到的模块项是否与期望模块指向同一物理实体文件（兼容 `\??\`/`\\?\`/8.3 短路径与 FileId），同名异文件立即报错。
fn classify_named_module_match(
    mod_name: &str,
    mod_exe_path: &str,
    expected_module: &Path,
    kind_label: &str,
) -> Result<bool, String> {
    let expected_name = expected_module
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or("模块路径无效")?;
    if paths_refer_to_same_target(mod_exe_path, expected_module) {
        return Ok(true);
    }
    if mod_name.eq_ignore_ascii_case(expected_name) {
        let loaded = normalize_win_path(mod_exe_path);
        return Err(format!(
            "目标进程已从不同路径加载同名{kind_label}（已加载={loaded}），拒绝跨版本基址偏移复用"
        ));
    }
    Ok(false)
}

/// 判定枚举到的模块项是否为目标桥接 DLL（兼容 `\??\`/`\\?\`/8.3 短路径与内核 FileId），同名异文件立即报错。
pub(crate) fn classify_module_match(
    mod_name: &str,
    mod_exe_path: &str,
    expected_dll: &Path,
) -> Result<bool, String> {
    classify_named_module_match(mod_name, mod_exe_path, expected_dll, "桥接模块")
}

// 直接从已打开进程句柄读取 PEB->Ldr 原生 UTF-16 模块列表，杜绝 TlHelp32 ANSI 代码页损毁与 MAX_PATH 截断。
// SAFETY: `process` 为已具备 `PROCESS_QUERY_INFORMATION | PROCESS_VM_READ` 的有效进程句柄。
unsafe fn enum_process_modules_utf16(process: HANDLE) -> Result<Vec<(usize, String)>, String> {
    let mut attempts = 0;
    loop {
        let mut capacity = 256usize;
        let retry_transient = loop {
            let mut mods: Vec<HMODULE> = vec![ptr::null_mut(); capacity];
            let cb = (capacity * std::mem::size_of::<HMODULE>()) as u32;
            let mut needed = 0u32;
            if K32EnumProcessModulesEx(
                process,
                mods.as_mut_ptr(),
                cb,
                &mut needed,
                LIST_MODULES_ALL,
            ) != 0
            {
                let count = (needed as usize) / std::mem::size_of::<HMODULE>();
                if count > capacity {
                    capacity = count + 64;
                    if capacity > 16384 {
                        return Err("目标进程模块数量异常超限".into());
                    }
                    continue;
                }
                mods.truncate(count);
                let mut out = Vec::with_capacity(count);
                let mut path_buf = vec![0u16; 32768];
                for hmod in mods {
                    if hmod.is_null() {
                        continue;
                    }
                    let len = K32GetModuleFileNameExW(
                        process,
                        hmod,
                        path_buf.as_mut_ptr(),
                        path_buf.len() as u32,
                    ) as usize;
                    if len > 0 && len < path_buf.len() - 1 {
                        out.push((hmod as usize, String::from_utf16_lossy(&path_buf[..len])));
                    }
                }
                return Ok(out);
            }
            let error = std::io::Error::last_os_error();
            // ERROR_PARTIAL_COPY (299) 或 ERROR_BAD_LENGTH (24) 可能在目标进程并发加载模块瞬间短暂出现。
            if !matches!(error.raw_os_error(), Some(24 | 299)) || attempts >= 23 {
                return Err(format!("枚举目标模块: {error}"));
            }
            break true;
        };
        if retry_transient {
            attempts += 1;
            std::thread::sleep(std::time::Duration::from_millis(50));
        }
    }
}

/// 按模块名在已验证进程句柄中查找系统模块基址（供单元测试对比）。
#[cfg(test)]
// SAFETY: 调用方保证 `process` 为有效进程句柄且具备模块查询权限。
pub(crate) unsafe fn find_system_module_by_name(
    process: HANDLE,
    name: &str,
) -> Result<Option<usize>, String> {
    for (base, full_path) in enum_process_modules_utf16(process)? {
        let file_name = Path::new(&full_path)
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("");
        if file_name.eq_ignore_ascii_case(name) {
            return Ok(Some(base));
        }
    }
    Ok(None)
}

/// 按原生 UTF-16 完整路径与物理 FileId 查找已加载系统模块基址；同名异路径立即拒绝偏移复用。
// SAFETY: 调用方保证 `process` 为已通过同架构校验的目标进程句柄。
pub(crate) unsafe fn find_system_module_by_path(
    process: HANDLE,
    expected_module: &Path,
) -> Result<Option<usize>, String> {
    for (base, full_path) in enum_process_modules_utf16(process)? {
        let mod_name = Path::new(&full_path)
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("");
        if classify_named_module_match(mod_name, &full_path, expected_module, "系统模块")? {
            return Ok(Some(base));
        }
    }
    Ok(None)
}

/// 按原生 UTF-16 完整路径与物理 FileId 查找已加载桥接 DLL 基址；同名异文件立即报错拒绝偏移复用。
// SAFETY: 调用方保证 `process` 为已验证的目标进程句柄。
pub(crate) unsafe fn find_agent_module_by_path(
    process: HANDLE,
    canonical_dll: &Path,
) -> Result<Option<usize>, String> {
    for (base, full_path) in enum_process_modules_utf16(process)? {
        let mod_name = Path::new(&full_path)
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("");
        if classify_module_match(mod_name, &full_path, canonical_dll)? {
            return Ok(Some(base));
        }
    }
    Ok(None)
}

// process 为已校验的目标进程句柄；按物理同文件完整路径定位系统加载模块并计算入口，拦截路径截断与异路径劫持。
// SAFETY: 使用 UNCHANGED_REFCOUNT 查询本进程 kernel32 导出所属模块且不增减模块引用计数。
pub(crate) unsafe fn loader_address(process: HANDLE) -> Result<usize, String> {
    let kernel = GetModuleHandleW("kernel32.dll\0".encode_utf16().collect::<Vec<_>>().as_ptr());
    if kernel.is_null() {
        return Err(err("查找 kernel32"));
    }
    let loader = GetProcAddress(kernel, c"LoadLibraryW".as_ptr().cast())
        .ok_or("找不到 LoadLibraryW")? as usize;
    let mut owner = ptr::null_mut();
    if GetModuleHandleExW(
        GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
        loader as *const u16,
        &mut owner,
    ) == 0
    {
        return Err(err("查找系统函数所属模块"));
    }
    let mut buf = vec![0u16; 32768];
    let len = GetModuleFileNameW(owner, buf.as_mut_ptr(), buf.len() as u32) as usize;
    if len == 0 {
        return Err(err("读取系统模块名"));
    }
    if len >= buf.len() - 1 {
        return Err("系统模块路径超出缓冲区，拒绝截断解析".into());
    }
    let path = String::from_utf16_lossy(&buf[..len]);
    let remote_owner =
        find_system_module_by_path(process, Path::new(&path))?.ok_or("目标进程缺少系统模块")?;
    let rva = loader
        .checked_sub(owner as usize)
        .ok_or("系统加载函数偏移计算下溢")?;
    remote_owner
        .checked_add(rva)
        .ok_or_else(|| "系统加载函数远程地址计算溢出".to_string())
}

#[cfg(test)]
#[path = "modules_tests.rs"]
mod tests;
