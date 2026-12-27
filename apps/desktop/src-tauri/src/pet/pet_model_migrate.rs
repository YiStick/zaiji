// 桌崽模型跨盘安全迁移引擎：核对文件字节、原子落位、写配置、失败回滚与无关文件保护。
use crate::{
    pet_model_dir::{PetModelMigrationResult, resolve_pet_models_root_with, save_custom_dir_at},
    pet_model_path_check::{PathRelation, path_key, validate_and_prepare_target},
    pet_model_store::{InstalledPetModel, META_FILE_NAME, read_installed_in},
    protocol_utils::{is_forbidden_ancestor_reparse, is_forbidden_file_reparse},
};
use std::{
    fs,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};
use zaiji_multi_launch::storage::safe_remove::safe_remove_tree;

/// 递归复制模型目录并逐文件核对字节数，跳过符号链接与 NTFS 联接，返回 `(文件数, 总字节数)`。
fn copy_dir_verified(src: &Path, dst: &Path) -> Result<(usize, u64), String> {
    fs::create_dir_all(dst).map_err(|error| format!("无法创建迁移目标子目录：{error}"))?;
    let mut files = 0_usize;
    let mut bytes = 0_u64;
    let entries = fs::read_dir(src).map_err(|error| format!("无法读取待迁移模型目录：{error}"))?;
    for entry in entries {
        let entry = entry.map_err(|error| format!("遍历待迁移模型失败：{error}"))?;
        let src_path = entry.path();
        let meta = fs::symlink_metadata(&src_path)
            .map_err(|error| format!("读取待迁移文件属性失败：{error}"))?;
        if is_forbidden_ancestor_reparse(&src_path, &meta) {
            continue;
        }
        let dst_path = dst.join(entry.file_name());
        if meta.is_dir() {
            let (sub_files, sub_bytes) = copy_dir_verified(&src_path, &dst_path)?;
            files += sub_files;
            bytes = bytes.saturating_add(sub_bytes);
        } else if meta.is_file() {
            let copied = fs::copy(&src_path, &dst_path)
                .map_err(|error| format!("复制模型文件失败：{error}"))?;
            if copied != meta.len() {
                return Err("迁移模型文件字节校验不一致，已中止迁移。".into());
            }
            files += 1;
            bytes = bytes.saturating_add(copied);
        }
    }
    Ok((files, bytes))
}

/// 迁移失败时回滚新目录中已提交或暂存的半成品，确保旧目录与既有内容完整无损。
fn rollback_migration(
    target_root: &Path,
    staged: &[(String, PathBuf, u64)],
    committed: &[(String, PathBuf, Option<PathBuf>)],
) {
    for (_, target_dir, backup) in committed.iter().rev() {
        let _ = safe_remove_tree(target_dir, target_root);
        if let Some(backup_dir) = backup {
            let _ = fs::rename(backup_dir, target_dir);
        }
    }
    for (_, temp_dir, _) in staged {
        let _ = safe_remove_tree(temp_dir, target_root);
    }
}

/// 执行模型存储目录切换与跨盘安全迁移，仅清理旧目录中已迁移的模型子目录及 `.staging`。
pub(crate) fn migrate_pet_models(
    default_root: &Path,
    config_path: &Path,
    target_dir: Option<&Path>,
) -> Result<PetModelMigrationResult, String> {
    let current_root = resolve_pet_models_root_with(default_root, config_path)?;
    let target_root = target_dir.unwrap_or(default_root);
    let is_custom = path_key(target_root) != path_key(default_root);
    let relation = validate_and_prepare_target(&current_root, target_root)?;
    if relation == PathRelation::Same {
        if !is_custom {
            save_custom_dir_at(config_path, None)?;
        }
        return Ok(PetModelMigrationResult {
            current_dir: target_root.to_string_lossy().into_owned(),
            default_dir: default_root.to_string_lossy().into_owned(),
            is_custom,
            migrated_count: 0,
            migrated_bytes: 0,
        });
    }

    let models = read_installed_in(&current_root)?;
    // 阶段零：冲突预检——若目标目录已存在同名项，必须确认为合法已安装桌崽模型子目录（非用户无关文件夹/文件/联接），绝不覆盖删除用户数据。
    for model in &models {
        let existing = target_root.join(&model.id);
        if let Ok(meta) = fs::symlink_metadata(&existing) {
            let meta_file = existing.join(META_FILE_NAME);
            let is_owned_model = !is_forbidden_ancestor_reparse(&existing, &meta)
                && meta.is_dir()
                && fs::symlink_metadata(&meta_file)
                    .is_ok_and(|m| m.is_file() && !is_forbidden_file_reparse(&meta_file, &m))
                && fs::read(&meta_file)
                    .ok()
                    .and_then(|b| serde_json::from_slice::<InstalledPetModel>(&b).ok())
                    .is_some_and(|parsed| parsed.id == model.id);
            if !is_owned_model {
                return Err(format!(
                    "目标目录中已存在非桌崽模型的同名文件夹或文件「{}」，为保护您的数据已取消迁移，请选择空目录。",
                    model.id
                ));
            }
        }
    }
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    let mut staged: Vec<(String, PathBuf, u64)> = Vec::new();
    let mut committed: Vec<(String, PathBuf, Option<PathBuf>)> = Vec::new();

    // 阶段一：全部已安装模型逐个复制到目标临时子目录并核对文件完整。
    for model in &models {
        let src_dir = current_root.join(&model.id);
        let temp_dir = target_root.join(format!(".migrate-{}-{stamp}", model.id));
        match copy_dir_verified(&src_dir, &temp_dir) {
            Ok((files, bytes)) if files > 0 && temp_dir.join(META_FILE_NAME).is_file() => {
                staged.push((model.id.clone(), temp_dir, bytes));
            }
            Ok(_) => {
                let _ = safe_remove_tree(&temp_dir, target_root);
                rollback_migration(target_root, &staged, &committed);
                return Err(format!("迁移模型 {} 后未检测到完整元信息。", model.id));
            }
            Err(error) => {
                let _ = safe_remove_tree(&temp_dir, target_root);
                rollback_migration(target_root, &staged, &committed);
                return Err(error);
            }
        }
    }

    // 阶段二：在目标目录原子 rename 落位（目标已存在同名模型时先备份便于失败回滚）。
    let mut total_bytes = 0_u64;
    for (id, temp_dir, bytes) in &staged {
        let final_dir = target_root.join(id);
        let backup = if final_dir.exists() {
            let bak = target_root.join(format!(".migrate-old-{id}-{stamp}"));
            if let Err(error) = fs::rename(&final_dir, &bak) {
                rollback_migration(target_root, &staged, &committed);
                return Err(format!("无法备份目标目录已有模型 {id}：{error}"));
            }
            Some(bak)
        } else {
            None
        };
        if let Err(error) = fs::rename(temp_dir, &final_dir) {
            if let Some(bak) = backup {
                let _ = fs::rename(&bak, &final_dir);
            }
            rollback_migration(target_root, &staged, &committed);
            return Err(format!("无法提交已迁移模型 {id}：{error}"));
        }
        committed.push((id.clone(), final_dir, backup));
        total_bytes = total_bytes.saturating_add(*bytes);
    }

    // 阶段三：原子写入新目录配置；若写配置失败则完整回滚目标目录。
    let next_custom = if is_custom { Some(target_root) } else { None };
    if let Err(error) = save_custom_dir_at(config_path, next_custom) {
        rollback_migration(target_root, &staged, &committed);
        return Err(error);
    }

    // 阶段四：配置已生效，清理目标备份以及旧目录中已迁移的模型子目录与 `.staging`。
    for (id, _, backup) in &committed {
        if let Some(bak) = backup {
            let _ = safe_remove_tree(bak, target_root);
        }
        let _ = safe_remove_tree(&current_root.join(id), &current_root);
    }
    let _ = safe_remove_tree(&current_root.join(".staging"), &current_root);

    Ok(PetModelMigrationResult {
        current_dir: target_root.to_string_lossy().into_owned(),
        default_dir: default_root.to_string_lossy().into_owned(),
        is_custom,
        migrated_count: committed.len(),
        migrated_bytes: total_bytes,
    })
}
