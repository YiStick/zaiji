// 统一解析与持久化桌崽模型存储目录，并提供目录查询、系统目录选择与迁移切换命令。
use crate::{
    desktop_pet::PetControl,
    pet_model_download_guard::PetDownloadState,
    pet_model_migrate::migrate_pet_models,
    pet_model_path_check::{ApprovedDirSet, path_key},
};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::{OnceLock, RwLock},
};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;

// 自定义模型存储目录配置文件相对路径（位于 app_data_dir()/settings/pet-model-dir.json）。
const DIR_CONFIG_SUBDIR: &str = "settings";
const DIR_CONFIG_FILE: &str = "pet-model-dir.json";
// 缓存 `(default_root, config_path) -> resolved_root`，避免每次 petmodel:// 请求重读 JSON。
static ROOT_CACHE: OnceLock<RwLock<Option<(PathBuf, PathBuf, PathBuf)>>> = OnceLock::new();
static APPROVED_STORAGE_DIRS: ApprovedDirSet = ApprovedDirSet::new();

/// 持久化到 `settings/pet-model-dir.json` 的配置结构。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PetModelDirConfig {
    custom_dir: Option<String>,
}

/// 返回给前端的当前模型存储目录信息（camelCase 契约）。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PetModelStorageDir {
    pub current_dir: String,
    pub default_dir: String,
    pub is_custom: bool,
}

/// 目录切换与模型迁移完成后的汇总结果（camelCase 契约）。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PetModelMigrationResult {
    pub current_dir: String,
    pub default_dir: String,
    pub is_custom: bool,
    pub migrated_count: usize,
    pub migrated_bytes: u64,
}

/// 获取默认桌崽模型目录 `app_data_dir()/pet-models`。
fn default_pet_models_root<R: tauri::Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|root| root.join("pet-models"))
        .map_err(|error| format!("无法定位默认桌崽模型目录：{error}"))
}

/// 获取目录配置文件路径 `app_data_dir()/settings/pet-model-dir.json`。
fn dir_config_path<R: tauri::Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|root| root.join(DIR_CONFIG_SUBDIR).join(DIR_CONFIG_FILE))
        .map_err(|error| format!("无法定位模型目录配置文件：{error}"))
}

/// 从指定配置文件读取自定义模型目录；缺失或为空时返回 None。
fn read_custom_dir_at(config_path: &Path) -> Result<Option<PathBuf>, String> {
    if !config_path.exists() {
        return Ok(None);
    }
    let bytes = fs::read(config_path).map_err(|e| format!("无法读取模型存储目录配置：{e}"))?;
    let parsed: PetModelDirConfig =
        serde_json::from_slice(&bytes).map_err(|e| format!("模型存储目录配置无法解析：{e}"))?;
    Ok(parsed
        .custom_dir
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(PathBuf::from)
        .filter(|p| p.is_absolute()))
}

/// 原子写入模型存储目录配置（None 表示恢复默认目录）。
pub(crate) fn save_custom_dir_at(
    config_path: &Path,
    custom_dir: Option<&Path>,
) -> Result<(), String> {
    let parent = config_path.parent().ok_or("模型目录配置父路径无效。")?;
    fs::create_dir_all(parent).map_err(|error| format!("无法创建设置目录：{error}"))?;
    let config = PetModelDirConfig {
        custom_dir: custom_dir.map(|path| path.to_string_lossy().into_owned()),
    };
    let bytes = serde_json::to_vec_pretty(&config).map_err(|error| error.to_string())?;
    let tmp = config_path.with_extension("json.tmp");
    fs::write(&tmp, bytes).map_err(|error| format!("无法写入模型存储目录配置：{error}"))?;
    fs::rename(&tmp, config_path).map_err(|error| format!("无法提交模型存储目录配置：{error}"))?;
    if let Some(lock) = ROOT_CACHE.get()
        && let Ok(mut guard) = lock.write()
    {
        *guard = None;
    }
    Ok(())
}

/// 按给定默认目录与配置文件解析当前生效的桌崽模型根目录（带内存缓存）。
pub(crate) fn resolve_pet_models_root_with(
    default_root: &Path,
    config_path: &Path,
) -> Result<PathBuf, String> {
    let lock = ROOT_CACHE.get_or_init(|| RwLock::new(None));
    if let Ok(guard) = lock.read()
        && let Some((cached_default, cached_cfg, cached_root)) = guard.as_ref()
        && cached_default == default_root
        && cached_cfg == config_path
    {
        return Ok(cached_root.clone());
    }
    let resolved = read_custom_dir_at(config_path)?.unwrap_or_else(|| default_root.to_path_buf());
    if let Ok(mut guard) = lock.write() {
        *guard = Some((
            default_root.to_path_buf(),
            config_path.to_path_buf(),
            resolved.clone(),
        ));
    }
    Ok(resolved)
}

/// 统一解析当前生效的桌崽模型根目录（所有协议/下载/导入/守卫模块唯一入口）。
pub(crate) fn resolve_pet_models_root<R: tauri::Runtime>(
    app: &AppHandle<R>,
) -> Result<PathBuf, String> {
    let default_root = default_pet_models_root(app)?;
    let config_path = dir_config_path(app)?;
    resolve_pet_models_root_with(&default_root, &config_path)
}

/// Tauri 命令：查询当前桌崽模型存储目录及是否为自定义目录。
#[tauri::command]
pub(crate) fn get_pet_model_storage_dir(app: AppHandle) -> Result<PetModelStorageDir, String> {
    let default_root = default_pet_models_root(&app)?;
    let config_path = dir_config_path(&app)?;
    let current_root = resolve_pet_models_root_with(&default_root, &config_path)?;
    let is_custom = path_key(&current_root) != path_key(&default_root);
    Ok(PetModelStorageDir {
        current_dir: current_root.to_string_lossy().into_owned(),
        default_dir: default_root.to_string_lossy().into_owned(),
        is_custom,
    })
}

/// Tauri 命令：打开系统原生目录选择弹框选择模型存储目录，取消返回 null。
#[tauri::command]
pub(crate) async fn choose_pet_model_storage_dir(app: AppHandle) -> Result<Option<String>, String> {
    let initial = resolve_pet_models_root(&app).ok().filter(|p| p.is_dir());
    let app_clone = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut builder = app_clone.dialog().file().set_title("选择桌崽模型存储目录");
        if let Some(dir) = initial {
            builder = builder.set_directory(dir);
        }
        let picked = builder.blocking_pick_folder();
        match picked {
            Some(file_path) => file_path
                .into_path()
                .map(|path| {
                    APPROVED_STORAGE_DIRS.approve(&path);
                    Some(path.to_string_lossy().into_owned())
                })
                .map_err(|error| format!("无法读取所选目录路径：{error}")),
            None => Ok(None),
        }
    })
    .await
    .map_err(|error| format!("目录选择窗口异常中止：{error}"))?
}

/// Tauri 命令：切换模型存储目录并自动跨盘安全迁移已有模型（None/空串恢复默认目录）。
#[tauri::command]
pub(crate) async fn set_pet_model_storage_dir(
    app: AppHandle,
    downloads: State<'_, PetDownloadState>,
    target_dir: Option<String>,
) -> Result<PetModelMigrationResult, String> {
    let _migration_guard = downloads.try_begin_migration()?;
    let default_root = default_pet_models_root(&app)?;
    let config_path = dir_config_path(&app)?;
    let target_path = target_dir
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(PathBuf::from);
    if let Some(ref target) = target_path {
        let current_root = resolve_pet_models_root_with(&default_root, &config_path)?;
        if !APPROVED_STORAGE_DIRS.is_allowed(target, &[&default_root, &current_root]) {
            return Err("目标目录须先通过系统目录选择器确认，已拒绝未授权路径。".into());
        }
    }
    let app_clone = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        // 在阻塞线程内获取 PetControl 锁，避免 MutexGuard 跨 await 破坏 Send 约束。
        let control = app_clone.state::<PetControl>();
        let _pet_guard = control.0.lock().map_err(|error| error.to_string())?;
        migrate_pet_models(&default_root, &config_path, target_path.as_deref())
    })
    .await
    .map_err(|error| format!("迁移任务异常中止：{error}"))?
}

#[cfg(test)]
#[path = "pet_model_dir_tests.rs"]
mod tests;
