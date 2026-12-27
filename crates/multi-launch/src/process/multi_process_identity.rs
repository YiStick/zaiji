// 在调用方持有的同一个进程句柄上读取创建时间和路径，不接管或关闭该句柄。
use windows_sys::Win32::{
    Foundation::{FILETIME, HANDLE},
    System::Threading::{GetProcessTimes, QueryFullProcessImageNameW},
};

// 已由系统核实的运行中进程身份，不包含账号或窗口资料。
pub(crate) struct ProcessIdentity {
    // Windows FILETIME 表示的创建时间，用于拒绝已复用的 PID。
    pub(crate) created: u64,
    // 系统返回的完整可执行文件路径。
    pub(crate) image: String,
}

impl ProcessIdentity {
    // created、image 为原记录；优先字面无大小写比较，不一致时在确认非重解析点普通文件后兜底展开 8.3 短路径比较。
    pub(crate) fn matches(&self, created: u64, image: &str) -> bool {
        if self.created != created {
            return false;
        }
        let norm_a = crate::multi_process_marker::normalize_windows_path(&self.image);
        let norm_b = crate::multi_process_marker::normalize_windows_path(image);
        if norm_a == norm_b {
            return true;
        }
        use std::{fs, path::Path};
        let is_plain_file = |p: &Path| {
            fs::symlink_metadata(p).is_ok_and(|m| {
                m.is_file() && !crate::storage::reparse_guard::is_forbidden_reparse(p, &m)
            })
        };
        let (pa, pb) = (Path::new(&self.image), Path::new(image));
        is_plain_file(pa)
            && is_plain_file(pb)
            && match (fs::canonicalize(pa), fs::canonicalize(pb)) {
                (Ok(ca), Ok(cb)) => ca == cb,
                _ => false,
            }
    }
}

// 区分时间与路径读取失败，让调用方保留各操作原有的错误提示。
#[derive(Debug)]
pub(crate) enum IdentityError {
    // 查询进程时间时立即保存的系统错误。
    Times(std::io::Error),
    // 查询可执行文件路径时立即保存的系统错误。
    Image(std::io::Error),
}

// handle 须为有效、可查询的进程句柄；返回运行中身份、已退出空值或具体查询错误。
pub(crate) unsafe fn inspect_handle(
    handle: HANDLE,
) -> Result<Option<ProcessIdentity>, IdentityError> {
    // created、exited 为创建和退出时间；kernel、user 接收系统要求的 CPU 时间字段。
    let (mut created, mut exited, mut kernel, mut user) = (
        FILETIME::default(),
        FILETIME::default(),
        FILETIME::default(),
        FILETIME::default(),
    );
    if unsafe { GetProcessTimes(handle, &mut created, &mut exited, &mut kernel, &mut user) } == 0 {
        return Err(IdentityError::Times(std::io::Error::last_os_error()));
    }
    if exited.dwHighDateTime != 0 || exited.dwLowDateTime != 0 {
        return Ok(None);
    }
    // image 为系统路径缓冲区，length 从容量变为实际写入的 UTF-16 字符数。
    let mut image = vec![0_u16; 32768];
    let mut length = image.len() as u32;
    if unsafe { QueryFullProcessImageNameW(handle, 0, image.as_mut_ptr(), &mut length) } == 0 {
        return Err(IdentityError::Image(std::io::Error::last_os_error()));
    }
    Ok(Some(ProcessIdentity {
        created: (u64::from(created.dwHighDateTime) << 32) | u64::from(created.dwLowDateTime),
        image: String::from_utf16_lossy(&image[..length as usize]),
    }))
}

#[cfg(test)]
#[path = "multi_process_identity_tests.rs"]
mod tests;
