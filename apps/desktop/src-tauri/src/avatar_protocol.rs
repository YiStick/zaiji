// 提供受限只读协议 avatar://（Windows WebView2 下访问 http://avatar.localhost/<sha256>.<ext>），
// 仅映射 app_local_data_dir/avatars/<64位小写十六进制>.<png|jpg|webp>，零目录穿越。
use crate::protocol_utils::{
    allowed_origin, build_response, canonicalize_safe_protocol_root, check_read_method,
    is_forbidden_file_reparse, read_bounded_protocol_file,
};
use std::{
    fs,
    path::{Path, PathBuf},
};
use tauri::{
    Manager, UriSchemeContext, UriSchemeResponder,
    http::{Request, StatusCode},
};

#[cfg(test)]
#[path = "avatar_protocol_tests.rs"]
mod tests;

/// 单张缓存角色头像最大允许协议读取体积（8 MiB）。
pub(crate) const MAX_AVATAR_PROTOCOL_BYTES: u64 = 8 * 1024 * 1024;

/// 严格校验 URI 路径是否为单个 `<64位小写十六进制>.<png|jpg|webp>` 文件名，并返回对应 MIME。
pub(crate) fn parse_avatar_filename(uri_path: &str) -> Option<(&str, &'static str)> {
    let name = uri_path.strip_prefix('/').unwrap_or(uri_path);
    if name.is_empty()
        || name.contains('/')
        || name.contains('\\')
        || name.contains(':')
        || name.contains('\0')
        || name.contains('%')
    {
        return None;
    }
    let (stem, ext) = name.split_once('.')?;
    if stem.len() != 64 || !stem.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f')) {
        return None;
    }
    let mime = match ext {
        "png" => "image/png",
        "jpg" => "image/jpeg",
        "webp" => "image/webp",
        _ => return None,
    };
    Some((name, mime))
}

/// 解析并校验缓存头像文件路径，拦截符号链接、NTFS 目录联接及目录越界。
pub(crate) fn resolve_avatar_file(
    base_dir: &Path,
    uri_path: &str,
) -> Result<(PathBuf, &'static str), String> {
    let (filename, mime) =
        parse_avatar_filename(uri_path).ok_or_else(|| "角色头像路径格式无效。".to_string())?;
    let canonical_root = canonicalize_safe_protocol_root(base_dir, "角色头像缓存目录不存在。")?;
    let candidate = base_dir.join(filename);
    let meta = fs::symlink_metadata(&candidate).map_err(|_| "角色头像文件不存在。".to_string())?;
    if is_forbidden_file_reparse(&candidate, &meta) {
        return Err("拒绝通过符号链接或重解析点读取角色头像。".into());
    }
    let canonical_target =
        fs::canonicalize(&candidate).map_err(|_| "角色头像文件不可读。".to_string())?;
    if !canonical_target.starts_with(&canonical_root) || !canonical_target.is_file() {
        return Err("角色头像路径越界。".into());
    }
    Ok((canonical_target, mime))
}

/// 异步响应 `avatar://` 请求，磁盘读取放至阻塞线程池不阻塞主界面线程。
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
        let Ok(user_data) = app.path().app_local_data_dir() else {
            responder.respond(build_response(
                StatusCode::INTERNAL_SERVER_ERROR,
                &origin,
                "text/plain; charset=utf-8",
                "no-cache",
                b"avatar cache dir unavailable".to_vec(),
            ));
            return;
        };
        let base_dir = user_data.join("avatars");
        let (resolved, mime) = match resolve_avatar_file(&base_dir, &uri_path) {
            Ok(hit) => hit,
            Err(message) => {
                let status = if message.contains("不存在") {
                    StatusCode::NOT_FOUND
                } else {
                    StatusCode::FORBIDDEN
                };
                responder.respond(build_response(
                    status,
                    &origin,
                    "text/plain; charset=utf-8",
                    "no-cache",
                    message.into_bytes(),
                ));
                return;
            }
        };
        let cache = "public, max-age=31536000, immutable";
        if head_only {
            match fs::symlink_metadata(&resolved) {
                Ok(m) if m.len() > MAX_AVATAR_PROTOCOL_BYTES => responder.respond(build_response(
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
        match read_bounded_protocol_file(&resolved, MAX_AVATAR_PROTOCOL_BYTES) {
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
