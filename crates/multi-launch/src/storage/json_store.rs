//! 原子 JSON 持久化与 `.previous.json` 缺失自愈辅助；主文件损坏时始终报错并保留原件。

use std::{
    fs,
    io::{ErrorKind, Write},
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
    thread,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

static TEMP_SEQ: AtomicU64 = AtomicU64::new(0);

/// 生成进程与线程并发安全的唯一临时文件路径（`<name>.<pid>.<nanos>.<seq>.tmp`）。
pub(crate) fn unique_temp_path(target: &Path) -> PathBuf {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let seq = TEMP_SEQ.fetch_add(1, Ordering::Relaxed);
    let file_name = target
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| "file".into());
    target.with_file_name(format!(
        ".{file_name}.{}.{stamp}.{seq}.tmp",
        std::process::id()
    ))
}

/// 执行带短退避重试的原子重命名，抵御 Windows 杀软实时扫描瞬时句柄占用（`os error 5/32`）。
pub(crate) fn rename_atomic_retry(from: &Path, to: &Path) -> std::io::Result<()> {
    let mut last_err = None;
    for attempt in 0..4 {
        match fs::rename(from, to) {
            Ok(()) => return Ok(()),
            Err(err)
                if attempt < 3
                    && (err.kind() == ErrorKind::PermissionDenied
                        || matches!(err.raw_os_error(), Some(5 | 32 | 33))) =>
            {
                last_err = Some(err);
                thread::sleep(Duration::from_millis(20));
            }
            Err(err) => return Err(err),
        }
    }
    Err(last_err.unwrap_or_else(|| std::io::Error::other("rename retry exhausted")))
}

/// 将字节写入新建唯一临时文件、`sync_all` 刷盘后原子替换目标路径；失败自动清理临时文件。
pub(crate) fn write_atomic_synced(target: &Path, bytes: &[u8], label: &str) -> Result<(), String> {
    let temp = unique_temp_path(target);
    let res = (|| -> Result<(), String> {
        let mut file = fs::OpenOptions::new()
            .create_new(true)
            .write(true)
            .open(&temp)
            .map_err(|error| format!("无法创建{label}临时文件：{error}"))?;
        file.write_all(bytes)
            .and_then(|_| file.sync_all())
            .map_err(|error| format!("无法写入{label}：{error}"))?;
        drop(file);
        rename_atomic_retry(&temp, target).map_err(|error| format!("无法提交{label}：{error}"))
    })();
    if res.is_err() {
        let _ = fs::remove_file(&temp);
    }
    res
}

/// 配置文件实际读取来源，用于区分首次缺失、正常主件与上一版备份自愈。
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum LoadSource {
    /// 主文件与上一版备份均不存在。
    Missing,
    /// 从正式主文件成功读取。
    Primary,
    /// 主文件缺失，已从同目录 `.previous.json` 校验自愈。
    Previous,
}

/// 携带数据来源标记的 JSON 读取结果。
#[derive(Clone, Debug)]
pub struct LoadedJson<T> {
    /// 解析并校验通过的数据对象。
    pub value: T,
    /// 本次读取命中的文件来源。
    pub source: LoadSource,
}

/// 优先读取主文件；仅当主文件 `NotFound` 时尝试同目录 `.previous.json` 自愈。
/// 主文件存在但损坏或版本无效时直接报错并保留原件，绝不静默丢弃或用旧备份掩盖。
pub fn load_with_previous<T>(
    primary: &Path,
    previous: &Path,
    label: &str,
    default_value: impl FnOnce() -> T,
    parse_and_validate: impl Fn(&[u8]) -> Result<T, String>,
) -> Result<LoadedJson<T>, String> {
    match fs::read(primary) {
        Ok(bytes) => Ok(LoadedJson {
            value: parse_and_validate(&bytes)?,
            source: LoadSource::Primary,
        }),
        Err(error) if error.kind() == ErrorKind::NotFound => match fs::read(previous) {
            Ok(bytes) => Ok(LoadedJson {
                value: parse_and_validate(&bytes)?,
                source: LoadSource::Previous,
            }),
            Err(prev_error) if prev_error.kind() == ErrorKind::NotFound => Ok(LoadedJson {
                value: default_value(),
                source: LoadSource::Missing,
            }),
            Err(prev_error) => Err(format!("无法读取{label}备份文件：{prev_error}")),
        },
        Err(error) => Err(format!("无法读取{label}：{error}")),
    }
}

/// 先校验既有主文件未损坏并原子备份为 `.previous.json`，再写入唯一临时文件刷盘后原子替换主文件。
/// 写入或替换失败时自动清理临时文件，原有主文件与上一版备份均保持完好。
pub fn save_atomic_with_previous(
    primary: &Path,
    previous: &Path,
    next: &Path,
    label: &str,
    bytes: &[u8],
    validate_existing: impl FnOnce() -> Result<(), String>,
) -> Result<(), String> {
    if let Some(parent) = primary.parent() {
        crate::multi_account_environment::private_directory_labeled(parent, label)?;
    }
    if primary.exists() {
        validate_existing()?;
        let existing =
            fs::read(primary).map_err(|error| format!("无法读取{label}原件：{error}"))?;
        write_atomic_synced(previous, &existing, &format!("{label}备份"))?;
    }
    let write_result = write_atomic_synced(primary, bytes, label);
    if next.exists() {
        let _ = fs::remove_file(next);
    }
    write_result
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_dir(tag: &str) -> std::path::PathBuf {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir =
            std::env::temp_dir().join(format!("zaiji-jstore-{tag}-{}-{stamp}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn recovers_from_previous_when_primary_missing_and_rejects_corrupt_primary() {
        let dir = temp_dir("recover");
        let primary = dir.join("data.json");
        let previous = dir.join("data.previous.json");
        let next = dir.join("data.next.json");
        let parse =
            |raw: &[u8]| serde_json::from_slice::<u32>(raw).map_err(|_| "记录损坏".to_owned());
        save_atomic_with_previous(&primary, &previous, &next, "测试记录", b"1", || Ok(())).unwrap();
        save_atomic_with_previous(&primary, &previous, &next, "测试记录", b"2", || Ok(())).unwrap();
        fs::remove_file(&primary).unwrap();
        let loaded = load_with_previous(&primary, &previous, "测试记录", || 0, parse).unwrap();
        assert_eq!(loaded.source, LoadSource::Previous);
        assert_eq!(loaded.value, 1);
        fs::write(&primary, b"broken").unwrap();
        assert!(load_with_previous(&primary, &previous, "测试记录", || 0, parse).is_err());
        assert_eq!(fs::read(&primary).unwrap(), b"broken");
        let _ = crate::storage::safe_remove::safe_remove_tree(&dir, &std::env::temp_dir());
    }
}
