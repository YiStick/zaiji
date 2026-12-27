// 管理已安装桌崽 3D 模型清单、原子落盘切换与删除同步。
use crate::{
    desktop_pet::{PetControl, disable_if_running_locked},
    pet_character::{
        DEFAULT_PET_CHARACTER_ID, apply_character_locked, preference_path, read_character_at,
        validate_model_id,
    },
    pet_model_download_guard::PetDownloadState,
    protocol_utils::{is_forbidden_ancestor_reparse, is_forbidden_file_reparse},
};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, State, WebviewWindow};
use zaiji_multi_launch::storage::safe_remove::safe_remove_tree;

// 每个已安装模型目录下的元信息文件名。
pub(crate) const META_FILE_NAME: &str = "meta.json";

/// 已安装桌崽模型元信息；与前端 TypeScript 保持 camelCase 契约一致。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct InstalledPetModel {
    // 唯一动态模型标识（匹配 ^[a-z0-9][a-z0-9_-]{0,63}$）。
    pub id: String,
    // 模型包版本号（如 2026.05.01 或 dev-local）。
    pub version: String,
    // 模型目录实际占用的磁盘字节数。
    pub size_bytes: u64,
    // 模型 ZIP 包或本地素材集合的 SHA-256 小写十六进制摘要。
    pub sha256: String,
    // 来源标识（github-release / mirror / local-dev 等）。
    pub source: String,
    // 安装完成的 UTC ISO-8601 时间戳。
    pub installed_at: String,
}

/// 获取当前生效的桌崽模型根目录（支持默认与用户自定义目录）。
pub(crate) fn models_root(app: &AppHandle) -> Result<PathBuf, String> {
    crate::pet_model_dir::resolve_pet_models_root(app)
}

/// 获取模型下载与解包暂存目录 `app_data_dir()/pet-models/.staging`。
pub(crate) fn staging_root(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(models_root(app)?.join(".staging"))
}

/// 原子写入模型目录内的 `meta.json`。
pub(crate) fn write_meta_atomic(dir: &Path, meta: &InstalledPetModel) -> Result<(), String> {
    let path = dir.join(META_FILE_NAME);
    let tmp = dir.join("meta.json.tmp");
    let bytes = serde_json::to_vec_pretty(meta).map_err(|error| error.to_string())?;
    fs::write(&tmp, bytes).map_err(|error| format!("无法写入模型元信息：{error}"))?;
    fs::rename(&tmp, &path).map_err(|error| format!("无法提交模型元信息：{error}"))
}

/// 扫描给定模型根目录，读取全部合法已安装模型的 `meta.json` 并按 id 排序返回。
pub(crate) fn read_installed_in(root: &Path) -> Result<Vec<InstalledPetModel>, String> {
    if !root.exists() {
        return Ok(Vec::new());
    }
    let mut items = Vec::new();
    let entries = fs::read_dir(root).map_err(|error| format!("无法读取模型目录：{error}"))?;
    for entry in entries {
        let entry = entry.map_err(|error| format!("遍历模型目录失败：{error}"))?;
        let name = entry.file_name();
        let Some(id) = name.to_str() else {
            continue;
        };
        if id.starts_with('.') || validate_model_id(id).is_err() {
            continue;
        }
        let dir = entry.path();
        if !fs::symlink_metadata(&dir)
            .is_ok_and(|m| m.is_dir() && !is_forbidden_ancestor_reparse(&dir, &m))
        {
            continue;
        }
        let meta_path = dir.join(META_FILE_NAME);
        if !fs::symlink_metadata(&meta_path)
            .is_ok_and(|m| m.is_file() && !is_forbidden_file_reparse(&meta_path, &m))
        {
            continue;
        }
        let Ok(bytes) = fs::read(&meta_path) else {
            continue;
        };
        let Ok(mut meta) = serde_json::from_slice::<InstalledPetModel>(&bytes) else {
            continue;
        };
        if meta.id != id {
            meta.id = id.to_owned();
        }
        items.push(meta);
    }
    items.sort_by(|a, b| a.id.cmp(&b.id));
    Ok(items)
}

/// 将暂存目录原子切换为正式模型目录；覆盖升级失败时自动回滚旧版本目录。
pub(crate) fn commit_staged_model(
    root: &Path,
    model_id: &str,
    staged_dir: &Path,
) -> Result<(), String> {
    validate_model_id(model_id)?;
    fs::create_dir_all(root).map_err(|error| format!("无法创建模型根目录：{error}"))?;
    let staging = root.join(".staging");
    fs::create_dir_all(&staging).map_err(|error| format!("无法创建暂存目录：{error}"))?;
    let target = root.join(model_id);
    let backup = if target.exists() {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis();
        let old_path = staging.join(format!("{model_id}.old-{stamp}"));
        fs::rename(&target, &old_path)
            .map_err(|error| format!("无法备份旧版模型目录（可能正在占用）：{error}"))?;
        Some(old_path)
    } else {
        None
    };
    if let Err(error) = fs::rename(staged_dir, &target) {
        if let Some(old_path) = backup {
            let _ = fs::rename(&old_path, &target);
        }
        return Err(format!("无法切换已解压模型目录：{error}"));
    }
    if let Some(old_path) = backup {
        let _ = safe_remove_tree(&old_path, &staging);
    }
    Ok(())
}

/// 列出本机 `app_data_dir()/pet-models` 下所有已安装桌崽模型。
#[tauri::command]
pub(crate) fn list_installed_pet_models(app: AppHandle) -> Result<Vec<InstalledPetModel>, String> {
    let root = models_root(&app)?;
    read_installed_in(&root)
}

/// 删除模型后针对当前活跃桌崽应执行的后续同步动作。
#[derive(Debug, PartialEq, Eq)]
pub(crate) enum PostRemoveAction {
    // 被删模型不是当前活跃角色，保持现状。
    KeepCurrent,
    // 当前活跃角色被删除，需切换至指定剩余已安装模型。
    SwitchTo(String),
    // 当前活跃角色被删除且无剩余模型，清空选中并关闭桌宠。
    ClearAndDisable,
}

/// 删除当前活跃模型后从剩余已安装模型中选择回退角色：优先默认角色，否则取字典序首个。
pub(crate) fn select_fallback_character(remaining: &[InstalledPetModel]) -> Option<&str> {
    remaining
        .iter()
        .find(|item| item.id == DEFAULT_PET_CHARACTER_ID)
        .or_else(|| remaining.first())
        .map(|item| item.id.as_str())
}

/// 先解析当前活跃角色再删除目标目录，防止无配置文件时默认 `shiranui` 回退因目录先删而失效。
pub(crate) fn remove_model_with_pref_in(
    root: &Path,
    pref_path: &Path,
    model_id: &str,
) -> Result<PostRemoveAction, String> {
    let current = read_character_at(pref_path, Some(root)).unwrap_or_default();
    let target = root.join(model_id);
    if target.exists() {
        safe_remove_tree(&target, root).map_err(|error| format!("无法删除模型文件：{error}"))?;
    }
    if current != model_id {
        return Ok(PostRemoveAction::KeepCurrent);
    }
    let remaining = read_installed_in(root)?;
    if let Some(next_id) = select_fallback_character(&remaining) {
        Ok(PostRemoveAction::SwitchTo(next_id.to_owned()))
    } else {
        Ok(PostRemoveAction::ClearAndDisable)
    }
}

/// 异步删除指定已安装模型（在 Tokio 线程等待 `PetControl` 避免阻塞主 UI 线程）；若正处于活跃角色则自动回退或关闭桌宠。
#[tauri::command]
pub(crate) async fn remove_pet_model(
    window: WebviewWindow,
    app: AppHandle,
    control: State<'_, PetControl>,
    downloads: State<'_, PetDownloadState>,
    model_id: String,
) -> Result<(), String> {
    crate::window_acl::require_main_window(&window)?;
    let id = model_id.trim().to_owned();
    validate_model_id(&id)?;
    if downloads.is_active(&id)? {
        return Err("该式神模型正在下载中，请先取消下载后再删除。".into());
    }
    let _guard = control.0.lock().await;
    let (root, pref) = (models_root(&app)?, preference_path(&app)?);
    let action =
        tauri::async_runtime::spawn_blocking(move || remove_model_with_pref_in(&root, &pref, &id))
            .await
            .map_err(|error| format!("删除桌崽模型任务中止：{error}"))??;
    match action {
        PostRemoveAction::KeepCurrent => {}
        PostRemoveAction::SwitchTo(next_id) => apply_character_locked(&app, &next_id)?,
        PostRemoveAction::ClearAndDisable => {
            apply_character_locked(&app, "")?;
            disable_if_running_locked(&app)?;
        }
    }
    Ok(())
}

#[cfg(test)]
#[path = "pet_model_store_tests.rs"]
mod tests;
