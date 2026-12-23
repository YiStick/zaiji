// 桌崽 3D 模型异步下载编排命令：校验、续传下载、SHA-256 核验、解包与原子提交。
use crate::{
    pet_character::validate_model_id,
    pet_model_archive::{extract_zip_safe, normalize_sha256, sha256_file},
    pet_model_download_guard::{
        PartMeta, PetDownloadState, read_part_meta, validate_download_url, write_part_meta,
    },
    pet_model_download_stream::{
        PetDownloadProgress, build_download_client, emit_progress, stream_to_part,
    },
    pet_model_staging::now_utc_iso,
    pet_model_store::{
        InstalledPetModel, commit_staged_model, models_root, staging_root, write_meta_atomic,
    },
};
use serde::Deserialize;
use std::{
    fs,
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, State, ipc::Channel};
use zaiji_multi_launch::storage::safe_remove::safe_remove_tree;

// 下载体积默认上限（200 MiB）与硬上限（500 MiB），避免异常响应占满磁盘。
const DEFAULT_MAX_DOWNLOAD_BYTES: u64 = 200 * 1024 * 1024;
const HARD_MAX_DOWNLOAD_BYTES: u64 = 500 * 1024 * 1024;

/// 前端发起模型下载命令的参数结构（camelCase 契约）。
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct DownloadPetModelInput {
    // 动态式神模型 ID。
    pub model_id: String,
    // 公开 HTTPS 下载地址（支持镜像源与 GitHub Release）。
    pub url: String,
    // 清单提供的 64 位十六进制 SHA-256 期望摘要。
    pub sha256: String,
    // 清单记录的模型包版本号。
    pub version: String,
    // 可选单包下载体积上限（字节）。
    pub max_bytes: Option<u64>,
}

/// 校验下载版本字段，防止异常控制字符或超长内容污染 `meta.json`。
fn validate_version(raw: &str) -> Result<String, String> {
    let version = raw.trim();
    if version.is_empty() || version.len() > 64 || version.chars().any(char::is_control) {
        return Err("模型版本号格式无效。".into());
    }
    Ok(version.to_owned())
}

/// 异步下载、校验 SHA-256、安全解包并原子安装指定桌崽 3D 模型。
#[tauri::command]
pub(crate) async fn download_pet_model(
    app: AppHandle,
    state: State<'_, PetDownloadState>,
    input: DownloadPetModelInput,
    on_event: Channel<PetDownloadProgress>,
) -> Result<InstalledPetModel, String> {
    let model_id = input.model_id.trim().to_owned();
    validate_model_id(&model_id)?;
    let version = validate_version(&input.version)?;
    let expected_sha256 = normalize_sha256(&input.sha256)?;
    let parsed_url = validate_download_url(&input.url)?;
    let max_bytes = input
        .max_bytes
        .unwrap_or(DEFAULT_MAX_DOWNLOAD_BYTES)
        .clamp(1024, HARD_MAX_DOWNLOAD_BYTES);
    let guard = state.try_begin(&model_id)?;

    let root = models_root(&app)?;
    let staging = staging_root(&app)?;
    fs::create_dir_all(&staging).map_err(|error| format!("无法创建下载暂存目录：{error}"))?;
    let part_path = staging.join(format!("{model_id}.part"));
    let meta_path = staging.join(format!("{model_id}.part.meta"));
    let expected_meta = PartMeta {
        url: parsed_url.as_str().to_owned(),
        sha256: expected_sha256.clone(),
    };
    let resume_offset = match read_part_meta(&meta_path) {
        Some(saved) if saved == expected_meta => fs::metadata(&part_path)
            .map(|m| m.len())
            .unwrap_or(0)
            .min(max_bytes),
        _ => {
            let _ = fs::remove_file(&part_path);
            0
        }
    };
    write_part_meta(&meta_path, &expected_meta)?;

    let client = build_download_client()?;
    let downloaded = stream_to_part(
        &client,
        parsed_url.as_str(),
        &part_path,
        resume_offset,
        max_bytes,
        &guard,
        &model_id,
        &on_event,
    )
    .await?;
    if guard.is_cancelled() {
        return Err("已取消下载。".into());
    }

    emit_progress(
        &on_event,
        &model_id,
        "verifying",
        downloaded,
        Some(downloaded),
    );
    let verify_path = part_path.clone();
    let actual_sha256 = tauri::async_runtime::spawn_blocking(move || sha256_file(&verify_path))
        .await
        .map_err(|error| format!("校验任务异常中止：{error}"))??;
    if actual_sha256 != expected_sha256 {
        let _ = fs::remove_file(&part_path);
        let _ = fs::remove_file(&meta_path);
        return Err("模型文件 SHA-256 校验失败，已清理损坏的暂存包，请重试下载。".into());
    }

    emit_progress(
        &on_event,
        &model_id,
        "extracting",
        downloaded,
        Some(downloaded),
    );
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    let extract_dir = staging.join(format!("{model_id}.extract-{stamp}"));
    let zip_for_extract = part_path.clone();
    let dest_for_extract = extract_dir.clone();
    let extracted_size = tauri::async_runtime::spawn_blocking(move || {
        extract_zip_safe(&zip_for_extract, &dest_for_extract, None)
    })
    .await
    .map_err(|error| format!("解压任务异常中止：{error}"))?;
    let size_bytes = match extracted_size {
        Ok(size) => size,
        Err(error) => {
            let _ = safe_remove_tree(&extract_dir, &staging);
            return Err(error);
        }
    };

    let source = parsed_url
        .host_str()
        .unwrap_or("https")
        .to_ascii_lowercase();
    let installed = InstalledPetModel {
        id: model_id.clone(),
        version,
        size_bytes,
        sha256: expected_sha256,
        source,
        installed_at: now_utc_iso(),
    };
    if let Err(error) = write_meta_atomic(&extract_dir, &installed)
        .and_then(|()| commit_staged_model(&root, &model_id, &extract_dir))
    {
        let _ = safe_remove_tree(&extract_dir, &staging);
        return Err(error);
    }
    let _ = fs::remove_file(&part_path);
    let _ = fs::remove_file(&meta_path);
    emit_progress(&on_event, &model_id, "done", downloaded, Some(downloaded));
    Ok(installed)
}

/// 取消指定模型的活跃下载；未处于下载中时安全返回 false。
#[tauri::command]
pub(crate) fn cancel_pet_model_download(
    model_id: String,
    state: State<'_, PetDownloadState>,
) -> Result<bool, String> {
    let id = model_id.trim();
    validate_model_id(id)?;
    state.cancel(id)
}
