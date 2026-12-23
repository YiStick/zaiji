//! 本机设置缺失自愈（`.previous.json` + L2 影子快照）与写盘后影子快照非阻塞同步辅助。

use std::{
    fs,
    io::ErrorKind,
    path::Path,
    sync::Mutex,
    time::{Duration, Instant},
};
use zaiji_multi_launch::{
    SLOT_SETTINGS, StoragePaths, capture_from_storage, load_latest_valid_snapshot, save_snapshot,
};

/// 连续高频保存时影子快照的最小节流间隔，防止高频拖动反复创建快照目录。
const SNAPSHOT_THROTTLE: Duration = Duration::from_millis(500);

/// 记录最近一次独立设置触发影子快照同步的时间点。
static LAST_SNAPSHOT_SYNC: Mutex<Option<Instant>> = Mutex::new(None);

/// 当主设置文件 `NotFound` 时，按 L1 `.previous.json` -> L2 影子快照顺序尝试校验恢复。
/// 若主文件存在但损坏，绝不调用本函数掩盖或覆盖原文件。
pub(crate) fn recover_missing<T>(
    primary: &Path,
    backup_dir: Option<&Path>,
    default_value: impl FnOnce() -> T,
    parse_and_validate: impl Fn(&[u8]) -> Result<T, String>,
) -> Result<T, String> {
    let previous = primary.with_extension("previous.json");
    let previous_err = match fs::read(&previous) {
        Ok(bytes) => match parse_and_validate(&bytes) {
            Ok(value) => return Ok(value),
            Err(error) => Some(error),
        },
        Err(error) if error.kind() == ErrorKind::NotFound => None,
        Err(error) => Some(format!("无法读取本机设置备份：{error}")),
    };

    if let Some(dir) = backup_dir
        && let Ok(Some(bundle)) = load_latest_valid_snapshot(dir)
        && let Some(bytes) = bundle.files.get(SLOT_SETTINGS)
        && let Ok(value) = parse_and_validate(bytes)
    {
        return Ok(value);
    }

    if let Some(error) = previous_err {
        return Err(error);
    }
    Ok(default_value())
}

/// 将单个设置文件与最新有效影子快照中的其余槽位合并后写入 L2 备份（保留账号与进程槽位）。
pub(crate) fn sync_settings_file_snapshot(
    settings_path: &Path,
    backup_dir: &Path,
) -> Result<bool, String> {
    let bytes = fs::read(settings_path).map_err(|error| format!("读取已保存设置失败：{error}"))?;
    let mut files = load_latest_valid_snapshot(backup_dir)
        .ok()
        .flatten()
        .map(|bundle| bundle.files)
        .unwrap_or_default();
    files.insert(SLOT_SETTINGS.to_owned(), bytes);
    save_snapshot(backup_dir, &files)
}

/// 节流检查：距离上次同步不足节流间隔时跳过，首次或超期后立即允许同步。
fn should_sync_now(now: Instant) -> bool {
    let Ok(mut guard) = LAST_SNAPSHOT_SYNC.lock() else {
        return true;
    };
    if let Some(previous) = *guard
        && now.saturating_duration_since(previous) < SNAPSHOT_THROTTLE
    {
        return false;
    }
    *guard = Some(now);
    true
}

/// 主保存成功后同步 L2 影子快照；任何快照异常仅记录日志，绝不阻断主设置保存。
pub(crate) fn sync_after_save(
    settings_path: &Path,
    storage_paths: Option<&StoragePaths>,
    backup_dir: Option<&Path>,
    throttled: bool,
) {
    if throttled && !should_sync_now(Instant::now()) {
        return;
    }
    let result = match (storage_paths, backup_dir) {
        (Some(paths), _) if paths.backup_dir().is_some() => capture_from_storage(paths),
        (_, Some(dir)) => sync_settings_file_snapshot(settings_path, dir),
        _ => Ok(false),
    };
    if let Err(error) = result {
        crate::diagnostics::backend_log::warn(
            "storage",
            &format!("同步本机设置影子快照失败（主设置已保存）：{error}"),
        );
    }
}

/// 读取最新有效影子快照中的设置槽位原始字节，供外部测试与诊断调用。
#[cfg(test)]
pub(crate) fn read_snapshot_settings_bytes(backup_dir: &Path) -> Option<Vec<u8>> {
    load_latest_valid_snapshot(backup_dir)
        .ok()
        .flatten()
        .and_then(|mut bundle| bundle.files.remove(SLOT_SETTINGS))
}

/// 构造包含指定槽位的影子快照，供独立测试验证跨槽位保留。
#[cfg(test)]
pub(crate) fn seed_snapshot_slots(
    backup_dir: &Path,
    slots: std::collections::BTreeMap<String, Vec<u8>>,
) -> Result<bool, String> {
    save_snapshot(backup_dir, &slots)
}

#[cfg(test)]
#[path = "client_settings_backup_tests.rs"]
mod tests;
