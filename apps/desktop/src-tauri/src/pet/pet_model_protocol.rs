// 提供受限只读协议 petmodel://，仅映射 app_data_dir()/pet-models/<model_id>/<rel_path>。
use crate::{
    pet_character::validate_model_id,
    protocol_utils::{
        allowed_origin, build_response, canonicalize_safe_protocol_root, check_read_method,
        is_forbidden_ancestor_reparse, read_bounded_protocol_file,
    },
};
use std::{
    fs,
    path::{Component, Path, PathBuf},
};
use tauri::{
    UriSchemeContext, UriSchemeResponder,
    http::{Request, StatusCode},
};

// 允许经 petmodel:// 读取的模型与贴图扩展名白名单，禁止返回可执行或脚本文件。
pub(crate) const ALLOWED_EXTENSIONS: [&str; 9] = [
    "glb", "gltf", "json", "png", "webp", "jpg", "jpeg", "bin", "tsv",
];
pub(crate) const MAX_PET_TEXT_ASSET_BYTES: u64 = 4 * 1024 * 1024;
pub(crate) const MAX_PET_BINARY_ASSET_BYTES: u64 = 128 * 1024 * 1024;

/// 按文件扩展名返回单文件协议读取字节上限（文本描述 4 MiB，二进制网格与贴图 128 MiB）。
pub(crate) fn max_bytes_for_model_asset(path: &Path) -> u64 {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase);
    match ext.as_deref() {
        Some("json" | "tsv" | "gltf") => MAX_PET_TEXT_ASSET_BYTES,
        _ => MAX_PET_BINARY_ASSET_BYTES,
    }
}

/// 按扩展名返回标准 MIME 类型；不在白名单内的扩展名返回 None 予以拒绝。
pub(crate) fn content_type_for(path: &Path) -> Option<&'static str> {
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    match ext.as_str() {
        "glb" => Some("model/gltf-binary"),
        "gltf" => Some("model/gltf+json"),
        "json" => Some("application/json; charset=utf-8"),
        "png" => Some("image/png"),
        "webp" => Some("image/webp"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "bin" => Some("application/octet-stream"),
        "tsv" => Some("text/tab-separated-values; charset=utf-8"),
        _ => None,
    }
}

/// 解析并严格校验 URI 路径，防路径穿越、绝对路径、目录联接与符号链接越界。
pub(crate) fn resolve_model_file(base_dir: &Path, uri_path: &str) -> Result<PathBuf, String> {
    let trimmed = uri_path.trim_start_matches('/');
    if trimmed.is_empty()
        || trimmed.contains('\0')
        || trimmed.contains('\\')
        || trimmed.contains(':')
    {
        return Err("模型资源路径无效。".into());
    }
    let (model_id, rel_raw) = trimmed
        .split_once('/')
        .ok_or_else(|| "模型资源路径缺少相对文件。".to_string())?;
    validate_model_id(model_id)?;
    let mut relative = PathBuf::new();
    for segment in rel_raw.split('/') {
        if segment.is_empty() || segment == "." || segment == ".." || segment.contains('%') {
            return Err("模型相对路径包含非法片段。".into());
        }
        if segment.chars().any(char::is_control) {
            return Err("模型相对路径包含控制字符。".into());
        }
        relative.push(segment);
    }
    if relative.as_os_str().is_empty()
        || !relative
            .components()
            .all(|part| matches!(part, Component::Normal(_)))
    {
        return Err("模型相对路径越界。".into());
    }
    if content_type_for(&relative).is_none() {
        return Err("不允许读取该扩展名的模型文件。".into());
    }
    let canonical_base = canonicalize_safe_protocol_root(base_dir, "模型存储根目录不存在。")?;
    let model_root = base_dir.join(model_id);
    let root_meta =
        fs::symlink_metadata(&model_root).map_err(|_| "模型目录不存在。".to_string())?;
    if is_forbidden_ancestor_reparse(&model_root, &root_meta) || !root_meta.is_dir() {
        return Err("拒绝通过符号链接或目录联接访问模型根目录。".into());
    }
    let canonical_root =
        fs::canonicalize(&model_root).map_err(|_| "模型目录不存在。".to_string())?;
    if !canonical_root.starts_with(&canonical_base) {
        return Err("模型目录路径越界。".into());
    }
    // 逐段检查路径上不存在符号链接或 NTFS 目录联接（放行 OneDrive 云文件），阻止链接逃逸。
    let mut cursor = model_root;
    for part in relative.components() {
        cursor.push(part.as_os_str());
        let meta = fs::symlink_metadata(&cursor).map_err(|_| "模型文件不存在。".to_string())?;
        if is_forbidden_ancestor_reparse(&cursor, &meta) {
            return Err("拒绝通过符号链接或目录联接读取模型文件。".into());
        }
    }
    let canonical_target = fs::canonicalize(&cursor).map_err(|_| "模型文件不可读。".to_string())?;
    if !canonical_target.starts_with(&canonical_root) || !canonical_target.is_file() {
        return Err("模型文件路径越界。".into());
    }
    Ok(canonical_target)
}

/// 异步响应 `petmodel://` 请求，文件 I/O 放至阻塞线程池不阻塞主界面线程。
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
        let Ok(base) = crate::pet_model_dir::resolve_pet_models_root(&app) else {
            responder.respond(build_response(
                StatusCode::INTERNAL_SERVER_ERROR,
                &origin,
                "text/plain; charset=utf-8",
                "no-cache",
                b"model root unavailable".to_vec(),
            ));
            return;
        };
        let resolved = match resolve_model_file(&base, &uri_path) {
            Ok(path) => path,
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
        let mime = content_type_for(&resolved).unwrap_or("application/octet-stream");
        let max_bytes = max_bytes_for_model_asset(&resolved);
        if head_only {
            match fs::symlink_metadata(&resolved) {
                Ok(m) if m.len() > max_bytes => responder.respond(build_response(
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
                    "no-cache",
                    Vec::new(),
                )),
            }
            return;
        }
        match read_bounded_protocol_file(&resolved, max_bytes) {
            Ok(bytes) => responder.respond(build_response(
                StatusCode::OK,
                &origin,
                mime,
                "no-cache",
                bytes,
            )),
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

#[cfg(test)]
#[path = "pet_model_protocol_tests.rs"]
mod tests;
