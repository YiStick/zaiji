// 轮询首窗日志与引擎补丁状态，处理资源热更、bin_patch 应用与 Launch.exe 自重启交接。
use super::{
    UpdateOutcome, UpdateResult, UpdateStage, multi_update_engine::EngineBaseline,
    multi_update_log::UpdateLog, multi_update_progress::Progress,
};
use crate::multi_account_process::{self, AccountProcess};
use std::{
    collections::HashSet,
    thread,
    time::{Duration, Instant},
};

// 每次轮询间隔，平衡更新状态响应速度与磁盘读取开销。
pub(super) const POLL_INTERVAL: Duration = Duration::from_millis(100);

/// 抽象首窗进程和引擎目录探测，便于离线单测回放两阶段更新与自重启。
pub(super) trait UpdateMonitor {
    /// process 为当前跟踪的窗口进程；返回该进程是否仍在运行。
    fn is_running(&mut self, process: &AccountProcess) -> Result<bool, String>;
    /// 检查 bin_patch 是否存在待应用补丁或本次新写入内容。
    fn has_patch_activity(&mut self) -> Result<bool, String>;
    /// 检查 bin_patch 是否仍有未应用到 bin 的补丁文件。
    fn has_pending_patch(&mut self) -> Result<bool, String>;
    /// 检查 bin 目录版本文件或可执行程序是否已更新。
    fn has_engine_changed(&mut self) -> Result<bool, String>;
    /// 检查对应的 Launch.exe 是否正在应用更新。
    fn launcher_running(&mut self) -> Result<bool, String>;
    /// original 为已退出的原进程；查找引擎更新后拉起的新游戏进程。
    fn find_restarted(
        &mut self,
        original: &AccountProcess,
    ) -> Result<Option<AccountProcess>, String>;
    /// duration 为轮询等待时长。
    fn sleep(&mut self, duration: Duration);
}

/// 真实运行环境的探测适配器，携带其他受管窗口的已登记 PID 集合防误接管。
pub(super) struct LiveMonitor<'a>(pub(super) &'a EngineBaseline, pub(super) &'a HashSet<u32>);

impl UpdateMonitor for LiveMonitor<'_> {
    fn is_running(&mut self, process: &AccountProcess) -> Result<bool, String> {
        multi_account_process::is_running(process)
    }
    fn has_patch_activity(&mut self) -> Result<bool, String> {
        self.0.has_patch_activity()
    }
    fn has_pending_patch(&mut self) -> Result<bool, String> {
        self.0.has_pending_patch()
    }
    fn has_engine_changed(&mut self) -> Result<bool, String> {
        self.0.has_changed()
    }
    fn launcher_running(&mut self) -> Result<bool, String> {
        self.0.launcher_running()
    }
    fn find_restarted(
        &mut self,
        original: &AccountProcess,
    ) -> Result<Option<AccountProcess>, String> {
        self.0.find_restarted(original, self.1)
    }
    fn sleep(&mut self, duration: Duration) {
        thread::sleep(duration);
    }
}

/// 等待两阶段更新结束；普通检查与已发现补丁使用不同超时，引擎自重启后继续核对新进程日志。
#[allow(clippy::too_many_arguments)]
pub(super) fn wait_with(
    log: &mut UpdateLog,
    process: &AccountProcess,
    monitor: &mut dyn UpdateMonitor,
    notify: &mut dyn FnMut(UpdateStage),
    check_timeout: Duration,
    update_timeout: Duration,
    handoff_grace: Duration,
) -> Result<UpdateResult, String> {
    notify(UpdateStage::Checking);
    // active 跟踪当前存活的首窗进程；引擎自重启后会切换为新进程。
    let mut active = process.clone();
    // deadline 区分检查与下载预算；updating/updated/engine_seen 记录阶段状态。
    let mut deadline = Instant::now() + check_timeout;
    let mut updating = false;
    let mut updated = false;
    let mut engine_seen = false;
    // waiting_restart 表示原首窗在引擎更新期间退出，正在等待 Launch.exe 拉起新窗口。
    let mut waiting_restart = false;
    let mut handoff_idle_since: Option<Instant> = None;
    let mut enter_updating = |deadline: &mut Instant, updating: &mut bool| {
        if !*updating {
            *updating = true;
            *deadline = Instant::now() + update_timeout;
            notify(UpdateStage::Updating);
        }
    };
    loop {
        let patch_activity = monitor.has_patch_activity()?;
        let engine_changed = monitor.has_engine_changed()?;
        let launcher_active = monitor.launcher_running()?;
        if patch_activity || engine_changed || launcher_active {
            engine_seen = true;
            updated = true;
            enter_updating(&mut deadline, &mut updating);
        }
        if waiting_restart {
            if let Some(restarted) = monitor.find_restarted(&active)? {
                active = restarted;
                waiting_restart = false;
                handoff_idle_since = None;
            } else if launcher_active {
                handoff_idle_since = None;
            } else if handoff_idle_since
                .get_or_insert_with(Instant::now)
                .elapsed()
                >= handoff_grace
            {
                if monitor.has_pending_patch()? {
                    return Err(
                        "游戏引擎更新未完成（bin_patch 仍有未应用的更新文件）。请关闭所有游戏窗口并完成更新后再重新启动多开。"
                            .into(),
                    );
                }
                return Err(
                    "首窗在引擎更新后已退出，尚未确认重启后的游戏状态。请重新启动多开。".into(),
                );
            }
        } else {
            match log.poll()? {
                progress @ (Progress::Current | Progress::Updated)
                    if !monitor.has_pending_patch()? && !launcher_active =>
                {
                    if monitor.is_running(&active)? {
                        let outcome = if updated || matches!(progress, Progress::Updated) {
                            UpdateOutcome::Updated
                        } else {
                            UpdateOutcome::Current
                        };
                        return Ok(UpdateResult {
                            outcome,
                            process: active,
                        });
                    }
                }
                Progress::Failed(code) => {
                    return Err(format!(
                        "首窗游戏更新失败（{code}）。请在游戏内完成更新后，关闭窗口并重新启动多开。"
                    ));
                }
                Progress::Updating => {
                    updated = true;
                    enter_updating(&mut deadline, &mut updating);
                }
                _ => {}
            }
            if !monitor.is_running(&active)? {
                let handoff = engine_seen
                    || monitor.has_patch_activity()?
                    || monitor.has_engine_changed()?
                    || monitor.launcher_running()?;
                if !handoff {
                    return Err("首窗已退出，游戏更新结果未确认。请重新启动多开。".into());
                }
                let restarted = monitor.find_restarted(&active)?;
                log.reset_for_restart()?;
                engine_seen = true;
                updated = true;
                enter_updating(&mut deadline, &mut updating);
                if let Some(next) = restarted {
                    active = next;
                } else {
                    waiting_restart = true;
                    handoff_idle_since = None;
                }
                continue;
            }
        }
        if Instant::now() >= deadline {
            return Err(
                "等待首窗检查或更新超时。请在游戏内确认更新完成，关闭首窗后重新启动多开。".into(),
            );
        }
        monitor.sleep(POLL_INTERVAL);
    }
}

#[cfg(test)]
#[path = "multi_update_watch_tests.rs"]
mod tests;
