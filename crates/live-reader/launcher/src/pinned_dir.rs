// 目录句柄钉死（Handle Pinning）、Win32 已知系统目录查询与句柄最终路径核验。
use std::{
    env,
    os::windows::ffi::OsStrExt,
    path::{Path, PathBuf},
    ptr,
};
use windows_sys::core::GUID;
use windows_sys::Win32::Foundation::{CloseHandle, GENERIC_READ, HANDLE, INVALID_HANDLE_VALUE};
use windows_sys::Win32::Security::Cryptography::{
    BCryptGenRandom, BCRYPT_USE_SYSTEM_PREFERRED_RNG,
};
use windows_sys::Win32::Storage::FileSystem::{
    CreateFileW, GetFileInformationByHandle, GetFinalPathNameByHandleW, BY_HANDLE_FILE_INFORMATION,
    FILE_ATTRIBUTE_DIRECTORY, FILE_ATTRIBUTE_REPARSE_POINT, FILE_FLAG_BACKUP_SEMANTICS,
    FILE_FLAG_OPEN_REPARSE_POINT, FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING,
};
use windows_sys::Win32::System::Com::CoTaskMemFree;
use windows_sys::Win32::System::SystemInformation::GetSystemWindowsDirectoryW;
use windows_sys::Win32::UI::Shell::{
    FOLDERID_ProgramData, FOLDERID_ProgramFiles, FOLDERID_ProgramFilesX86, FOLDERID_Windows,
    SHGetKnownFolderPath,
};

/// 剥离 Windows `\\?\` 扩展前缀，保留常规盘符路径供比对与 Python 2.7 使用。
pub(crate) fn strip_extended_prefix(path: &Path) -> PathBuf {
    let raw = path.to_string_lossy();
    if let Some(stripped) = raw.strip_prefix(r"\\?\") {
        PathBuf::from(stripped)
    } else {
        path.to_path_buf()
    }
}

/// 持有禁止 `FILE_SHARE_DELETE` 的目录内核句柄，运行期间阻止目录及祖先链被重命名或替换为联接。
pub(crate) struct PinnedDir {
    path: PathBuf,
    final_norm: String,
    handle: HANDLE,
}

impl PinnedDir {
    /// 返回已剥离扩展前缀的受保护实体目录路径。
    pub(crate) fn path(&self) -> &Path {
        &self.path
    }

    /// 返回句柄实测规范化小写路径（无尾部分隔符）。
    pub(crate) fn final_norm(&self) -> &str {
        &self.final_norm
    }
}

impl Drop for PinnedDir {
    fn drop(&mut self) {
        if !self.handle.is_null() && self.handle != INVALID_HANDLE_VALUE {
            // SAFETY: `self.handle` 由 `CreateFileW` 成功打开并由本 RAII 结构独占关闭一次。
            unsafe {
                CloseHandle(self.handle);
            }
        }
    }
}

/// 查询已打开文件/目录句柄的真实最终 DOS 路径，用于写入前后防重解析逃逸校验。
pub(crate) fn final_path_by_handle(handle: HANDLE) -> Result<String, String> {
    let mut buf = vec![0u16; 32768];
    // SAFETY: `handle` 为调用方已打开的有效句柄，`buf` 提供充足可写 UTF-16 缓冲区。
    let len = unsafe { GetFinalPathNameByHandleW(handle, buf.as_mut_ptr(), buf.len() as u32, 0) };
    if len == 0 || (len as usize) >= buf.len() {
        return Err(format!(
            "读取句柄最终路径失败: {}",
            std::io::Error::last_os_error()
        ));
    }
    let full = String::from_utf16_lossy(&buf[..len as usize]);
    if full.to_ascii_lowercase().starts_with(r"\\?\unc\") {
        return Err("读取结果目录不支持网络 UNC 路径".into());
    }
    Ok(full
        .trim_start_matches(r"\\?\")
        .trim_end_matches(['\\', '/'])
        .replace('/', "\\"))
}

/// 打开并钉死目标实体目录（禁止 `FILE_SHARE_DELETE`），在同一句柄上复核非重解析点目录属性。
pub(crate) fn open_pinned_dir(canonical_dir: &Path) -> Result<PinnedDir, String> {
    let stripped = strip_extended_prefix(canonical_dir);
    let wide: Vec<u16> = stripped.as_os_str().encode_wide().chain(Some(0)).collect();
    // SAFETY: `wide` 以 NUL 结尾且在本调用内有效；打开标志显式携带 OPEN_REPARSE_POINT 拒绝跟随联接。
    let handle = unsafe {
        CreateFileW(
            wide.as_ptr(),
            GENERIC_READ,
            FILE_SHARE_READ | FILE_SHARE_WRITE,
            ptr::null(),
            OPEN_EXISTING,
            FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT,
            ptr::null_mut(),
        )
    };
    if handle.is_null() || handle == INVALID_HANDLE_VALUE {
        return Err(format!(
            "锁定读取结果目录失败: {}",
            std::io::Error::last_os_error()
        ));
    }
    let mut pinned = PinnedDir {
        path: stripped,
        final_norm: String::new(),
        handle,
    };
    // SAFETY: `pinned.handle` 已校验有效，`info` 为零初始化栈结构。
    let mut info: BY_HANDLE_FILE_INFORMATION = unsafe { std::mem::zeroed() };
    // SAFETY: 在有效目录句柄上查询内核元数据属性。
    let ok = unsafe { GetFileInformationByHandle(pinned.handle, &mut info) };
    if ok == 0
        || (info.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) == 0
        || (info.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT) != 0
    {
        return Err("读取结果目录句柄校验未通过（拒绝重解析点或非目录）".into());
    }
    let final_dos = final_path_by_handle(pinned.handle)?;
    pinned.path = PathBuf::from(&final_dos);
    pinned.final_norm = final_dos.to_ascii_lowercase();
    Ok(pinned)
}

/// 生成 64 位密码学安全随机数供临时文件名防抢占使用。
pub(crate) fn random_u64() -> Result<u64, String> {
    let mut bytes = [0u8; 8];
    // SAFETY: 使用系统首选 RNG 填充栈上 8 字节数组。
    let status = unsafe {
        BCryptGenRandom(
            ptr::null_mut(),
            bytes.as_mut_ptr(),
            bytes.len() as u32,
            BCRYPT_USE_SYSTEM_PREFERRED_RNG,
        )
    };
    if status != 0 {
        return Err(format!("生成随机临时文件名失败: ntstatus={status:#x}"));
    }
    Ok(u64::from_le_bytes(bytes))
}

fn known_folder_path(id: &GUID) -> Option<String> {
    let mut raw: *mut u16 = ptr::null_mut();
    // SAFETY: `id` 为标准 KnownFolder GUID，成功后返回的字符串缓冲由 `CoTaskMemFree` 释放。
    let hr = unsafe { SHGetKnownFolderPath(id, 0, ptr::null_mut(), &mut raw) };
    if hr != 0 || raw.is_null() {
        return None;
    }
    // SAFETY: `SHGetKnownFolderPath` 返回以 NUL 结尾的有效宽字符串且由本作用域统一释放。
    let text = unsafe {
        let mut len = 0usize;
        while *raw.add(len) != 0 {
            len += 1;
        }
        let s = String::from_utf16_lossy(std::slice::from_raw_parts(raw, len));
        CoTaskMemFree(raw.cast());
        s
    };
    Some(text)
}

/// 采集不可伪造的 Win32 系统受保护目录小写前缀集合（覆盖 Windows、ProgramFiles、ProgramData）。
pub(crate) fn system_protected_prefixes() -> Vec<String> {
    let mut out = Vec::new();
    let mut push_norm = |raw: String| {
        let norm = raw
            .trim_start_matches(r"\\?\")
            .trim_end_matches(['\\', '/'])
            .replace('/', "\\")
            .to_ascii_lowercase();
        if !norm.is_empty() && !out.contains(&norm) {
            out.push(norm);
        }
    };
    let mut win_buf = [0u16; 512];
    // SAFETY: 传入栈上 512 WCHAR 缓冲查询系统真实 Windows 目录。
    let len = unsafe { GetSystemWindowsDirectoryW(win_buf.as_mut_ptr(), win_buf.len() as u32) };
    if len > 0 && (len as usize) < win_buf.len() {
        push_norm(String::from_utf16_lossy(&win_buf[..len as usize]));
    }
    for id in [
        &FOLDERID_Windows,
        &FOLDERID_ProgramFiles,
        &FOLDERID_ProgramFilesX86,
        &FOLDERID_ProgramData,
    ] {
        if let Some(p) = known_folder_path(id) {
            push_norm(p);
        }
    }
    for key in [
        "SystemRoot",
        "WINDIR",
        "ProgramFiles",
        "ProgramFiles(x86)",
        "ProgramData",
    ] {
        if let Some(val) = env::var_os(key) {
            push_norm(val.to_string_lossy().into_owned());
        }
    }
    out
}
