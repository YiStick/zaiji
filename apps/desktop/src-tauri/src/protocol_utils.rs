// 受限只读自定义协议公共辅助：CORS 白名单、响应构造、只读方法门控、重解析点与基目录联接校验及有界文件读取。
use std::{
    fs::{self, File},
    io::Read,
    os::windows::{ffi::OsStrExt, fs::MetadataExt},
    path::{Path, PathBuf},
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

/// 判断文件元数据是否为符号链接或任意 Windows NTFS 重解析点。
pub(crate) fn is_symlink_or_reparse(meta: &fs::Metadata) -> bool {
    meta.file_type().is_symlink() || (meta.file_attributes() & 0x400 != 0)
}

/// 判断 NTFS 重解析点标签是否属于 Windows Cloud Files / OneDrive 按需同步节点。
pub(crate) fn is_cloud_reparse_tag(tag: u32) -> bool {
    tag == 0x8000_001A || tag == 0x8000_0021 || (tag & 0xFFFF_0FFF) == 0x9000_001A
}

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

/// 校验目录祖先节点是否为禁止穿越的符号链接、NTFS 目录联接或未知重解析点（仅放行 OneDrive/Cloud Files 标签）。
pub(crate) fn is_forbidden_ancestor_reparse(path: &Path, meta: &fs::Metadata) -> bool {
    if meta.file_type().is_symlink() {
        return true;
    }
    if (meta.file_attributes() & 0x400) == 0 {
        return false;
    }
    !read_reparse_tag(path).is_some_and(is_cloud_reparse_tag)
}

/// 校验目标普通文件是否携带受禁符号链接或非云同步重解析标签（放行 OneDrive 云文件，拦截符号链接/联接）。
pub(crate) fn is_forbidden_file_reparse(path: &Path, meta: &fs::Metadata) -> bool {
    is_forbidden_ancestor_reparse(path, meta)
}

/// 逐级核验自定义协议基目录全祖先链无符号链接或目录联接后再规范化，封堵替换基目录联接越界读取。
pub(crate) fn canonicalize_safe_protocol_root(
    base_dir: &Path,
    missing_msg: &str,
) -> Result<PathBuf, String> {
    let raw = base_dir.to_string_lossy();
    if raw.starts_with(r"\\") || raw.starts_with("//") || !base_dir.is_absolute() {
        return Err("资源根目录路径不受支持。".into());
    }
    let root_meta = fs::symlink_metadata(base_dir).map_err(|_| missing_msg.to_owned())?;
    if is_forbidden_ancestor_reparse(base_dir, &root_meta) || !root_meta.is_dir() {
        return Err("拒绝通过符号链接或目录联接访问资源根目录。".into());
    }
    for ancestor in base_dir.ancestors().skip(1) {
        if ancestor
            .to_string_lossy()
            .trim_end_matches(['\\', '/'])
            .len()
            <= 3
        {
            break;
        }
        let meta = fs::symlink_metadata(ancestor).map_err(|_| missing_msg.to_owned())?;
        if is_forbidden_ancestor_reparse(ancestor, &meta) || !meta.is_dir() {
            return Err("拒绝通过符号链接或目录联接访问资源根目录。".into());
        }
    }
    fs::canonicalize(base_dir).map_err(|_| missing_msg.to_owned())
}

/// 以严格字节上限读取协议目标文件；超出 `max_bytes` 返回 `413 Payload Too Large`，防止超大畸形文件耗尽内存。
pub(crate) fn read_bounded_protocol_file(
    path: &Path,
    max_bytes: u64,
) -> Result<Vec<u8>, StatusCode> {
    let meta = fs::symlink_metadata(path).map_err(|_| StatusCode::NOT_FOUND)?;
    if is_forbidden_file_reparse(path, &meta) || !meta.is_file() {
        return Err(StatusCode::FORBIDDEN);
    }
    if meta.len() > max_bytes {
        return Err(StatusCode::PAYLOAD_TOO_LARGE);
    }
    let file = File::open(path).map_err(|_| StatusCode::NOT_FOUND)?;
    let mut buf = Vec::with_capacity((meta.len() as usize).min(4 * 1024 * 1024));
    file.take(max_bytes.saturating_add(1))
        .read_to_end(&mut buf)
        .map_err(|_| StatusCode::NOT_FOUND)?;
    if buf.len() as u64 > max_bytes {
        return Err(StatusCode::PAYLOAD_TOO_LARGE);
    }
    Ok(buf)
}

#[cfg(test)]
#[path = "protocol_utils_tests.rs"]
mod tests;
