// 统一读写实例的小型配置文件；保留编码、无变化时不落盘，替换前留存本地备份。
use crate::storage::{
    json_store::{rename_atomic_retry, unique_temp_path},
    reparse_guard::is_forbidden_reparse,
    safe_remove::safe_remove_tree,
};
use serde_json::Value;
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
    time::{SystemTime, UNIX_EPOCH},
};

const MAX_CONFIG_BACKUPS: usize = 10;
static BACKUP_SEQ: AtomicU64 = AtomicU64::new(0);

fn prune_old_backups(backups_root: &Path) {
    let Ok(entries) = fs::read_dir(backups_root) else {
        return;
    };
    let mut dirs: Vec<PathBuf> = entries
        .filter_map(Result::ok)
        .map(|e| e.path())
        .filter(|p| {
            fs::symlink_metadata(p).is_ok_and(|m| m.is_dir() && !is_forbidden_reparse(p, &m))
        })
        .collect();
    if dirs.len() <= MAX_CONFIG_BACKUPS {
        return;
    }
    dirs.sort_by(|a, b| b.file_name().cmp(&a.file_name()));
    for stale in dirs.into_iter().skip(MAX_CONFIG_BACKUPS) {
        let _ = safe_remove_tree(&stale, backups_root);
    }
}

// path 是待检查文件；返回是否存在，拒绝目录、符号链接及非云同步重解析点。
pub(crate) fn ordinary(path: &Path) -> Result<bool, String> {
    match fs::symlink_metadata(path) {
        Ok(metadata) if metadata.is_file() && !is_forbidden_reparse(path, &metadata) => Ok(true),
        Ok(_) => Err("游戏配置位置异常，已停止写入。".into()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(error) => Err(error.to_string()),
    }
}

// instance 是独立实例，relative 由内部白名单提供，bytes 是新内容；相同内容不生成备份。
pub(crate) fn replace(instance: &Path, relative: &str, bytes: &[u8]) -> Result<(), String> {
    // target 限定实例内的根文件或 Documents 直属文件；parent 必须保持独立。
    let target = instance.join(relative);
    let parent = target.parent().ok_or("游戏配置目录无效。")?;
    if parent != instance && parent != instance.join("Documents") {
        return Err("游戏配置不在允许的实例目录内。".into());
    }
    crate::multi_account_environment::private_directory_labeled(instance, "游戏实例配置目录")?;
    crate::multi_account_environment::private_directory_labeled(parent, "游戏实例配置目录")?;
    // existed 与 stamp 分别表示旧文件存在状态和本次替换的唯一时间标识。
    let existed = ordinary(&target)?;
    if existed && fs::read(&target).map_err(|error| error.to_string())? == bytes {
        return Ok(());
    }
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| error.to_string())?
        .as_nanos();
    let seq = BACKUP_SEQ.fetch_add(1, Ordering::Relaxed);
    if existed {
        let backups_root = instance.join(".update-backups");
        crate::multi_account_environment::private_directory_labeled(
            &backups_root,
            "游戏配置备份目录",
        )?;
        let backup = backups_root.join(format!("{stamp:020}-{seq:06}"));
        crate::multi_account_environment::private_directory_labeled(&backup, "游戏配置备份目录")?;
        fs::copy(
            &target,
            backup.join(target.file_name().ok_or("游戏配置文件名无效。")?),
        )
        .map_err(|error| error.to_string())?;
        prune_old_backups(&backups_root);
    }
    let temporary = unique_temp_path(&target);
    let mut file = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&temporary)
        .map_err(|error| error.to_string())?;
    let result = (|| {
        file.write_all(bytes)
            .and_then(|_| file.sync_all())
            .map_err(|error| error.to_string())?;
        drop(file);
        rename_atomic_retry(&temporary, &target)
            .map_err(|error| format!("无法保存游戏配置：{error}"))
    })();
    if result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    result
}

// path 是 clientconfig 路径；返回 JSON 与原十六进制编码标记，缺失时返回 None。
pub(crate) fn read(path: &Path) -> Result<Option<(Value, bool)>, String> {
    if !ordinary(path)? {
        return Ok(None);
    }
    // bytes 限制输入体积；trimmed 与 hexadecimal 用来识别游戏的十六进制 JSON。
    let bytes = fs::read(path).map_err(|error| error.to_string())?;
    if bytes.len() > 1024 * 1024 {
        return Err("游戏配置过大，原文件已保留。".into());
    }
    let trimmed = bytes.trim_ascii();
    let hexadecimal =
        !trimmed.is_empty() && trimmed.len() % 2 == 0 && trimmed.iter().all(u8::is_ascii_hexdigit);
    let decoded = if hexadecimal {
        trimmed
            .as_chunks::<2>()
            .0
            .iter()
            .map(|pair| u8::from_str_radix(std::str::from_utf8(pair).unwrap(), 16).unwrap())
            .collect::<Vec<_>>()
    } else {
        trimmed.to_vec()
    };
    let value: Value =
        serde_json::from_slice(&decoded).map_err(|_| "游戏配置无法解析，原文件已保留。")?;
    if !value.is_object() {
        return Err("游戏配置不是对象，原文件已保留。".into());
    }
    Ok(Some((value, hexadecimal)))
}

// instance 为独立实例，value 为完整合并结果，hexadecimal 指定原编码；保留未修改的字段。
pub(crate) fn write(instance: &Path, value: &Value, hexadecimal: bool) -> Result<(), String> {
    // bytes 是 JSON 编码；output 按原格式输出，首次创建使用十六进制。
    let bytes = serde_json::to_vec(value).map_err(|error| error.to_string())?;
    let output = if hexadecimal {
        bytes
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect::<String>()
            .into_bytes()
    } else {
        bytes
    };
    replace(instance, "Documents/clientconfig", &output)
}

#[cfg(test)]
#[path = "multi_config_files_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "multi_config_defaults_tests.rs"]
mod config_defaults_tests;
