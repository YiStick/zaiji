// 将已安装游戏的公共资源缓存联接到各实例，同时备份已有的独立目录。
use std::{
    fs,
    os::windows::fs::MetadataExt,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

// 只共享经目录结构核对的资源或缓存目录；登录和账号配置保持独立。
pub(crate) const SHARED: &[&str] = &[
    "cache_server_data",
    "cachepath",
    "cloudfilesys3",
    "res",
    "script",
    "local_shader_cache",
    "movie",
    "sound",
    "ui",
    "map",
    "font_char_info",
    "videodownload",
];
const REPARSE_POINT: u32 = 0x400;

// 未找到关键缓存时不能安全地声称已准备好资源。
fn validate_source(root: &Path) -> Result<(), String> {
    for name in ["cache_server_data", "res"] {
        if !root.join("Documents").join(name).is_dir() {
            return Err(format!(
                "游戏资源目录 Documents/{name} 不存在，无法安全准备多开。"
            ));
        }
    }
    Ok(())
}

// 判断目标是否已经指向同一资源目录；未知联接和普通文件绝不覆盖。
fn link_is_ready(source: &Path, target: &Path) -> Result<bool, String> {
    let metadata = match fs::symlink_metadata(target) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(false),
        Err(error) => return Err(format!("无法检查实例资源目录：{error}")),
    };
    if metadata.file_attributes() & REPARSE_POINT != 0 {
        if !junction::exists(target).map_err(|error| error.to_string())? {
            return Err("实例资源目录存在无法识别的链接，已停止处理。".into());
        }
        let actual = fs::canonicalize(target).map_err(|error| error.to_string())?;
        let expected = fs::canonicalize(source).map_err(|error| error.to_string())?;
        if actual != expected {
            return Err("实例资源目录指向其他位置，已停止处理。".into());
        }
        return Ok(true);
    }
    if !metadata.is_dir() {
        return Err("实例资源位置不是目录，已停止处理。".into());
    }
    Ok(false)
}

// 判断已有实例是否需要迁移；只有全部游戏关闭时才能处理旧资源目录。
pub fn needs_sync(root: &Path, instance: &Path) -> Result<bool, String> {
    validate_source(root)?;
    for name in SHARED {
        let source = root.join("Documents").join(name);
        if source.is_dir() && !link_is_ready(&source, &instance.join("Documents").join(name))? {
            return Ok(true);
        }
    }
    Ok(false)
}

// 判断待同步资源中是否存在需要移入备份的实体目录；纯缺失联接补建无需关闭其他运行中的游戏窗口。
pub fn has_existing_unlinked_dir(root: &Path, instance: &Path) -> Result<bool, String> {
    for name in SHARED {
        let source = root.join("Documents").join(name);
        let target = instance.join("Documents").join(name);
        if source.is_dir() && !link_is_ready(&source, &target)? && target.exists() {
            return Ok(true);
        }
    }
    Ok(false)
}

// 逐项建立资源联接；已有目录移到实例内的备份，不删除下载或账号数据。
pub fn sync_resources(root: &Path, instance: &Path) -> Result<(), String> {
    validate_source(root)?;
    let documents = instance.join("Documents");
    if !documents.is_dir() {
        return Err("实例的 Documents 目录不存在。".into());
    }
    if fs::symlink_metadata(&documents)
        .map_err(|error| error.to_string())?
        .file_attributes()
        & REPARSE_POINT
        != 0
    {
        return Err("实例的 Documents 是链接，已停止处理。".into());
    }
    let backup_base = instance.join(".resource-backups");
    if let Ok(metadata) = fs::symlink_metadata(&backup_base)
        && (metadata.file_attributes() & REPARSE_POINT != 0 || !metadata.is_dir())
    {
        return Err("备份目录异常，已停止处理。".into());
    }
    // 所有目标先检查完，避免遇到意外链接时已经改动其他目录。
    let mut pending = Vec::new();
    for name in SHARED {
        let source = root.join("Documents").join(name);
        let target = documents.join(name);
        if source.is_dir() && !link_is_ready(&source, &target)? {
            pending.push((name, source, target));
        }
    }
    if pending.is_empty() {
        return Ok(());
    }
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| error.to_string())?
        .as_nanos();
    let backup_dir = backup_base.join(format!("{stamp}"));
    let mut completed: Vec<(PathBuf, Option<PathBuf>)> = Vec::new();
    if pending.iter().any(|(_, _, target)| target.exists()) {
        fs::create_dir_all(&backup_base).map_err(|error| format!("无法建立备份目录：{error}"))?;
        fs::create_dir(&backup_dir).map_err(|error| format!("无法建立独立备份：{error}"))?;
    }
    let result = (|| -> Result<(), String> {
        for (name, source, target) in pending {
            let backup = if target.exists() {
                let path = backup_dir.join(name);
                fs::rename(&target, &path).map_err(|error| format!("无法备份 {name}：{error}"))?;
                Some(path)
            } else {
                None
            };
            if let Err(error) = junction::create(&source, &target) {
                if let Some(path) = &backup {
                    let _ = fs::rename(path, &target);
                }
                return Err(format!("建立资源联接失败：{error}"));
            }
            completed.push((target, backup));
        }
        Ok(())
    })();
    if let Err(error) = result {
        for (target, backup) in completed.iter().rev() {
            if junction::delete(target).is_ok()
                && let Some(path) = backup
            {
                let _ = fs::rename(path, target);
            }
        }
        return Err(format!(
            "{error}。请检查实例的 .resource-backups，原数据不会自动删除。"
        ));
    }
    Ok(())
}

#[cfg(test)]
#[path = "multi_resources_tests.rs"]
mod tests;
