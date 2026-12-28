// 统一解析与持久化桌崽模型存储目录，并提供目录查询、系统目录选择与迁移切换命令。
use crate::{
    desktop_pet::PetControl,
    pet_model_download_guard::PetDownloadState,
    pet_model_migrate::migrate_pet_models,
    pet_model_path_check::{
        ApprovedDirSet, PetModelDirConfig, is_strict_parent, path_key, read_validated_custom_dir,
        validate_custom_storage_dir_path,
    },
};
use serde::{Deserialize, Serialize};
#[rustfmt::skip]
use std::{fs, path::{Path, PathBuf}, sync::{OnceLock, RwLock}};
use tauri::{AppHandle, Manager, State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

// 模型存储目录配置子目录、文件名与已审批自定义路径缓存。
const DIR_CONFIG_SUBDIR: &str = "settings";
const DIR_CONFIG_FILE: &str = "pet-model-dir.json";
static ROOT_CACHE: OnceLock<RwLock<Option<(PathBuf, PathBuf, PathBuf)>>> = OnceLock::new();
static APPROVED_STORAGE_DIRS: ApprovedDirSet = ApprovedDirSet::new();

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

/// 解析应用数据目录下的默认桌崽模型存储根目录（`app_data_dir()/pet-models`）。
#[rustfmt::skip]
fn default_pet_models_root<R: tauri::Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    app.path().app_data_dir().map(|r| r.join("pet-models")).map_err(|e| format!("无法定位默认桌崽模型目录：{e}"))
}

/// 解析模型存储目录自定义配置文件路径（`app_data_dir()/settings/pet-model-dir.json`）。
#[rustfmt::skip]
fn dir_config_path<R: tauri::Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    app.path().app_data_dir().map(|r| r.join(DIR_CONFIG_SUBDIR).join(DIR_CONFIG_FILE)).map_err(|e| format!("无法定位模型目录配置文件：{e}"))
}

/// 原子写入模型存储目录配置并刷新缓存（None 表示恢复默认目录）。
pub(crate) fn save_custom_dir_at(
    config_path: &Path,
    custom_dir: Option<&Path>,
) -> Result<(), String> {
    let parent = config_path.parent().ok_or("模型目录配置父路径无效。")?;
    crate::win_security::ensure_safe_local_dir(parent)?;
    let config = PetModelDirConfig {
        custom_dir: custom_dir.map(|p| p.to_string_lossy().into_owned()),
    };
    let bytes = serde_json::to_vec_pretty(&config).map_err(|e| e.to_string())?;
    let tmp = config_path.with_extension("json.tmp");
    fs::write(&tmp, bytes).map_err(|e| format!("无法写入模型目录配置：{e}"))?;
    fs::rename(&tmp, config_path).map_err(|e| format!("无法提交模型目录配置：{e}"))?;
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
    let resolved = match read_validated_custom_dir(config_path)? {
        Some(custom) => {
            let (cand_key, def_key) = (path_key(&custom), path_key(default_root));
            if cand_key == def_key {
                default_root.to_path_buf()
            } else if is_strict_parent(&def_key, &cand_key) || is_strict_parent(&cand_key, &def_key)
            {
                #[rustfmt::skip]
                crate::diagnostics::backend_log::warn("storage", "已忽略与默认桌崽目录存在父子嵌套的配置，自动回退默认目录。");
                default_root.to_path_buf()
            } else {
                custom
            }
        }
        None => default_root.to_path_buf(),
    };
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
pub(crate) async fn choose_pet_model_storage_dir(
    window: WebviewWindow,
    app: AppHandle,
) -> Result<Option<String>, String> {
    crate::window_acl::require_main_window(&window)?;
    let initial = resolve_pet_models_root(&app).ok().filter(|p| p.is_dir());
    tauri::async_runtime::spawn_blocking(move || {
        let mut builder = app.dialog().file().set_title("选择桌崽模型存储目录");
        if let Some(dir) = initial {
            builder = builder.set_directory(dir);
        }
        let Some(file_path) = builder.blocking_pick_folder() else {
            return Ok(None);
        };
        let path = file_path
            .into_path()
            .map_err(|e| format!("无法读取所选目录路径：{e}"))?;
        if validate_custom_storage_dir_path(&path).is_ok() {
            APPROVED_STORAGE_DIRS.approve(&path);
        }
        Ok(Some(path.to_string_lossy().into_owned()))
    })
    .await
    .map_err(|error| format!("目录选择窗口异常中止：{error}"))?
}

/// Tauri 命令：切换模型存储目录并自动跨盘安全迁移已有模型（None/空串恢复默认目录）。
#[tauri::command]
pub(crate) async fn set_pet_model_storage_dir(
    window: WebviewWindow,
    app: AppHandle,
    control: State<'_, PetControl>,
    downloads: State<'_, PetDownloadState>,
    target_dir: Option<String>,
) -> Result<PetModelMigrationResult, String> {
    crate::window_acl::require_main_window(&window)?;
    let migration_guard = downloads.try_begin_migration()?;
    #[rustfmt::skip]
    let target_path = target_dir.as_deref().map(str::trim).filter(|s| !s.is_empty()).map(PathBuf::from);
    let _pet_guard = control.0.lock().await;
    tauri::async_runtime::spawn_blocking(move || {
        let _migration_guard = migration_guard;
        let (default_root, config_path) = (default_pet_models_root(&app)?, dir_config_path(&app)?);
        if let Some(ref target) = target_path {
            validate_custom_storage_dir_path(target)?;
            let current_root = resolve_pet_models_root_with(&default_root, &config_path)?;
            if !APPROVED_STORAGE_DIRS.is_allowed(target, &[&default_root, &current_root]) {
                return Err("目标目录须先通过系统目录选择器确认，已拒绝未授权路径。".into());
            }
        }
        migrate_pet_models(&default_root, &config_path, target_path.as_deref())
    })
    .await
    .map_err(|error| format!("迁移任务异常中止：{error}"))?
}

#[cfg(test)]
#[path = "pet_model_dir_tests.rs"]
mod tests;
