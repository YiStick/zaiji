// 管理随安装包内置的默认桌崽模型（不知火 · 蝶步韶华）首次启动一次性自动释放。
use crate::{
    desktop_pet::PetControl,
    pet_character::DEFAULT_PET_CHARACTER_ID,
    pet_model_archive::hex_lower,
    pet_model_protocol::ALLOWED_EXTENSIONS,
    pet_model_staging::now_utc_iso,
    pet_model_store::{InstalledPetModel, commit_staged_model, models_root, write_meta_atomic},
    protocol_utils::is_forbidden_ancestor_reparse,
};
use sha2::{Digest, Sha256};
use std::{
    fs,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Manager};
use zaiji_multi_launch::storage::safe_remove::safe_remove_tree;

// 记录已完成一次性初始化的内置模型标识清单，避免用户手动删除后重启被强制复原。
const SEED_MARKER_FILE_NAME: &str = "desktop-pet-builtin-seeded.json";
const EXCLUDED_SOURCE_FILES: [&str; 5] = [
    "source.json",
    "dynamic-source.json",
    "butterfly-source.json",
    "effects.json",
    "animations.tsv",
];

fn seed_marker_path(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|folder| folder.join(SEED_MARKER_FILE_NAME))
        .map_err(|error| format!("无法定位内置桌崽初始化标记：{error}"))
}

fn read_seeded_ids_at(marker_path: &Path) -> Vec<String> {
    fs::read(marker_path)
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}

/// 原子写入已初始化的内置模型标识列表。
fn write_seeded_ids_at(marker_path: &Path, ids: &[String]) -> Result<(), String> {
    let parent = marker_path.parent().ok_or("内置桌崽初始化标记目录无效")?;
    fs::create_dir_all(parent).map_err(|error| format!("无法创建内置桌崽标记目录：{error}"))?;
    let temporary = marker_path.with_extension("tmp");
    let bytes = serde_json::to_vec_pretty(ids).map_err(|error| error.to_string())?;
    fs::write(&temporary, bytes).map_err(|error| format!("无法写入内置桌崽标记：{error}"))?;
    fs::rename(temporary, marker_path).map_err(|error| format!("无法更新内置桌崽标记：{error}"))
}

/// 递归收集内置模型源目录下全部运行期允许的文件相对路径（跳过符号链接与开发溯源文件）。
fn collect_builtin_files(base: &Path, cursor: &Path, out: &mut Vec<PathBuf>) -> Result<(), String> {
    let entries = fs::read_dir(cursor).map_err(|error| format!("无法读取内置模型目录：{error}"))?;
    for entry in entries {
        let entry = entry.map_err(|error| format!("遍历内置模型目录失败：{error}"))?;
        let name = entry.file_name();
        let name_str = name.to_string_lossy();
        if name_str.starts_with('.') || EXCLUDED_SOURCE_FILES.contains(&name_str.as_ref()) {
            continue;
        }
        let path = entry.path();
        let meta = fs::symlink_metadata(&path)
            .map_err(|error| format!("读取内置模型文件属性失败：{error}"))?;
        if is_forbidden_ancestor_reparse(&path, &meta) {
            continue;
        }
        if meta.is_dir() {
            collect_builtin_files(base, &path, out)?;
        } else if meta.is_file()
            && path
                .extension()
                .and_then(|v| v.to_str())
                .is_some_and(|e| ALLOWED_EXTENSIONS.contains(&e.to_ascii_lowercase().as_str()))
            && let Ok(rel) = path.strip_prefix(base)
        {
            out.push(rel.to_path_buf());
        }
    }
    Ok(())
}

#[cfg(debug_assertions)]
fn locate_dev_builtin_source(model_id: &str, main_glb: &str) -> Option<PathBuf> {
    let dev_dir = Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()?
        .join("public/assets/pets")
        .join(format!("{model_id}-3d"));
    dev_dir.join(main_glb).is_file().then_some(dev_dir)
}

#[cfg(not(debug_assertions))]
fn locate_dev_builtin_source(_: &str, _: &str) -> Option<PathBuf> {
    None
}

/// 定位内置模型源目录：优先安装包 `resource_dir()/pet-models/<id>`，调试态回退开发目录。
fn locate_builtin_source(app: &AppHandle, model_id: &str) -> Option<PathBuf> {
    let main_glb = format!("{model_id}.glb");
    if let Ok(resource_dir) = app.path().resource_dir() {
        let bundled = resource_dir.join("pet-models").join(model_id);
        if bundled.join(&main_glb).is_file() {
            return Some(bundled);
        }
    }
    locate_dev_builtin_source(model_id, &main_glb)
}

/// 将指定内置模型按需一次性释放到目标模型根目录；返回是否实际执行了文件复制。
pub(crate) fn seed_builtin_model_in(
    marker_path: &Path,
    models_root: &Path,
    source_dir: Option<&Path>,
    model_id: &str,
) -> Result<bool, String> {
    let mut seeded = read_seeded_ids_at(marker_path);
    if seeded.iter().any(|item| item == model_id) {
        return Ok(false);
    }
    if models_root
        .join(model_id)
        .join(format!("{model_id}.glb"))
        .is_file()
    {
        seeded.push(model_id.to_owned());
        write_seeded_ids_at(marker_path, &seeded)?;
        return Ok(false);
    }
    let Some(source) = source_dir.filter(|dir| dir.join(format!("{model_id}.glb")).is_file())
    else {
        return Ok(false);
    };
    let mut files = Vec::new();
    collect_builtin_files(source, source, &mut files)?;
    files.sort();
    if files.is_empty() {
        return Ok(false);
    }
    let staging = models_root.join(".staging");
    fs::create_dir_all(&staging).map_err(|error| format!("无法创建内置模型暂存目录：{error}"))?;
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    let staged_dir = staging.join(format!("{model_id}.builtin-{stamp}"));
    fs::create_dir_all(&staged_dir)
        .map_err(|error| format!("无法创建内置模型释放目录：{error}"))?;

    let copy_result = (|| -> Result<(), String> {
        let (mut hasher, mut total_bytes) = (Sha256::new(), 0_u64);
        for rel in &files {
            let (src, dst) = (source.join(rel), staged_dir.join(rel));
            if let Some(parent) = dst.parent() {
                fs::create_dir_all(parent).map_err(|e| format!("无法创建内置模型子目录：{e}"))?;
            }
            let bytes = fs::read(&src).map_err(|e| format!("读取内置模型文件失败：{e}"))?;
            fs::write(&dst, &bytes).map_err(|e| format!("写入内置模型文件失败：{e}"))?;
            hasher.update(rel.to_string_lossy().replace('\\', "/").as_bytes());
            hasher.update([0_u8]);
            hasher.update(&bytes);
            total_bytes = total_bytes.saturating_add(bytes.len() as u64);
        }
        let meta = InstalledPetModel {
            id: model_id.to_owned(),
            version: env!("CARGO_PKG_VERSION").into(),
            size_bytes: total_bytes,
            sha256: hex_lower(&hasher.finalize()),
            source: "builtin".into(),
            installed_at: now_utc_iso(),
        };
        write_meta_atomic(&staged_dir, &meta)?;
        commit_staged_model(models_root, model_id, &staged_dir)
    })();

    if let Some(err) = copy_result.err() {
        let _ = safe_remove_tree(&staged_dir, &staging);
        return Err(err);
    }
    seeded.push(model_id.to_owned());
    write_seeded_ids_at(marker_path, &seeded)?;
    Ok(true)
}

/// 启动阶段按需释放内置默认模型，失败仅记日志不阻断启动。
pub(crate) fn seed_builtin_if_needed(app: &AppHandle) {
    let control = app.state::<PetControl>();
    let Ok(_g) = control.0.try_lock() else { return };
    let (Ok(marker), Ok(root)) = (seed_marker_path(app), models_root(app)) else {
        return;
    };
    let source = locate_builtin_source(app, DEFAULT_PET_CHARACTER_ID);
    if let Err(err) =
        seed_builtin_model_in(&marker, &root, source.as_deref(), DEFAULT_PET_CHARACTER_ID)
    {
        crate::diagnostics::backend_log::warn(
            "storage",
            &format!("内置桌崽默认模型初始化失败：{err}"),
        );
    }
}

#[cfg(test)]
#[path = "pet_builtin_model_tests.rs"]
mod tests;
