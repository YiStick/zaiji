// 专用绑定监听：持只读内核句柄锁定 PID、加锁读取档案、稳定核实身份后无缝保留游戏窗口转为已绑定运行态（零强杀）。
use crate::multi_account_identity::ensure_role;
use crate::multi_account_process::{self as process, AccountProcess};
use crate::{multi_binding_reader, multi_binding_state as state};
use crate::{multi_launch::normalize_id, runtime::MultiServices};
use std::{
    sync::Arc,
    time::{Duration, Instant},
};

#[path = "multi_binding_task.rs"]
mod task;
pub use task::BindingWatchState;
pub(crate) use task::{CancelSignal, StableRole};
use task::{PinnedProcessHandle, WatchKeyGuard, load_accounts_locked};

#[cfg(test)]
#[path = "multi_binding_watch_plan_a_tests.rs"]
mod plan_a_tests;
#[cfg(test)]
#[path = "multi_binding_watch_tests.rs"]
mod tests;

// 在后台启动监听，账号和专用窗口归一化后组成唯一任务标识。
pub fn start(services: MultiServices, account_id: String, window_id: String) {
    let (Ok(account_id), Ok(window_id)) = (normalize_id(&account_id), normalize_id(&window_id))
    else {
        return;
    };
    let key = format!("{account_id}:{window_id}");
    let Some(task_signal) = services.binding_watch.try_register(key.clone()) else {
        return;
    };
    let runner = services.clone();
    let handle = std::thread::spawn(move || {
        let rem_cancel = Arc::new(CancelSignal::default());
        #[rustfmt::skip]
        let _key_guard = WatchKeyGuard { services: runner.clone(), key, reminder_cancel: rem_cancel.clone() };
        if let Err((proc_id, err)) =
            watch(&runner, &account_id, &window_id, &task_signal, &rem_cancel)
            && !task_signal.is_cancelled()
        {
            state::error(&runner, &account_id, &proc_id, err);
        }
    });
    services.binding_watch.push_handle(handle);
}

#[rustfmt::skip]
fn watch(
    services: &MultiServices, id: &str, window_id: &str,
    task_signal: &Arc<CancelSignal>, reminder_cancel: &Arc<CancelSignal>,
) -> Result<(), (AccountProcess, String)> {
    let entry = load_accounts_locked(services).ok().and_then(|f| {
        f.accounts.into_iter().find(|r| r.id == id).and_then(|r| {
            let verified = r.binding_verified;
            r.active.filter(|p| p.window_id.eq_ignore_ascii_case(window_id)).map(|p| (p, verified))
        })
    });
    let Some((target, already_verified)) = entry else { return Ok(()); };
    let _pinned_handle = PinnedProcessHandle::open_readonly(target.pid);
    match process::is_running(&target) {
        Ok(true) => {}
        Ok(false) if already_verified => return Ok(()),
        Ok(false) => {
            mark_closed_early(services, id, &target);
            return Err((target, "绑定窗口已关闭，尚未完成绑定，可点击继续绑定。".into()));
        }
        Err(err) => return if already_verified { Ok(()) } else { Err((target, err)) },
    }
    state::update(services, id, &target, |record| {
        let changed = record.binding_error.take().is_some();
        Ok(((), changed))
    })
    .map_err(|error| (target.clone(), error))?;

    let (rem_services, rem_id, rem_target) = (services.clone(), id.to_owned(), target.clone());
    let (rem_task_sig, rem_cancel) = (task_signal.clone(), reminder_cancel.clone());
    let rem_handle = std::thread::spawn(move || {
        if !rem_cancel.wait_for(Duration::from_secs(60))
            && !rem_task_sig.is_cancelled()
            && state::remind(&rem_services, &rem_id, &rem_target).unwrap_or(false)
        {
            state::foreground(&rem_services);
        }
    });
    services.binding_watch.push_handle(rem_handle);

    let result = run(services, id, &target, task_signal, reminder_cancel);
    reminder_cancel.cancel();
    result.map_err(|error| (target, error))
}

/// 回收提前退出的未核实绑定子进程句柄，并将档案诚实标记为已关闭。
fn mark_closed_early(services: &MultiServices, id: &str, target: &AccountProcess) {
    if let Some(mut child) = services.launch.take_matching(&target.window_id, target) {
        let _ = child.try_wait();
    }
    let _ = state::update(services, id, target, |record| {
        let changed = !record.binding_closed;
        record.binding_closed = true;
        Ok(((), changed))
    });
}

/// 收口已完成角色核实的绑定会话：取消超时提醒、诚实同步当前窗口开闭态并唤醒主界面。
#[rustfmt::skip]
fn finalize_verified(
    services: &MultiServices, id: &str, target: &AccountProcess, reminder_cancel: &CancelSignal,
) -> Result<(), String> {
    reminder_cancel.cancel();
    let closed_now = !process::is_running(target).unwrap_or(true);
    state::update(services, id, target, |rec| {
        let changed = rec.binding_closed != closed_now || rec.binding_error.is_some();
        rec.binding_closed = closed_now;
        rec.binding_error = None;
        Ok(((), changed))
    })?;
    state::foreground(services);
    Ok(())
}

#[rustfmt::skip]
fn run(
    services: &MultiServices, id: &str, target: &AccountProcess,
    task_signal: &CancelSignal, reminder_cancel: &CancelSignal,
) -> Result<(), String> {
    let deadline = Instant::now() + Duration::from_secs(900);
    let mut stable = StableRole::default();
    while Instant::now() < deadline {
        if task_signal.is_cancelled() { return Ok(()); }
        let (verified, expected, previous) = state::update(services, id, target, |r| {
            Ok(((r.binding_verified, r.expected_role.clone(), r.role.clone()), false))
        })?;
        if verified {
            return finalize_verified(services, id, target, reminder_cancel);
        }
        if !process::is_running(target)? {
            mark_closed_early(services, id, target);
            return Err("绑定窗口已关闭，尚未完成绑定，可点击继续绑定。".into());
        }
        let role =
            multi_binding_reader::read(target, services.binding_reader.as_ref(), task_signal)?;
        if task_signal.is_cancelled() {
            return Ok(());
        }
        if let Some(role) = role.as_ref() {
            if !process::is_running(target)? {
                mark_closed_early(services, id, target);
                return Err("绑定窗口在身份核对期间已关闭，可点击继续绑定。".into());
            }
            reminder_cancel.cancel();
            state::logged_in(services, id, target)?;
            if let Err(error) = ensure_role(expected.as_ref(), role)
                .and_then(|_| ensure_role(previous.as_ref(), role))
            {
                state::error(services, id, target, error);
                stable.observe(None);
            } else if stable.observe(Some(role)) {
                state::verified(services, id, target, role)?;
                return finalize_verified(services, id, target, reminder_cancel);
            }
        } else {
            stable.observe(None);
        }
        if task_signal.wait_for(Duration::from_secs(2)) {
            return Ok(());
        }
    }
    Err("等待扫码绑定已超时，请关闭绑定窗口后继续绑定。".into())
}

// 更新重启后加锁读取并仅恢复尚未验证且尚未关闭的绑定监听，已验证转正窗口不重复挂监听。
pub fn resume(services: MultiServices) {
    let runner = services.clone();
    let handle = std::thread::spawn(move || {
        let Ok(file) = load_accounts_locked(&runner) else {
            return;
        };
        for record in file.accounts {
            if !record.binding_verified
                && !record.binding_closed
                && let (Some(window), Some(active)) = (record.binding_window_id, record.active)
                && window.eq_ignore_ascii_case(&active.window_id)
                && process::is_running(&active).unwrap_or(false)
            {
                start(runner.clone(), record.id, window);
            }
        }
    });
    services.binding_watch.push_handle(handle);
}
