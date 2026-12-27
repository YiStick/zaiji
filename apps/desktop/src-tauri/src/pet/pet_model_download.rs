// 桌崽 3D 模型异步下载编排命令：强绑定已验签清单摘要、续传下载、分段取消复检、解包与原子提交。
use crate::{
    pet_catalog_fetch::VerifiedPetCatalogState,
    pet_character::validate_model_id,
    pet_model_archive::{extract_zip_safe, sha256_file},
    pet_model_download_guard::{PartMeta, PetDownloadState, read_part_meta, write_part_meta},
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
use tauri::{AppHandle, State, WebviewWindow, ipc::Channel};
use zaiji_multi_launch::storage::safe_remove::safe_remove_tree;

/// 前端发起模型下载命令的参数结构（camelCase 契约）。
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct DownloadPetModelInput {
    pub model_id: String,
    pub url: String,
    pub sha256: String,
    pub version: String,
    pub max_bytes: Option<u64>,
}

/// 异步下载、强制比对后端已验签清单 SHA-256、安全解包并原子安装指定桌崽 3D 模型。
#[tauri::command]
pub(crate) async fn download_pet_model(
    window: WebviewWindow,
    app: AppHandle,
    state: State<'_, PetDownloadState>,
    verified_catalog: State<'_, VerifiedPetCatalogState>,
    input: DownloadPetModelInput,
    on_event: Channel<PetDownloadProgress>,
) -> Result<InstalledPetModel, String> {
    crate::window_acl::require_main_window(&window)?;
    let model_id = input.model_id.trim().to_owned();
    let (parsed_url, expected_sha256, version, max_bytes) = verified_catalog.authorize_download(
        &model_id,
        &input.url,
        &input.sha256,
        &input.version,
        input.max_bytes,
    )?;
    let guard = state.try_begin(&model_id)?;

    let (root, staging) = (models_root(&app)?, staging_root(&app)?);
    fs::create_dir_all(&staging).map_err(|e| format!("无法创建下载暂存目录：{e}"))?;
    let part_path = staging.join(format!("{model_id}.part"));
    let meta_path = staging.join(format!("{model_id}.part.meta"));
    let expected_meta = PartMeta {
        url: parsed_url.as_str().to_owned(),
        sha256: expected_sha256.clone(),
    };
    let resume_offset = read_part_meta(&meta_path)
        .filter(|saved| saved == &expected_meta)
        .map_or_else(
            || {
                let _ = fs::remove_file(&part_path);
                0
            },
            |_| {
                fs::metadata(&part_path)
                    .map_or(0, |m| m.len())
                    .min(max_bytes)
            },
        );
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
    if guard.is_cancelled() {
        return Err("已取消下载。".into());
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
    let (zip_for_extract, dest_for_extract) = (part_path.clone(), extract_dir.clone());
    let size_bytes = match tauri::async_runtime::spawn_blocking(move || {
        extract_zip_safe(&zip_for_extract, &dest_for_extract, None)
    })
    .await
    .map_err(|error| format!("解压任务异常中止：{error}"))?
    {
        Ok(size) => size,
        Err(error) => {
            let _ = safe_remove_tree(&extract_dir, &staging);
            return Err(error);
        }
    };
    if let Err(cancel_err) = guard.try_enter_commit() {
        let _ = safe_remove_tree(&extract_dir, &staging);
        return Err(cancel_err);
    }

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

/// 取消指定模型的活跃下载；未处于下载中或已进入最终提交阶段时诚实返回 false。
#[tauri::command]
pub(crate) fn cancel_pet_model_download(
    window: WebviewWindow,
    model_id: String,
    state: State<'_, PetDownloadState>,
) -> Result<bool, String> {
    crate::window_acl::require_main_window(&window)?;
    let id = model_id.trim();
    validate_model_id(id)?;
    state.cancel(id)
}
