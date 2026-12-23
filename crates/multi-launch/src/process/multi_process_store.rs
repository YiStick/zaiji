// 持久保存托管进程身份和首窗更新状态，不保存游戏或账号凭据。
use crate::{
    multi_account_process::{self, AccountProcess},
    multi_game_update::{UpdateOutcome, UpdateWeek},
    multi_launch::validate_id,
    runtime::StoragePaths,
    storage::json_store::{self, LoadSource, LoadedJson},
};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, HashMap},
    fs::{self, TryLockError},
    path::{Path, PathBuf},
    time::{Duration, Instant},
};

#[derive(Serialize, Deserialize)]
pub(crate) struct ProcessFile {
    // 明确格式版本；每条记录包含稳定窗口标识及系统进程身份。
    version: u32,
    pub processes: Vec<AccountProcess>,
    // 暂停后续启动的首窗，必须指向同一文件中的进程身份。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub update_window: Option<String>,
    // 规范化安装目录对应的周更编号。旧记录缺少该字段时没有已确认的安装。
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    completed_update_checks: BTreeMap<PathBuf, UpdateWeek>,
}

impl ProcessFile {
    /// game_root 为已核实的安装目录，week 为本轮周更编号；同一安装本周确认后直接放行。
    pub(crate) fn needs_update_check(&self, game_root: &Path, week: UpdateWeek) -> bool {
        self.completed_update_checks.get(game_root) != Some(&week)
    }
}

// 位于本客户端应用目录，与账号凭据和官方游戏缓存分离。
pub(crate) fn root(paths: &StoragePaths) -> PathBuf {
    paths.windows_dir()
}

// 跨客户端串行处理恢复、启动和记录写入，避免重复创建同一窗口。
pub(crate) fn lock(root: &Path) -> Result<fs::File, String> {
    let file = lock_file(root)?;
    file.try_lock()
        .map_err(|error| format!("其他崽记正在处理窗口进程，请稍后重试：{error}"))?;
    Ok(file)
}

/// root 为应用进程记录目录；打开共同使用的锁文件，调用者决定等待预算。
fn lock_file(root: &Path) -> Result<fs::File, String> {
    crate::multi_account_environment::private_directory(root)?;
    fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(root.join("processes.lock"))
        .map_err(|error| error.to_string())
}

// 校验反序列化后的窗口进程记录；版本、数量与首窗归属均须合法。
pub(crate) fn parse_bytes(bytes: &[u8]) -> Result<ProcessFile, String> {
    let file: ProcessFile = serde_json::from_slice(bytes)
        .map_err(|error| format!("窗口进程记录损坏，已保留原文件：{error}"))?;
    if file.version != 1 || file.processes.len() > 100 {
        return Err("窗口进程记录版本或数量无效。".into());
    }
    if let Some(id) = &file.update_window
        && !file
            .processes
            .iter()
            .any(|process| &process.window_id == id)
    {
        return Err("首窗更新记录缺少关联进程。".into());
    }
    Ok(file)
}

// 损坏或未知版本明确报错，不静默覆盖仍可用于恢复的原始记录；主文件缺失时自动回查上一版备份。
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

// 读取窗口进程记录，主文件缺失时自动从 `.previous.json` 自愈。
pub(crate) fn load(root: &Path) -> Result<ProcessFile, String> {
    load_with_source(root).map(|loaded| loaded.value)
}

/// root 为进程记录目录，file 为包含已确认周更状态的完整记录。
/// 提交前校验既有文件并保留 `.previous.json`，再经临时文件刷盘后原子替换。
pub(crate) fn save(root: &Path, file: &ProcessFile) -> Result<(), String> {
    let bytes = serde_json::to_vec_pretty(file).map_err(|error| error.to_string())?;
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

/// 返回指定目录的进程记录是否存在且来源为主文件或上一版备份（便于恢复逻辑判断）。
pub(crate) fn is_from_previous(source: LoadSource) -> bool {
    source == LoadSource::Previous
}

/// registry 为进程记录目录，original 为原首窗身份，active 为当前存活进程（引擎自重启后可能变化）。
/// game_root 和 week 确定完成标记的归属，outcome 决定是否还要等待首窗退出。
pub(crate) fn record_update_check(
    registry: &Path,
    original: &AccountProcess,
    active: &AccountProcess,
    game_root: &Path,
    week: Option<UpdateWeek>,
    outcome: UpdateOutcome,
) -> Result<(), String> {
    // 有竞争时等待短暂的登记事务结束；首窗的整个下载过程不持有文件锁。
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
        record.window_id == original.window_id
            && record.pid == original.pid
            && record.created == original.created
            && record.image.eq_ignore_ascii_case(&original.image)
    });
    let Some(index) =
        position.filter(|_| file.update_window.as_deref() == Some(&original.window_id))
    else {
        return Err("首窗更新记录已变化，请重新启动多开。".into());
    };
    // 只保留本周已确认的安装，含已是最新版和已应用补丁两种结果。
    if let Some(week) = week {
        file.completed_update_checks
            .retain(|_, checked_week| *checked_week == week);
        file.completed_update_checks
            .insert(game_root.to_path_buf(), week);
    }
    if outcome == UpdateOutcome::Current {
        file.update_window = None;
    } else if active != original {
        // 引擎补丁自重启后替换登记为新进程身份，关闭前继续阻止其他启动。
        file.processes[index] = active.clone();
    }
    // 应用补丁后仍保留首窗标记，直至目标进程退出；关闭失败时也能保留成功结果。
    save(registry, &file)
}

// 过滤已退出及 PID 被复用的记录；冲突身份不能擅自选择其一。
pub(crate) fn live(
    records: Vec<AccountProcess>,
) -> Result<HashMap<String, AccountProcess>, String> {
    let mut result: HashMap<String, AccountProcess> = HashMap::new();
    for record in records {
        validate_id(&record.window_id)?;
        if !Path::new(&record.image).file_name().is_some_and(|name| {
            let name = name.to_string_lossy();
            name.eq_ignore_ascii_case("onmyoji.exe")
                || name.eq_ignore_ascii_case("onmyoji_future.exe")
        }) {
            return Err("窗口进程记录中的程序路径无效。".into());
        }
        if !multi_account_process::is_running(&record)? {
            continue;
        }
        if let Some(previous) = result.get(&record.window_id)
            && (previous.pid != record.pid
                || previous.created != record.created
                || !previous.image.eq_ignore_ascii_case(&record.image))
        {
            return Err("同一窗口存在冲突的游戏进程记录，请检查仍在运行的游戏。".into());
        }
        if result
            .values()
            .any(|other| other.pid == record.pid && other.window_id != record.window_id)
        {
            return Err("同一游戏进程被多个窗口记录占用，请检查窗口配置。".into());
        }
        result.insert(record.window_id.clone(), record);
    }
    Ok(result)
}

#[cfg(test)]
#[path = "multi_process_recovery_tests.rs"]
mod tests;
