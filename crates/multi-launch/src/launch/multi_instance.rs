// 准备常规窗口或账号档案的游戏目录，安装资源共享，可写配置保持独立。
use crate::{
    multi_game_settings::GameSettings,
    multi_launch::normalize_id,
    multi_resources::{needs_sync, sync_resources},
    storage::reparse_guard::{
        ensure_plain_marker_file, ensure_plain_subdir_chain, has_plain_file, is_forbidden_reparse,
    },
};
use std::{
    fs, io,
    os::windows::fs::MetadataExt,
    path::{Path, PathBuf},
};

// root 必须由启动入口或当前批次 check_root 核实并规范化；id 是常规窗口标识，settings 是公共初值。
// 返回独立实例路径；不重复校验相同安装根，仍逐实例检查标识、联接和可写配置。
pub(crate) fn prepare_instance(
    root: &Path,
    id: &str,
    settings: &GameSettings,
) -> Result<PathBuf, String> {
    let norm_id = normalize_id(id)?;
    let parent = ensure_plain_subdir_chain(root, &[".pinganchong-instances"])?;
    prepare_at(root, &parent.join(norm_id), settings)
}

/// 校验已有实例的顶层与公共资源联接，必要时在确认该实例未被游戏进程占用后完成同步。
pub(crate) fn sync_existing_resources(root: &Path, instance: &Path) -> Result<(), String> {
    // 若安装器前置护盾在保留数据升级时摘除了联接外壳，此处逐项核验指向并自动补建共享联接。
    for name in ["bin", "bin_patch", "res", "thd", "thdext1", "zipres"] {
        ensure_shared_dir(root, instance, name)?;
    }
    // 老实例也检查新增资源目录；只有需迁移既有实体目录且当前实例正被占用时才拒绝。
    if needs_sync(root, instance)? {
        if crate::multi_resources::has_existing_unlinked_dir(root, instance)?
            && crate::multi_instance_occupancy::is_instance_in_use(instance)?
        {
            return Err("实例公共资源需要同步，请先关闭游戏窗口后重试。".into());
        }
        sync_resources(root, instance)?;
    }
    Ok(())
}

// root 是官方目录，instance 是独立目录，settings 是公共初值；缺标记残壳自动非破坏性自愈，首次新建失败原子回滚。
pub(crate) fn prepare_at(
    root: &Path,
    instance: &Path,
    settings: &GameSettings,
) -> Result<PathBuf, String> {
    let marker = instance.join(".pinganchong-ready");
    match fs::symlink_metadata(instance) {
        Ok(meta) => {
            if !meta.is_dir() || is_forbidden_reparse(instance, &meta) {
                return Err("实例目录不是独立实体目录，已停止启动。".into());
            }
            if !has_plain_file(&marker) {
                crate::multi_instance_repair::repair_verified_instance_shell(root, instance)?;
            }
            sync_existing_resources(root, instance)?;
            crate::multi_update_cache::sync(root, instance)?;
            crate::multi_game_defaults::apply(instance, settings)?;
            return Ok(instance.to_path_buf());
        }
        Err(err) if err.kind() == io::ErrorKind::NotFound => {}
        Err(err) => return Err(format!("无法核验实例目录：{err}")),
    }
    fs::create_dir(instance).map_err(|e| format!("无法创建实例：{e}"))?;
    let init = (|| -> Result<(), String> {
        for name in ["bin", "bin_patch", "res", "thd", "thdext1", "zipres"] {
            let source = root.join(name);
            if source.is_dir() {
                junction::create(&source, instance.join(name))
                    .map_err(|e| format!("无法共享 {name}：{e}"))?;
            }
        }
        fs::create_dir(instance.join("Documents"))
            .map_err(|e| format!("无法创建独立数据目录：{e}"))?;
        sync_resources(root, instance)?;
        for entry in fs::read_dir(root).map_err(|e| e.to_string())? {
            let entry = entry.map_err(|e| e.to_string())?;
            let ty = entry.file_type().map_err(|e| e.to_string())?;
            if !ty.is_file()
                || entry
                    .file_name()
                    .to_string_lossy()
                    .eq_ignore_ascii_case("cefclient_log.txt")
            {
                continue;
            }
            fs::copy(entry.path(), instance.join(entry.file_name()))
                .map_err(|e| format!("无法准备游戏配置：{e}"))?;
        }
        ensure_plain_marker_file(&instance.join(".resource-links-v2"), ".resource-links-v2")
            .map_err(|e| format!("无法保存资源状态：{e}"))?;
        ensure_plain_marker_file(&marker, ".pinganchong-ready")
            .map_err(|e| format!("无法完成实例初始化：{e}"))?;
        crate::multi_update_cache::sync(root, instance)?;
        crate::multi_game_defaults::apply(instance, settings)?;
        Ok(())
    })();
    if let Err(error) = init {
        if let Some(parent) = instance.parent() {
            let _ = crate::storage::safe_remove::safe_remove_tree(instance, parent);
        }
        return Err(error);
    }
    Ok(instance.to_path_buf())
}

/// root 为官方目录，instance 为已有实例，name 为顶层共享目录名；缺失时补建联接并校验指向。
fn ensure_shared_dir(root: &Path, instance: &Path, name: &str) -> Result<(), String> {
    let source = root.join(name);
    if !source.is_dir() {
        return Ok(());
    }
    let target = instance.join(name);
    match fs::symlink_metadata(&target) {
        Err(error) if error.kind() == io::ErrorKind::NotFound => {
            junction::create(&source, &target).map_err(|error| format!("无法共享 {name}：{error}"))
        }
        Err(error) => Err(format!("无法检查实例 {name} 目录：{error}")),
        Ok(metadata) if metadata.file_attributes() & 0x400 != 0 => {
            if fs::canonicalize(&target).map_err(|error| error.to_string())?
                != fs::canonicalize(&source).map_err(|error| error.to_string())?
            {
                return Err(format!(
                    "该实例的 {name} 指向另一游戏安装目录，请检查后手动处理。"
                ));
            }
            Ok(())
        }
        Ok(_) => Err(format!(
            "实例目录存在独立的 {name}，请先关闭游戏并确认更新后手动处理。"
        )),
    }
}

#[cfg(test)]
use crate::multi_launch::validate_id;

#[cfg(test)]
#[path = "multi_instance_tests.rs"]
mod tests;
