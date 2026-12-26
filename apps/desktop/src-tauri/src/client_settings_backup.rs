//! 本机设置缺失自愈（`.previous.json` + L2 影子快照）与带尾随补刷的防抖影子同步辅助。

use std::{
    fs,
    io::ErrorKind,
    path::{Path, PathBuf},
    sync::{
        Mutex, OnceLock,
        atomic::{AtomicBool, Ordering},
    },
    thread,
    time::{Duration, Instant},
};
use zaiji_multi_launch::{
    SLOT_SETTINGS, StoragePaths, capture_from_storage, load_latest_valid_snapshot, save_snapshot,
};

const SNAPSHOT_THROTTLE: Duration = Duration::from_millis(500);
const TRAILING_DELAY: Duration = Duration::from_millis(550);

#[derive(Clone)]
enum PendingSyncTarget {
    Storage(StoragePaths),
    SingleFile(PathBuf, PathBuf),
}

impl PendingSyncTarget {
    fn backup_dir(&self) -> Option<&Path> {
        match self {
            Self::Storage(paths) => paths.backup_dir(),
            Self::SingleFile(_, dir) => Some(dir.as_path()),
        }
    }
}

static LAST_SNAPSHOT_SYNC: Mutex<Option<Instant>> = Mutex::new(None);
static PENDING_L2_TARGET: Mutex<Option<PendingSyncTarget>> = Mutex::new(None);
static TRAILING_WORKER_ACTIVE: AtomicBool = AtomicBool::new(false);
static BACKUP_IO_LOCK: OnceLock<Mutex<()>> = OnceLock::new();

/// 当主设置文件 `NotFound` 时，按 L1 `.previous.json` -> L2 影子快照顺序尝试校验恢复。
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
    match previous_err {
        Some(error) => Err(error),
        None => Ok(default_value()),
    }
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

fn should_sync_now(now: Instant) -> bool {
    let Ok(mut guard) = LAST_SNAPSHOT_SYNC.lock() else {
        return true;
    };
    if let Some(prev) = *guard
        && now.saturating_duration_since(prev) < SNAPSHOT_THROTTLE
    {
        return false;
    }
    *guard = Some(now);
    true
}

fn build_sync_target(
    settings_path: &Path,
    storage_paths: Option<&StoragePaths>,
    backup_dir: Option<&Path>,
) -> Option<PendingSyncTarget> {
    match (storage_paths, backup_dir) {
        (Some(paths), _) if paths.backup_dir().is_some() => {
            Some(PendingSyncTarget::Storage(paths.clone()))
        }
        (_, Some(dir)) => Some(PendingSyncTarget::SingleFile(
            settings_path.to_path_buf(),
            dir.to_path_buf(),
        )),
        _ => None,
    }
}

fn execute_sync_target(target: &PendingSyncTarget) {
    let _io_guard = BACKUP_IO_LOCK
        .get_or_init(|| Mutex::new(()))
        .lock()
        .unwrap_or_else(|e| e.into_inner());
    let result = match target {
        PendingSyncTarget::Storage(paths) => capture_from_storage(paths),
        PendingSyncTarget::SingleFile(path, dir) => sync_settings_file_snapshot(path, dir),
    };
    if let Err(error) = result {
        crate::diagnostics::backend_log::warn(
            "storage",
            &format!("同步本机设置影子快照失败（主设置已保存）：{error}"),
        );
    }
}

/// 立即同步冲刷所有挂起的尾随 L2 影子备份（供延迟定时器与应用退出钩子共用）。
pub(crate) fn flush_pending_sync() {
    let pending = PENDING_L2_TARGET.lock().ok().and_then(|mut s| s.take());
    if let Some(target) = pending {
        if let Ok(mut last) = LAST_SNAPSHOT_SYNC.lock() {
            *last = Some(Instant::now());
        }
        execute_sync_target(&target);
    }
}

fn schedule_trailing_flush(target: PendingSyncTarget) {
    if let Ok(mut slot) = PENDING_L2_TARGET.lock() {
        *slot = Some(target);
    }
    if TRAILING_WORKER_ACTIVE
        .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
        .is_ok()
    {
        thread::spawn(|| {
            loop {
                thread::sleep(TRAILING_DELAY);
                flush_pending_sync();
                TRAILING_WORKER_ACTIVE.store(false, Ordering::Release);
                let more = PENDING_L2_TARGET.lock().ok().is_some_and(|s| s.is_some());
                if !more
                    || TRAILING_WORKER_ACTIVE
                        .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
                        .is_err()
                {
                    break;
                }
            }
        });
    }
}

/// 主保存成功后同步 L2 影子快照；命中 500ms 节流时自动登记尾随补刷任务，绝不丢失最后一次修改。
pub(crate) fn sync_after_save(
    settings_path: &Path,
    storage_paths: Option<&StoragePaths>,
    backup_dir: Option<&Path>,
    throttled: bool,
) {
    let Some(target) = build_sync_target(settings_path, storage_paths, backup_dir) else {
        return;
    };
    if throttled && !should_sync_now(Instant::now()) {
        schedule_trailing_flush(target);
        return;
    }
    if let Ok(mut slot) = PENDING_L2_TARGET.lock()
        && slot.as_ref().and_then(PendingSyncTarget::backup_dir) == target.backup_dir()
    {
        *slot = None;
    }
    execute_sync_target(&target);
}

#[cfg(test)]
pub(crate) fn read_snapshot_settings_bytes(backup_dir: &Path) -> Option<Vec<u8>> {
    load_latest_valid_snapshot(backup_dir)
        .ok()
        .flatten()
        .and_then(|mut bundle| bundle.files.remove(SLOT_SETTINGS))
}

#[cfg(test)]
#[path = "client_settings_backup_tests.rs"]
mod tests;
