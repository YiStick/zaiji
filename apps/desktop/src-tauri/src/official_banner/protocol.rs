//! 受限只读协议 `zaiji-banner://`：仅流式返回本地绘卷缓存目录中的已校验图像。

use crate::protocol_utils::{
    allowed_origin, build_response, canonicalize_safe_protocol_root, check_read_method,
    is_forbidden_file_reparse, read_bounded_protocol_file,
};
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{
    Manager, UriSchemeContext, UriSchemeResponder,
    http::{Request, StatusCode},
};

const BACKSLASH: char = 92 as char;
const NUL_CHAR: char = 0 as char;
/// 单张官网绘卷最大允许协议读取体积（16 MiB）。
pub(crate) const MAX_BANNER_PROTOCOL_BYTES: u64 = 16 * 1024 * 1024;

/// 按文件扩展名返回白名单位图 MIME；拒绝 SVG 与任何非图像扩展名。
pub(crate) fn banner_content_type(path: &Path) -> Option<&'static str> {
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    match ext.as_str() {
        "png" => Some("image/png"),
        "webp" => Some("image/webp"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        _ => None,
    }
}

/// 严格校验 `zaiji-banner` 请求路径，防路径穿越、绝对路径、符号链接与重解析点。
pub(crate) fn resolve_banner_file(
    banners_dir: &Path,
    uri_path: &str,
) -> Result<(PathBuf, &'static str), String> {
    let name = uri_path.trim_start_matches('/');
    if name.is_empty()
        || name.len() > 96
        || name.contains('/')
        || name.contains(BACKSLASH)
        || name.contains(':')
        || name.contains('%')
        || name.contains("..")
        || name.contains(NUL_CHAR)
        || name.chars().any(char::is_control)
    {
        return Err("绘卷资源路径包含非法字符。".into());
    }

    let candidate = banners_dir.join(name);
    let Some(mime) = banner_content_type(&candidate) else {
        return Err("不允许读取该扩展名的绘卷文件。".into());
    };

    let canonical_root = canonicalize_safe_protocol_root(banners_dir, "绘卷缓存目录不存在。")?;
    let meta = fs::symlink_metadata(&candidate).map_err(|_| "绘卷图像不存在。".to_string())?;
    if is_forbidden_file_reparse(&candidate, &meta) {
        return Err("拒绝通过符号链接或重解析点读取绘卷图像。".into());
    }
    let canonical_file =
        fs::canonicalize(&candidate).map_err(|_| "绘卷图像不可读。".to_string())?;
    if !canonical_file.starts_with(&canonical_root) || !canonical_file.is_file() {
        return Err("绘卷图像路径越界。".into());
    }
    Ok((canonical_file, mime))
}

/// 异步响应 `zaiji-banner://` 本地原画请求，零 Base64 膨胀。
pub(crate) fn handle<R: tauri::Runtime>(
    ctx: UriSchemeContext<'_, R>,
    request: Request<Vec<u8>>,
    responder: UriSchemeResponder,
) {
    let origin = allowed_origin(&request);
    let Some((head_only, responder)) = check_read_method(&request, &origin, responder) else {
        return;
    };
    let uri_path = request.uri().path().to_owned();
    let app = ctx.app_handle().clone();

    tauri::async_runtime::spawn_blocking(move || {
        let Ok(local_data) = app.path().app_local_data_dir() else {
            responder.respond(build_response(
                StatusCode::INTERNAL_SERVER_ERROR,
                &origin,
                "text/plain; charset=utf-8",
                "no-cache",
                b"banner cache dir unavailable".to_vec(),
            ));
            return;
        };
        let banners_dir = local_data.join("banners");
        let (resolved, mime) = match resolve_banner_file(&banners_dir, &uri_path) {
            Ok(hit) => hit,
            Err(msg) => {
                let status = if msg.contains("不存在") {
                    StatusCode::NOT_FOUND
                } else {
                    StatusCode::FORBIDDEN
                };
                responder.respond(build_response(
                    status,
                    &origin,
                    "text/plain; charset=utf-8",
                    "no-cache",
                    msg.into_bytes(),
                ));
                return;
            }
        };
        let cache = "public, max-age=31536000, immutable";
        if head_only {
            match fs::symlink_metadata(&resolved) {
                Ok(m) if m.len() > MAX_BANNER_PROTOCOL_BYTES => responder.respond(build_response(
                    StatusCode::PAYLOAD_TOO_LARGE,
                    &origin,
                    "text/plain; charset=utf-8",
                    "no-cache",
                    b"payload too large".to_vec(),
                )),
                _ => responder.respond(build_response(
                    StatusCode::OK,
                    &origin,
                    mime,
                    cache,
                    Vec::new(),
                )),
            }
            return;
        }
        match read_bounded_protocol_file(&resolved, MAX_BANNER_PROTOCOL_BYTES) {
            Ok(bytes) => {
                responder.respond(build_response(StatusCode::OK, &origin, mime, cache, bytes))
            }
            Err(status) => responder.respond(build_response(
                status,
                &origin,
                "text/plain; charset=utf-8",
                "no-cache",
                b"read rejected".to_vec(),
            )),
        }
    });
}
