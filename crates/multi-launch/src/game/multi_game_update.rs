// 按北京时间确定每周检查时段，联动监控 PatchCloud 与引擎补丁（bin_patch）直至登录界面就绪。
use crate::multi_account_process::{self, AccountProcess};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashSet,
    path::Path,
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

#[path = "multi_update_engine.rs"]
mod multi_update_engine;
#[path = "multi_update_log.rs"]
mod multi_update_log;
#[path = "multi_update_process.rs"]
mod multi_update_process;
#[path = "multi_update_progress.rs"]
mod multi_update_progress;
#[path = "multi_update_watch.rs"]
mod multi_update_watch;

use multi_update_engine::{EngineBaseline, has_pending_bin_patch};
use multi_update_log::UpdateLog;
use multi_update_process::is_launcher_running;
use multi_update_watch::{LiveMonitor, POLL_INTERVAL, wait_with};

/// game_root 为官方安装目录；启动新窗口前拦截正在拷贝的启动器或并发下的未应用引擎补丁。
/// 返回是否存在待应用引擎补丁，供调用方强制走单窗更新检查。
pub(crate) fn preflight_engine_patch(game_root: &Path) -> Result<bool, String> {
    if is_launcher_running(game_root, None)? {
        return Err("游戏启动器正在应用更新，请等待更新完成后再启动多开。".into());
    }
    let pending = has_pending_bin_patch(game_root)?;
    if pending && crate::multi_process_snapshot::has_running_game_clients()? {
        return Err(
            "检测到游戏目录存在未完成的引擎更新（bin_patch），请先关闭所有阴阳师窗口后再重新启动多开。"
                .into(),
        );
    }
    Ok(pending)
}

// UTC+8 时差和周三检查起点均以秒表示。
const SECONDS_PER_HOUR: u64 = 60 * 60;
const SECONDS_PER_DAY: u64 = 24 * SECONDS_PER_HOUR;
const BEIJING_OFFSET: u64 = 8 * SECONDS_PER_HOUR;
const CHECK_START: u64 = 7 * SECONDS_PER_HOUR;
// 星期编号从周一的 0 开始，Unix 纪元当天为周四。
const DAYS_PER_WEEK: u64 = 7;
const EPOCH_WEEKDAY: u64 = 3;
const WEDNESDAY: u64 = 2;

/// 一轮周更以北京时间周三对应的自然日编号表示，从 Unix 纪元起按日计数。
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(transparent)]
pub(crate) struct UpdateWeek(u64);

impl UpdateWeek {
    /// now 为当前系统时间，仅北京时间周三 07:00（含）至当天结束返回本周编号。
    pub(crate) fn at(now: SystemTime) -> Option<Self> {
        // 先换算到北京时间，再拆出自然日编号和当天已过秒数。
        let local_seconds = now
            .duration_since(UNIX_EPOCH)
            .ok()?
            .as_secs()
            .checked_add(BEIJING_OFFSET)?;
        let day = local_seconds / SECONDS_PER_DAY;
        let seconds_in_day = local_seconds % SECONDS_PER_DAY;
        ((day + EPOCH_WEEKDAY) % DAYS_PER_WEEK == WEDNESDAY && seconds_in_day >= CHECK_START)
            .then_some(Self(day))
    }
}

// 普通检查与已发现的补丁使用不同等待预算，避免网络中断时启动后续窗口。
const CHECK_TIMEOUT: Duration = Duration::from_secs(90);
const UPDATE_TIMEOUT: Duration = Duration::from_secs(30 * 60);
// 引擎更新交接（onmyoji.exe 退出 -> Launch.exe 拷贝 -> 拉起新进程）的短暂空窗宽限。
const HANDOFF_GRACE: Duration = Duration::from_secs(15);
// 更新完成后先给游戏一次正常退出、保存窗口配置的短时间。
const CLOSE_GRACE: Duration = Duration::from_secs(3);

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum UpdateStage {
    // 检查首窗的补丁与引擎结果，期间暂不创建后续窗口。
    Checking,
    // 已有更新，等待游戏下载、应用补丁与必要的引擎重启。
    Updating,
    // 补丁已应用，等待确认窗口进程退出。
    Closing,
}

/// 首窗已得到明确的补丁结果，失败和未确认结果由等待方法返回错误。
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum UpdateOutcome {
    // 首窗确认资源和引擎均已是当前版本，可以继续启动。
    Current,
    // 首窗完成补丁或引擎更新并进入界面，需要关闭首窗后重开多开。
    Updated,
}

/// 首窗检查完成后的结果与当前实际运行的进程身份。
pub(crate) struct UpdateResult {
    // 本轮检查结论。
    pub(crate) outcome: UpdateOutcome,
    // 当前存活的目标进程；引擎自重启后指向重启产生的新进程。
    pub(crate) process: AccountProcess,
}

/// 首窗等待异常中止时的存活复核结论，严防在引擎自重启（P1 -> Launch.exe -> P2）期间误清仍在运行的首窗。
pub(crate) enum FailedWatchStatus {
    /// 原首窗及任何自重启候选进程与启动器均已确定退出，可安全清理死 `update_window` 毒丸。
    ConfirmedClosed,
    /// 检测到引擎自重启接班新进程仍在运行，须同步更新三端进程身份并继续保留 `update_window` 屏障。
    RestartedAlive(AccountProcess),
    /// 原首窗仍存活、启动器正在拷贝或状态未知/多候选歧义，保守保留原记录绝不误清。
    KeepExisting,
}

// 进程生成前采集的日志与引擎基线，仅用于这一个窗口。
pub(crate) struct UpdateWatch {
    // 首窗独立日志监视器。
    log: UpdateLog,
    // 官方安装目录与首窗的引擎版本基线。
    engine: EngineBaseline,
}

impl UpdateWatch {
    /// game_root 为官方安装目录，instance 为本次准备好的游戏工作目录。
    pub(crate) fn capture(game_root: &Path, instance: &Path) -> Result<Self, String> {
        Ok(Self {
            log: UpdateLog::capture(instance)?,
            engine: EngineBaseline::capture(game_root, instance)?,
        })
    }

    /// process 是本轮首窗的已登记身份，notify 汇报检查和更新阶段。
    /// 返回日志与引擎状态共同证实的结果；未知、失败或超时均须中止本轮。
    pub(crate) fn wait(
        &mut self,
        process: &AccountProcess,
        excluded_pids: &HashSet<u32>,
        notify: &mut dyn FnMut(UpdateStage),
    ) -> Result<UpdateResult, String> {
        let mut monitor = LiveMonitor(&self.engine, excluded_pids);
        wait_with(
            &mut self.log,
            process,
            &mut monitor,
            notify,
            CHECK_TIMEOUT,
            UPDATE_TIMEOUT,
            HANDOFF_GRACE,
        )
    }

    /// 在 `wait` 失败后复核首窗真实存活与引擎自重启接班状态，遵循诚实未知态保留与零干扰守则。
    pub(crate) fn inspect_after_error(
        &self,
        original: &AccountProcess,
        excluded_pids: &HashSet<u32>,
    ) -> FailedWatchStatus {
        match multi_account_process::is_running(original) {
            Ok(true) | Err(_) => return FailedWatchStatus::KeepExisting,
            Ok(false) => {}
        }
        if !matches!(self.engine.launcher_running(), Ok(false)) {
            return FailedWatchStatus::KeepExisting;
        }
        match self.engine.find_restarted(original, excluded_pids) {
            Ok(Some(next)) => match multi_account_process::is_running(&next) {
                Ok(true) | Err(_) => FailedWatchStatus::RestartedAlive(next),
                Ok(false) => FailedWatchStatus::ConfirmedClosed,
            },
            Ok(None) => FailedWatchStatus::ConfirmedClosed,
            Err(_) => FailedWatchStatus::KeepExisting,
        }
    }
}

/// process 为已完成更新并进入界面的首窗进程。优先请求正常退出，超时才核对终止句柄。
pub(crate) fn close_updated(process: &AccountProcess) -> Result<(), String> {
    if crate::multi_window::request_close(process).is_ok() {
        // deadline 为正常退出的宽限期，超过后再执行原有的终止检查。
        let deadline = Instant::now() + CLOSE_GRACE;
        while Instant::now() < deadline {
            if !multi_account_process::is_running(process)? {
                return Ok(());
            }
            thread::sleep(POLL_INTERVAL);
        }
    }
    if multi_account_process::is_running(process)? {
        multi_account_process::terminate(process)?;
    }
    Ok(())
}

#[cfg(test)]
#[path = "multi_game_update_tests.rs"]
mod tests;
