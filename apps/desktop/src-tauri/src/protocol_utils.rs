// 受限只读自定义协议公共辅助：统一 CORS 白名单、响应构造、只读方法门控与重解析点检测。
use std::{
    fs,
    os::windows::{ffi::OsStrExt, fs::MetadataExt},
    path::Path,
};
use tauri::{
    UriSchemeResponder,
    http::{Method, Request, Response, StatusCode, header},
};
use windows_sys::Win32::{
    Foundation::INVALID_HANDLE_VALUE,
    Storage::FileSystem::{FindClose, FindFirstFileW, WIN32_FIND_DATAW},
};

/// 仅对受信任的本机应用与调试开发源回显 Origin，发布版禁止 localhost 跨域回显。
pub(crate) fn allowed_origin(request: &Request<Vec<u8>>) -> String {
    if let Some(origin) = request
        .headers()
        .get(header::ORIGIN)
        .and_then(|value| value.to_str().ok())
    {
        let is_tauri_origin = origin == "http://tauri.localhost"
            || origin == "https://tauri.localhost"
            || origin == "tauri://localhost";
        let is_dev_localhost = cfg!(debug_assertions)
            && origin
                .strip_prefix("http://localhost:")
                .or_else(|| origin.strip_prefix("http://127.0.0.1:"))
                .is_some_and(|port| !port.is_empty() && port.bytes().all(|b| b.is_ascii_digit()));
        if is_tauri_origin || is_dev_localhost {
            return origin.to_owned();
        }
    }
    "http://tauri.localhost".into()
}

/// 构建带受限 CORS 头与 `X-Content-Type-Options: nosniff` 的自定义协议响应对象。
pub(crate) fn build_response(
    status: StatusCode,
    origin: &str,
    mime: &str,
    cache_control: &str,
    body: Vec<u8>,
) -> Response<Vec<u8>> {
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, mime)
        .header(header::X_CONTENT_TYPE_OPTIONS, "nosniff")
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, origin)
        .header(header::ACCESS_CONTROL_ALLOW_METHODS, "GET, HEAD, OPTIONS")
        .header(header::CACHE_CONTROL, cache_control)
        .body(body)
        .unwrap_or_else(|_| Response::new(Vec::new()))
}

/// 处理 OPTIONS 预检并拦截非 GET/HEAD 请求；合法只读请求返回 `(head_only, responder)`。
pub(crate) fn check_read_method(
    request: &Request<Vec<u8>>,
    origin: &str,
    responder: UriSchemeResponder,
) -> Option<(bool, UriSchemeResponder)> {
    if request.method() == Method::OPTIONS {
        responder.respond(build_response(
            StatusCode::NO_CONTENT,
            origin,
            "text/plain",
            "no-cache",
            Vec::new(),
        ));
        return None;
    }
    if request.method() != Method::GET && request.method() != Method::HEAD {
        responder.respond(build_response(
            StatusCode::METHOD_NOT_ALLOWED,
            origin,
            "text/plain; charset=utf-8",
            "no-cache",
            b"method not allowed".to_vec(),
        ));
        return None;
    }
    Some((request.method() == Method::HEAD, responder))
}

/// 判断文件元数据是否为符号链接或 Windows NTFS 重解析点（防链接逃逸）。
pub(crate) fn is_symlink_or_reparse(meta: &fs::Metadata) -> bool {
    meta.file_type().is_symlink() || (meta.file_attributes() & 0x400 != 0)
}

/// 判断 NTFS 重解析点标签是否属于 Windows Cloud Files / OneDrive 按需同步目录。
pub(crate) fn is_cloud_reparse_tag(tag: u32) -> bool {
    // Microsoft 公开标签：IO_REPARSE_TAG_CLOUD_ROOT (0x8000001A)、IO_REPARSE_TAG_ONEDRIVE (0x80000021)、
    // IO_REPARSE_TAG_CLOUD / CLOUD_1..F (0x9000001A..0x9000F01A)。
    tag == 0x8000_001A || tag == 0x8000_0021 || (tag & 0xFFFF_0FFF) == 0x9000_001A
}

/// 通过 Win32 `FindFirstFileW` 读取重解析点的 `dwReserved0` 标签；读取失败时返回 `None`（默认按拒绝处理）。
fn read_reparse_tag(path: &Path) -> Option<u32> {
    let raw = path.to_string_lossy();
    let trimmed = raw.trim_end_matches(['\\', '/']);
    let wide: Vec<u16> = std::ffi::OsStr::new(trimmed)
        .encode_wide()
        .chain(Some(0))
        .collect();
    // SAFETY: WIN32_FIND_DATAW 为纯 Win32 POD 结构体，全零初始化完全合法。
    let mut data: WIN32_FIND_DATAW = unsafe { std::mem::zeroed() };
    // SAFETY: wide 为以空字符结尾的 UTF-16 路径指针，data 为本栈帧有效的 WIN32_FIND_DATAW 结构体；成功后立即 FindClose。
    let handle = unsafe { FindFirstFileW(wide.as_ptr(), &mut data) };
    if handle == INVALID_HANDLE_VALUE {
        return None;
    }
    // SAFETY: handle 已确认为有效查找句柄且仅关闭一次。
    unsafe {
        FindClose(handle);
    }
    Some(data.dwReserved0)
}

/// 校验用户所选目录的祖先节点是否为禁止穿越的符号链接、NTFS 目录联接或未知重解析点；
/// 仅放行 Windows OneDrive / Cloud Files 按需同步云目录标签，其余全部默认拒绝（fail-closed）。
pub(crate) fn is_forbidden_ancestor_reparse(path: &Path, meta: &fs::Metadata) -> bool {
    if meta.file_type().is_symlink() {
        return true;
    }
    if (meta.file_attributes() & 0x400) == 0 {
        return false;
    }
    !read_reparse_tag(path).is_some_and(is_cloud_reparse_tag)
}

#[cfg(test)]
#[path = "protocol_utils_tests.rs"]
mod tests;
