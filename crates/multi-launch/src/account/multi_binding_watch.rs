// 专用绑定监听：持只读内核句柄锁定 PID、加锁读取档案、稳定核实身份后无缝保留游戏窗口转为已绑定运行态（零强杀）。
use crate::{
    multi_account_identity::ensure_role,
    multi_account_process::{self as process, AccountProcess},
    multi_binding_reader, multi_binding_state as state,
    multi_launch::normalize_id,
    runtime::MultiServices,
};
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
#[path = "multi_binding_watch_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "multi_binding_watch_plan_a_tests.rs"]
mod plan_a_tests;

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
        let reminder_cancel = Arc::new(CancelSignal::default());
        let _key_guard = WatchKeyGuard {
            services: runner.clone(),
            key,
            reminder_cancel: reminder_cancel.clone(),
        };
        if let Err((process, error)) = watch(
            &runner,
            &account_id,
            &window_id,
            &task_signal,
            &reminder_cancel,
        ) && !task_signal.is_cancelled()
        {
            state::error(&runner, &account_id, &process, error);
        }
    });
    services.binding_watch.push_handle(handle);
}

fn watch(
    services: &MultiServices,
    id: &str,
    window_id: &str,
    task_signal: &Arc<CancelSignal>,
    reminder_cancel: &Arc<CancelSignal>,
) -> Result<(), (AccountProcess, String)> {
    let target = load_accounts_locked(services)
        .ok()
        .and_then(|file| {
            file.accounts
                .into_iter()
                .find(|record| record.id == id)
                .and_then(|record| record.active)
        })
        .filter(|proc_info| proc_info.window_id.eq_ignore_ascii_case(window_id));
    let Some(target) = target else {
        return Ok(());
    };
    let _pinned_handle = PinnedProcessHandle::open_readonly(target.pid);
    if !process::is_running(&target).unwrap_or(false) {
        return Ok(());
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

fn run(
    services: &MultiServices,
    id: &str,
    target: &AccountProcess,
    task_signal: &CancelSignal,
    reminder_cancel: &CancelSignal,
) -> Result<(), String> {
    let deadline = Instant::now() + Duration::from_secs(900);
    let mut stable = StableRole::default();
    while Instant::now() < deadline {
        if task_signal.is_cancelled() {
            return Ok(());
        }
        let (verified, expected, previous) = state::update(services, id, target, |record| {
            Ok((
                (
                    record.binding_verified,
                    record.expected_role.clone(),
                    record.role.clone(),
                ),
                false,
            ))
        })?;
        if verified {
            reminder_cancel.cancel();
            // 方案 A：稳定核实角色后绝不调用 TerminateProcess 强杀游戏，保留当前窗口无缝继续游玩并标记本次绑定会话已收口。
            state::update(services, id, target, |record| {
                record.binding_closed = true;
                record.binding_error = None;
                Ok(((), true))
            })?;
            state::foreground(services);
            return Ok(());
        }
        if !process::is_running(target)? {
            if let Some(mut child) = services.launch.take_matching(&target.window_id, target) {
                let _ = child.try_wait();
            }
            return Err("绑定窗口已关闭，尚未完成绑定，可点击继续绑定。".into());
        }
        let role =
            multi_binding_reader::read(target, services.binding_reader.as_ref(), task_signal)?;
        if task_signal.is_cancelled() {
            return Ok(());
        }
        if let Some(role) = role.as_ref() {
            if !process::is_running(target)? {
                if let Some(mut child) = services.launch.take_matching(&target.window_id, target) {
                    let _ = child.try_wait();
                }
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

// 更新重启后加锁读取并恢复尚未结束的绑定监听，不接管普通多开。
pub fn resume(services: MultiServices) {
    let runner = services.clone();
    let handle = std::thread::spawn(move || {
        let Ok(file) = load_accounts_locked(&runner) else {
            return;
        };
        for record in file.accounts {
            if !record.binding_closed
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
