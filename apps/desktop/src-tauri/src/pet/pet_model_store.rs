// 管理已安装桌崽 3D 模型清单、meta.json 归属强验、安全目录落盘切换与删除同步。
#[rustfmt::skip]
use crate::{
    desktop_pet::{PetControl, disable_if_running_locked}, pet_model_download_guard::PetDownloadState,
    pet_character::{DEFAULT_PET_CHARACTER_ID, apply_character_locked, preference_path, read_character_at, validate_model_id},
    protocol_utils::{is_forbidden_ancestor_reparse, is_forbidden_file_reparse}, win_security::ensure_safe_local_dir,
};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    io::ErrorKind,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, State, WebviewWindow};
use zaiji_multi_launch::storage::safe_remove::safe_remove_tree;

pub(crate) const META_FILE_NAME: &str = "meta.json";
const MAX_META_BYTES: u64 = 65_536;

/// 已安装桌崽模型元信息；与前端 TypeScript 保持 camelCase 契约一致。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct InstalledPetModel {
    pub id: String,
    pub version: String,
    pub size_bytes: u64,
    pub sha256: String,
    pub source: String,
    pub installed_at: String,
}

/// 解析当前生效的桌崽模型安装根目录。
#[rustfmt::skip]
pub(crate) fn models_root(app: &AppHandle) -> Result<PathBuf, String> { crate::pet_model_dir::resolve_pet_models_root(app) }
/// 解析当前生效的桌崽模型 `.staging` 暂存目录。
#[rustfmt::skip]
pub(crate) fn staging_root(app: &AppHandle) -> Result<PathBuf, String> { Ok(models_root(app)?.join(".staging")) }

/// 原子写入模型目录内的 `meta.json`。
pub(crate) fn write_meta_atomic(dir: &Path, meta: &InstalledPetModel) -> Result<(), String> {
    let (path, tmp) = (dir.join(META_FILE_NAME), dir.join("meta.json.tmp"));
    let bytes = serde_json::to_vec_pretty(meta).map_err(|error| error.to_string())?;
    fs::write(&tmp, bytes).map_err(|error| format!("无法写入模型元信息：{error}"))?;
    fs::rename(&tmp, &path).map_err(|error| format!("无法提交模型元信息：{error}"))
}

/// 核验目标路径若已存在则确属合法桌崽模型目录（实体目录 + 普通文件 `meta.json` 且 `id == expected_id`）；不存在返回 `Ok(None)`。
pub(crate) fn read_verified_owned_meta(
    dir: &Path,
    expected_id: &str,
) -> Result<Option<InstalledPetModel>, String> {
    let dir_meta = match fs::symlink_metadata(dir) {
        Ok(m) => m,
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(format!("无法核验模型目录状态：{e}")),
    };
    if !dir_meta.is_dir() || is_forbidden_ancestor_reparse(dir, &dir_meta) {
        return Err(format!(
            "目标路径「{expected_id}」不是合法的桌崽模型实体目录，已拒绝操作。"
        ));
    }
    let mp = dir.join(META_FILE_NAME);
    #[rustfmt::skip]
    let parsed = fs::symlink_metadata(&mp).ok()
        .filter(|m| m.is_file() && m.len() <= MAX_META_BYTES && !is_forbidden_file_reparse(&mp, m))
        .and_then(|_| fs::read(&mp).ok())
        .and_then(|b| serde_json::from_slice::<InstalledPetModel>(&b).ok())
        .filter(|m| m.id == expected_id);
    #[rustfmt::skip]
    let res = parsed.map(Some).ok_or_else(|| format!("目录「{expected_id}」缺少匹配的桌崽模型归属元信息（meta.json），为保护您的数据已拒绝操作。"));
    res
}

/// 核验目标模型目录若已存在则确属匹配 `expected_id` 的受管桌崽目录。
#[rustfmt::skip]
pub(crate) fn verify_owned_model_dir_if_exists(dir: &Path, expected_id: &str) -> Result<bool, String> {
    read_verified_owned_meta(dir, expected_id).map(|m| m.is_some())
}

/// 扫描给定模型根目录，读取全部归属核验通过的已安装模型 `meta.json` 并按 id 排序返回。
pub(crate) fn read_installed_in(root: &Path) -> Result<Vec<InstalledPetModel>, String> {
    if !root.exists() {
        return Ok(Vec::new());
    }
    let mut items = Vec::new();
    for entry in fs::read_dir(root).map_err(|error| format!("无法读取模型目录：{error}"))?
    {
        let entry = entry.map_err(|error| format!("遍历模型目录失败：{error}"))?;
        let name = entry.file_name();
        let Some(id) = name.to_str() else { continue };
        if !id.starts_with('.')
            && validate_model_id(id).is_ok()
            && let Ok(Some(meta)) = read_verified_owned_meta(&entry.path(), id)
        {
            items.push(meta);
        }
    }
    items.sort_by(|a, b| a.id.cmp(&b.id));
    Ok(items)
}

/// 将暂存目录原子切换为正式模型目录（覆盖前强验既有目录归属）；切换失败时自动回滚旧版本目录。
#[rustfmt::skip]
pub(crate) fn commit_staged_model(root: &Path, model_id: &str, staged_dir: &Path) -> Result<(), String> {
    validate_model_id(model_id)?;
    ensure_safe_local_dir(root)?;
    let (staging, target) = (root.join(".staging"), root.join(model_id));
    ensure_safe_local_dir(&staging)?;
    let backup = if verify_owned_model_dir_if_exists(&target, model_id)? {
        let stamp = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis();
        let old_path = staging.join(format!("{model_id}.old-{stamp}"));
        fs::rename(&target, &old_path).map_err(|error| format!("无法备份旧版模型目录（可能正在占用）：{error}"))?;
        Some(old_path)
    } else { None };
    if let Err(error) = fs::rename(staged_dir, &target) {
        if let Some(old_path) = backup { let _ = fs::rename(&old_path, &target); }
        return Err(format!("无法切换已解压模型目录：{error}"));
    }
    if let Some(old_path) = backup { let _ = safe_remove_tree(&old_path, &staging); }
    Ok(())
}

/// Tauri 命令：在阻塞线程池解析存储根目录并枚举已安装桌崽模型清单（零异步工作线程阻塞）。
#[rustfmt::skip]
#[tauri::command]
pub(crate) async fn list_installed_pet_models(app: AppHandle) -> Result<Vec<InstalledPetModel>, String> {
    tauri::async_runtime::spawn_blocking(move || read_installed_in(&models_root(&app)?))
        .await.map_err(|error| format!("读取已安装桌崽模型清单任务中止：{error}"))?
}

/// 删除单个模型后的当前活跃形象处置动作。
#[derive(Debug, PartialEq, Eq)]
#[rustfmt::skip]
pub(crate) enum PostRemoveAction { KeepCurrent, SwitchTo(String), ClearAndDisable }

/// 在剩余已安装模型中选择优先回退形象（优先默认 `shiranui`，其次按排序首项）。
#[rustfmt::skip]
pub(crate) fn select_fallback_character(remaining: &[InstalledPetModel]) -> Option<&str> {
    remaining.iter().find(|item| item.id == DEFAULT_PET_CHARACTER_ID).or_else(|| remaining.first()).map(|item| item.id.as_str())
}

/// 先强验 `model_id` 与 `target/meta.json` 归属（绝不误删非桌崽目录）并读取活跃角色，再安全删除目标目录。
pub(crate) fn remove_model_with_pref_in(
    root: &Path,
    pref_path: &Path,
    model_id: &str,
) -> Result<PostRemoveAction, String> {
    validate_model_id(model_id)?;
    let target = root.join(model_id);
    let exists_owned = verify_owned_model_dir_if_exists(&target, model_id)?;
    let current = read_character_at(pref_path, Some(root)).unwrap_or_default();
    if exists_owned {
        safe_remove_tree(&target, root).map_err(|error| format!("无法删除模型文件：{error}"))?;
    }
    if current != model_id {
        return Ok(PostRemoveAction::KeepCurrent);
    }
    let remaining = read_installed_in(root)?;
    #[rustfmt::skip]
    let act = select_fallback_character(&remaining).map_or(PostRemoveAction::ClearAndDisable, |next| PostRemoveAction::SwitchTo(next.to_owned()));
    Ok(act)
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
    #[rustfmt::skip]
    let action = tauri::async_runtime::spawn_blocking(move || remove_model_with_pref_in(&root, &pref, &id))
        .await.map_err(|error| format!("删除桌崽模型任务中止：{error}"))??;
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
