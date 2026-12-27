// 持久保存托管进程身份和首窗更新状态，不保存游戏或账号凭据。
use crate::{
    multi_account_process::AccountProcess,
    multi_game_update::{UpdateOutcome, UpdateWeek},
    multi_launch::normalize_id,
    runtime::StoragePaths,
    storage::json_store::{self, LoadSource, LoadedJson},
};
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    fs::{self, TryLockError},
    path::{Path, PathBuf},
    time::{Duration, Instant},
};

#[path = "multi_process_store_parse.rs"]
mod parse;
use parse::normalize_and_validate_strict;
pub(crate) use parse::{live, parse_bytes};

#[derive(Clone, Serialize, Deserialize)]
pub(crate) struct ProcessFile {
    pub(super) version: u32,
    pub processes: Vec<AccountProcess>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub update_window: Option<String>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    completed_update_checks: BTreeMap<PathBuf, UpdateWeek>,
}

impl ProcessFile {
    /// game_root 为已核实的安装目录，week 为本轮周更编号；同一安装本周确认后直接放行。
    pub(crate) fn needs_update_check(&self, game_root: &Path, week: UpdateWeek) -> bool {
        self.completed_update_checks.get(game_root) != Some(&week)
    }
}

pub(crate) fn root(paths: &StoragePaths) -> PathBuf {
    paths.windows_dir()
}

pub(crate) fn lock(root: &Path) -> Result<fs::File, String> {
    let file = lock_file(root)?;
    file.try_lock()
        .map_err(|error| format!("其他崽记正在处理窗口进程，请稍后重试：{error}"))?;
    Ok(file)
}

fn lock_file(root: &Path) -> Result<fs::File, String> {
    crate::multi_account_environment::private_directory_labeled(root, "窗口进程目录")?;
    fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(root.join("processes.lock"))
        .map_err(|error| error.to_string())
}

pub(crate) fn load_with_source(root: &Path) -> Result<LoadedJson<ProcessFile>, String> {
    json_store::load_with_previous(
        &root.join("processes.json"),
        &root.join("processes.previous.json"),
        "窗口进程记录",
        || ProcessFile {
            version: 1,
            processes: Vec::new(),
            update_window: None,
            completed_update_checks: BTreeMap::new(),
        },
        parse_bytes,
    )
}

pub(crate) fn load(root: &Path) -> Result<ProcessFile, String> {
    load_with_source(root).map(|loaded| loaded.value)
}

/// 写前执行唯一性与程序名全量校验，再保留 `.previous.json` 并经唯一临时文件原子替换。
pub(crate) fn save(root: &Path, file: &ProcessFile) -> Result<(), String> {
    let mut normalized = file.clone();
    normalize_and_validate_strict(&mut normalized)?;
    let bytes = serde_json::to_vec_pretty(&normalized).map_err(|error| error.to_string())?;
    let primary = root.join("processes.json");
    json_store::save_atomic_with_previous(
        &primary,
        &root.join("processes.previous.json"),
        &root.join("processes.next.json"),
        "窗口进程记录",
        &bytes,
        || {
            let existing =
                fs::read(&primary).map_err(|error| format!("无法读取窗口进程记录：{error}"))?;
            parse_bytes(&existing).map(|_| ())
        },
    )
}

pub(crate) fn is_from_previous(source: LoadSource) -> bool {
    source == LoadSource::Previous
}

pub(crate) fn record_update_check(
    registry: &Path,
    original: &AccountProcess,
    active: &AccountProcess,
    game_root: &Path,
    week: Option<UpdateWeek>,
    outcome: UpdateOutcome,
) -> Result<(), String> {
    let orig_wid = normalize_id(&original.window_id)?;
    let lock = lock_file(registry)?;
    let deadline = Instant::now() + Duration::from_secs(2);
    loop {
        match lock.try_lock() {
            Ok(()) => break,
            Err(TryLockError::WouldBlock) if Instant::now() < deadline => {
                std::thread::sleep(Duration::from_millis(50));
            }
            Err(error) => return Err(format!("无法结束首窗更新状态：{error}")),
        }
    }
    let mut file = load(registry)?;
    let position = file.processes.iter().position(|record| {
        record.window_id == orig_wid
            && record.pid == original.pid
            && record.created == original.created
            && record.image.eq_ignore_ascii_case(&original.image)
    });
    let Some(index) = position.filter(|_| file.update_window.as_deref() == Some(orig_wid.as_str()))
    else {
        return Err("首窗更新记录已变化，请重新启动多开。".into());
    };
    if let Some(week) = week {
        file.completed_update_checks
            .retain(|_, checked_week| *checked_week == week);
        file.completed_update_checks
            .insert(game_root.to_path_buf(), week);
    }
    if outcome == UpdateOutcome::Current {
        file.update_window = None;
    } else if active != original {
        file.processes[index] = AccountProcess {
            window_id: orig_wid,
            ..active.clone()
        };
    }
    save(registry, &file)
}

/// 首窗热更新自动关闭后，加锁清理 `processes.json` 中已关闭的首窗条目与 `update_window` 阻塞标记。
pub(crate) fn clear_closed_update_window(
    registry: &Path,
    window_id: &str,
    closed: &AccountProcess,
) -> Result<(), String> {
    let norm_wid = normalize_id(window_id)?;
    let lock = lock_file(registry)?;
    let deadline = Instant::now() + Duration::from_secs(2);
    loop {
        match lock.try_lock() {
            Ok(()) => break,
            Err(TryLockError::WouldBlock) if Instant::now() < deadline => {
                std::thread::sleep(Duration::from_millis(50));
            }
            Err(error) => return Err(format!("无法清理已关闭的首窗进程记录：{error}")),
        }
    }
    let mut file = load(registry)?;
    file.processes.retain(|rec| {
        !(rec.window_id == norm_wid && rec.pid == closed.pid && rec.created == closed.created)
    });
    if file.update_window.as_deref() == Some(norm_wid.as_str()) {
        file.update_window = None;
    }
    save(registry, &file)
}

#[cfg(test)]
use crate::multi_account_process;

#[cfg(test)]
#[path = "multi_process_recovery_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "multi_process_store_heal_tests.rs"]
mod heal_tests;
