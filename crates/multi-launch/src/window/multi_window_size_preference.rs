//! 恢复并保存固定窗口尺寸偏好，只应用于本客户端已核实的游戏窗口。

use crate::{
    multi_config_files,
    multi_launch::LaunchState,
    multi_layout_targets,
    runtime::{MultiServices, StoragePaths},
};
use serde::Serialize;
use std::{
    fs,
    path::Path,
    sync::{
        Arc, Mutex, OnceLock,
        atomic::{AtomicU8, AtomicU64, Ordering},
    },
    time::Instant,
};
use windows_sys::Win32::Foundation::HWND;

// 只有读取或保存成功才公布偏好。未知时保留窗口当前样式。
const UNLOCKED: u8 = 1;
const LOCKED: u8 = 2;
static POLICY: AtomicU8 = AtomicU8::new(0);
static UPDATE: Mutex<()> = Mutex::new(());
const FILE_NAME: &str = "window-size-lock.json";

/// 记录是否启用及当前运行窗口的应用异常。偏好提交成功后才返回新的 locked 值。
#[derive(Serialize)]
pub struct SizeLockStatus {
    /// 本机保存的有效偏好，默认可手动调整尺寸。
    pub locked: bool,
    /// 有个别窗口未应用时的提示；重试可重新核实当前窗口。
    pub error: Option<String>,
}

/// root 为应用设置目录，缺失代表首次使用，损坏时保留原件并报告。
fn load(root: &Path) -> Result<bool, String> {
    // path 固定为本偏好的布尔值文件，不使用游戏目录。
    let path = root.join(FILE_NAME);
    if !multi_config_files::ordinary(&path)? {
        return Ok(false);
    }
    // value 大小有界，只接受 JSON 布尔值。
    let value = fs::read(path).map_err(|error| format!("无法读取固定窗口尺寸：{error}"))?;
    if value.len() > 64 {
        return Err("固定窗口尺寸的设置文件过大，已保留原文件。".into());
    }
    serde_json::from_slice(&value).map_err(|_| "固定窗口尺寸设置格式无效，已保留原文件。".into())
}

/// locked 为通过校验的已保存值，提供给窗口发现和恢复流程。
fn publish(locked: bool) {
    POLICY.store(if locked { LOCKED } else { UNLOCKED }, Ordering::Release);
}

/// paths 启动时先恢复偏好，然后由恢复流程对已运行窗口应用。
pub fn restore(paths: &StoragePaths) {
    match load(&paths.settings_dir()) {
        Ok(locked) => publish(locked),
        Err(error) => crate::logging::warn("multi", &format!("恢复固定窗口尺寸失败：{error}")),
    }
}

/// hwnd 已由正常窗口操作核实归属；按当前有效偏好应用。批量启动期间暂缓，排列完成后统一应用。
pub(crate) fn apply_configured(hwnd: HWND) -> Result<(), String> {
    // 与设置命令串行，避免旧偏好在新设置已应用后覆盖同一个窗口。
    let _update = UPDATE.lock().map_err(|_| "固定窗口尺寸设置暂不可用。")?;
    match decision(POLICY.load(Ordering::Acquire), deferred()) {
        Some(locked) => super::apply_policy(hwnd, locked),
        None => Ok(()),
    }
}

/// policy 为已发布偏好，is_deferred 表示批量启动尚未结束；暂缓时返回 None，否则返回目标锁定态。
fn decision(policy: u8, is_deferred: bool) -> Option<Option<bool>> {
    if is_deferred {
        return None;
    }
    Some(match policy {
        LOCKED => Some(true),
        UNLOCKED => Some(false),
        _ => None,
    })
}

/// 暂缓截止的毫秒时刻（相对进程内计时起点）；0 表示没有暂缓。
static DEFER_DEADLINE_MS: AtomicU64 = AtomicU64::new(0);
// 暂缓最长两分钟，与批次寿命一致，前端异常未结束批次时也会自动恢复应用。
const DEFER_LIMIT_MS: u64 = 120_000;
static CLOCK: OnceLock<Instant> = OnceLock::new();

/// 当前进程内的单调毫秒数，仅用于比较暂缓截止，不涉及系统时间。
fn now_ms() -> u64 {
    CLOCK.get_or_init(Instant::now).elapsed().as_millis() as u64
}

/// 是否仍处于批量启动的暂缓期内。
fn deferred() -> bool {
    now_ms() < DEFER_DEADLINE_MS.load(Ordering::Acquire)
}

/// 批量启动准备完成时调用：窗口加载期间同步修改样式会阻塞游戏界面线程，改到排列完成后再应用。
pub(crate) fn defer_until_batch_ends() {
    DEFER_DEADLINE_MS.store(now_ms() + DEFER_LIMIT_MS, Ordering::Release);
}

/// 批次释放时取消暂缓；之后新窗口按偏好立即应用。
pub(crate) fn cancel_deferral() {
    DEFER_DEADLINE_MS.store(0, Ordering::Release);
}

/// 批量启动全部完成并排列后调用：在后台统一启用最大化按钮并应用固定尺寸偏好，遇窗口瞬时忙碌做短退避重试。
pub fn resume_after_batch(launch: Arc<LaunchState>) {
    cancel_deferral();
    std::thread::spawn(move || {
        for attempt in 0..3 {
            let outcome = {
                let Ok(_update) = UPDATE.lock() else {
                    return;
                };
                if deferred() {
                    return;
                }
                let locked = decision(POLICY.load(Ordering::Acquire), false).flatten();
                apply_running(&launch, locked)
            };
            match outcome {
                Ok(()) => return,
                Err(_) if attempt < 2 => {
                    std::thread::sleep(std::time::Duration::from_millis(60));
                }
                Err(error) => {
                    crate::logging::warn(
                        "multi",
                        &format!("启动完成后应用窗口缩放样式失败：{error}"),
                    );
                }
            }
        }
    });
}

/// state 提供已托管窗口，locked 为目标锁定态（为空时仅启用最大化按钮）。返回首次出现的应用异常。
fn apply_running(state: &LaunchState, locked: Option<bool>) -> Result<(), String> {
    // ids 先在短锁内复制，窗口枚举和样式更新均在锁外完成。
    let ids: Vec<_> = state
        .0
        .lock()
        .map_err(|_| "运行窗口状态不可用。")?
        .keys()
        .cloned()
        .collect();
    // 首条错误用于界面反馈；一个窗口忙碌也继续处理其他托管主窗。
    let mut first_error = None;
    for group in ids.chunks(50) {
        match multi_layout_targets::resolve(group, state) {
            Ok(windows) => {
                for hwnd in windows.into_values() {
                    if !crate::multi_window_responsive::is_responsive_window(hwnd) {
                        first_error
                            .get_or_insert_with(|| "部分游戏窗口暂未响应，请稍后重试。".to_owned());
                        continue;
                    }
                    if let Err(error) = super::apply_policy(hwnd, locked) {
                        first_error.get_or_insert(error);
                    }
                }
            }
            Err(error) => {
                first_error.get_or_insert(error);
            }
        }
    }
    first_error.map_or(Ok(()), Err)
}

/// locked 为空时读设置，非空时先原子保存再应用；services 提供路径及受管窗口。
pub fn configure_window_size_lock(
    locked: Option<bool>,
    services: &MultiServices,
) -> Result<SizeLockStatus, String> {
    let _update = UPDATE.lock().map_err(|_| "固定窗口尺寸设置暂不可用。")?;
    let root = services.paths.settings_dir();
    let previous = load(&root)?;
    let Some(locked) = locked else {
        return Ok(SizeLockStatus {
            locked: previous,
            error: None,
        });
    };
    // 先提交可恢复的偏好；部分窗口需要等待其他操作结束时仍保留用户的选择。
    let bytes = if locked {
        b"true".as_slice()
    } else {
        b"false".as_slice()
    };
    multi_config_files::replace(&root, FILE_NAME, bytes)?;
    publish(locked);
    Ok(SizeLockStatus {
        locked,
        error: apply_running(&services.launch, Some(locked)).err(),
    })
}

#[cfg(test)]
#[path = "multi_window_size_preference_tests.rs"]
mod tests;
