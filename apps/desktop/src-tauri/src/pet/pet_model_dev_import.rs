// 开发期本地导入工具：从仓库 public/assets/pets 导入现有三式神到本机 pet-models 目录。
use crate::{
    desktop_pet::PetControl,
    pet_model_archive::hex_lower,
    pet_model_download_guard::PetDownloadState,
    pet_model_protocol::ALLOWED_EXTENSIONS,
    pet_model_staging::now_utc_iso,
    pet_model_store::{InstalledPetModel, commit_staged_model, models_root, write_meta_atomic},
    protocol_utils::is_forbidden_ancestor_reparse,
    win_security::ensure_safe_local_dir,
};
use sha2::{Digest, Sha256};
use std::{
    fs,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, State, WebviewWindow};

// 本地开发源目录名与线上动态模型 ID 的映射关系。
const DEV_MODEL_MAPPING: [(&str, &str); 3] = [
    ("ootengu-3d", "ootengu"),
    ("shiranui-3d", "shiranui"),
    ("sp-huojinshen-3d", "sp-huojinshen"),
];

/// 按优先级查找仓库内 `public/assets/pets` 目录（仅调试构建生效，发布版不嵌入源码路径）。
#[cfg(debug_assertions)]
fn locate_dev_pets_source() -> Option<PathBuf> {
    let mut candidates = Vec::new();
    if let Ok(cwd) = std::env::current_dir() {
        candidates.push(cwd.join("public/assets/pets"));
        candidates.push(cwd.join("apps/desktop/public/assets/pets"));
    }
    if let Ok(exe) = std::env::current_exe() {
        let mut cursor = exe.parent().map(Path::to_path_buf);
        for _ in 0..6 {
            let Some(dir) = cursor else {
                break;
            };
            candidates.push(dir.join("public/assets/pets"));
            cursor = dir.parent().map(Path::to_path_buf);
        }
    }
    if let Some(crate_parent) = Path::new(env!("CARGO_MANIFEST_DIR")).parent() {
        candidates.push(crate_parent.join("public/assets/pets"));
    }
    candidates.into_iter().find(|path| path.is_dir())
}

/// 发布版禁用本地源码路径探测，强制返回空值。
#[cfg(not(debug_assertions))]
fn locate_dev_pets_source() -> Option<PathBuf> {
    None
}

/// 递归收集目录下所有允许扩展名的相对文件路径（跳过符号链接与 Windows 重解析点）。
fn collect_allowed_files(base: &Path, cursor: &Path, out: &mut Vec<PathBuf>) -> Result<(), String> {
    let entries = fs::read_dir(cursor).map_err(|error| format!("读取本地素材目录失败：{error}"))?;
    for entry in entries {
        let entry = entry.map_err(|error| format!("遍历本地素材目录失败：{error}"))?;
        let path = entry.path();
        let meta = fs::symlink_metadata(&path)
            .map_err(|error| format!("读取本地素材属性失败：{error}"))?;
        if is_forbidden_ancestor_reparse(&path, &meta) {
            continue;
        }
        if meta.is_dir() {
            collect_allowed_files(base, &path, out)?;
        } else if meta.is_file() {
            let ext = path
                .extension()
                .and_then(|value| value.to_str())
                .map(str::to_ascii_lowercase)
                .unwrap_or_default();
            if ALLOWED_EXTENSIONS.contains(&ext.as_str())
                && let Ok(rel) = path.strip_prefix(base)
            {
                out.push(rel.to_path_buf());
            }
        }
    }
    Ok(())
}

/// 从指定开发源目录导入匹配到的式神模型到目标 `pet-models` 根目录。
pub(crate) fn import_dev_models_from(
    source_root: &Path,
    dest_root: &Path,
) -> Result<Vec<InstalledPetModel>, String> {
    let staging = dest_root.join(".staging");
    ensure_safe_local_dir(&staging)?;
    let mut imported = Vec::new();
    for (source_name, model_id) in DEV_MODEL_MAPPING {
        let source_dir = source_root.join(source_name);
        if !source_dir.is_dir() {
            continue;
        }
        let mut files = Vec::new();
        collect_allowed_files(&source_dir, &source_dir, &mut files)?;
        files.sort();
        if files.is_empty() {
            continue;
        }
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis();
        let staged_dir = staging.join(format!("{model_id}.dev-{stamp}"));
        ensure_safe_local_dir(&staged_dir)?;
        let mut hasher = Sha256::new();
        let mut total_bytes = 0_u64;
        for rel in &files {
            let src = source_dir.join(rel);
            let dst = staged_dir.join(rel);
            if let Some(parent) = dst.parent() {
                ensure_safe_local_dir(parent)?;
            }
            let bytes = fs::read(&src).map_err(|error| format!("读取本地素材失败：{error}"))?;
            fs::write(&dst, &bytes).map_err(|error| format!("复制本地素材失败：{error}"))?;
            // 按规范化路径与内容计算稳定摘要，便于核对本地导入版本。
            hasher.update(rel.to_string_lossy().replace('\\', "/").as_bytes());
            hasher.update([0_u8]);
            hasher.update(&bytes);
            total_bytes = total_bytes.saturating_add(bytes.len() as u64);
        }
        let meta = InstalledPetModel {
            id: model_id.to_owned(),
            version: "dev-local".into(),
            size_bytes: total_bytes,
            sha256: hex_lower(&hasher.finalize()),
            source: "local-dev".into(),
            installed_at: now_utc_iso(),
        };
        write_meta_atomic(&staged_dir, &meta)?;
        commit_staged_model(dest_root, model_id, &staged_dir)?;
        imported.push(meta);
    }
    if imported.is_empty() {
        return Err("未在本地素材目录找到可导入的式神模型文件。".into());
    }
    Ok(imported)
}

/// Tauri 命令：开发态在阻塞线程池持有迁移守卫将本地 `public/assets/pets` 式神模型安全导入到 `pet-models`。
#[tauri::command]
pub(crate) async fn import_dev_pet_models(
    window: WebviewWindow,
    app: AppHandle,
    control: State<'_, PetControl>,
    downloads: State<'_, PetDownloadState>,
) -> Result<Vec<InstalledPetModel>, String> {
    crate::window_acl::require_main_window(&window)?;
    let migration_guard = downloads.try_begin_migration()?;
    let _pet_guard = control.0.lock().await;
    tauri::async_runtime::spawn_blocking(move || {
        let _migration_guard = migration_guard;
        let source = locate_dev_pets_source()
            .ok_or("未找到本地开发素材目录 public/assets/pets，请直接通过在线下载获取模型。")?;
        let dest = models_root(&app)?;
        import_dev_models_from(&source, &dest)
    })
    .await
    .map_err(|error| format!("导入本地开发模型任务中止：{error}"))?
}
