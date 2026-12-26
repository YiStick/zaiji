// Windows 路径前缀归一化（兼容 `\\?\` 与 Win10/Server2022 内核 `\??\`）及基于内核句柄 FileId 的物理同文件判定。
use std::{os::windows::ffi::OsStrExt, path::Path, ptr};
use windows_sys::Win32::Foundation::{CloseHandle, HANDLE, INVALID_HANDLE_VALUE};
use windows_sys::Win32::Storage::FileSystem::{
    CreateFileW, GetFileInformationByHandle, BY_HANDLE_FILE_INFORMATION, FILE_ATTRIBUTE_DIRECTORY,
    FILE_ATTRIBUTE_REPARSE_POINT, FILE_FLAG_OPEN_REPARSE_POINT, FILE_SHARE_DELETE, FILE_SHARE_READ,
    FILE_SHARE_WRITE, OPEN_EXISTING,
};

/// 剥离盘符路径前导的 `\\?\` 或 `\??\` 扩展/NT 前缀；对 UNC 路径保持原样不误剥成相对路径。
pub(crate) fn strip_win_prefix_str(raw: &str) -> &str {
    if raw.len() >= 8
        && (raw[..8].eq_ignore_ascii_case(r"\\?\UNC\")
            || raw[..8].eq_ignore_ascii_case(r"\??\UNC\"))
    {
        return raw;
    }
    raw.strip_prefix(r"\\?\")
        .or_else(|| raw.strip_prefix(r"\??\"))
        .unwrap_or(raw)
}

/// 归一化 Windows 路径分隔符并剥离盘符 `\\?\` / `\??\` 前缀。
pub(crate) fn normalize_win_path(raw: &str) -> String {
    strip_win_prefix_str(raw).replace('/', "\\")
}

struct QueryHandle(HANDLE);

impl Drop for QueryHandle {
    fn drop(&mut self) {
        if !self.0.is_null() && self.0 != INVALID_HANDLE_VALUE {
            // SAFETY: `self.0` 由 `CreateFileW` 打开且由本守卫唯一关闭一次。
            unsafe {
                CloseHandle(self.0);
            }
        }
    }
}

fn query_plain_file_id(path: &Path) -> Option<(u32, u32, u32)> {
    let norm = normalize_win_path(&path.to_string_lossy());
    let wide: Vec<u16> = Path::new(&norm)
        .as_os_str()
        .encode_wide()
        .chain(Some(0))
        .collect();
    // SAFETY: 0 权限仅查询内核元数据，显式附带 OPEN_REPARSE_POINT 拒绝跟随符号链接或联接。
    let raw = unsafe {
        CreateFileW(
            wide.as_ptr(),
            0,
            FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
            ptr::null(),
            OPEN_EXISTING,
            FILE_FLAG_OPEN_REPARSE_POINT,
            ptr::null_mut(),
        )
    };
    if raw.is_null() || raw == INVALID_HANDLE_VALUE {
        return None;
    }
    let guard = QueryHandle(raw);
    // SAFETY: `guard.0` 有效，`info` 为零初始化栈结构。
    let mut info: BY_HANDLE_FILE_INFORMATION = unsafe { std::mem::zeroed() };
    // SAFETY: 在只读元数据句柄上读取卷序列号与 64 位文件索引。
    let ok = unsafe { GetFileInformationByHandle(guard.0, &mut info) };
    if ok == 0
        || (info.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) != 0
        || (info.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT) != 0
    {
        return None;
    }
    Some((
        info.dwVolumeSerialNumber,
        info.nFileIndexHigh,
        info.nFileIndexLow,
    ))
}

/// 判定两个路径是否指向同一普通实体文件（兼容 `\??\`、`\\?\`、8.3 短路径与非 ASCII 大小写差异）。
pub(crate) fn paths_refer_to_same_target(actual_raw: &str, expected: &Path) -> bool {
    let actual_norm = normalize_win_path(actual_raw);
    let expected_norm = normalize_win_path(&expected.to_string_lossy());
    if actual_norm.eq_ignore_ascii_case(&expected_norm) {
        return true;
    }
    matches!(
        (
            query_plain_file_id(Path::new(&actual_norm)),
            query_plain_file_id(Path::new(&expected_norm)),
        ),
        (Some(id_a), Some(id_b)) if id_a == id_b
    )
}
