// 专用绑定监听：稳定读到身份后先保存，再校验并结束对应游戏进程。
use crate::{
    multi_account_identity::ensure_role,
    multi_account_process::{self as process, AccountProcess},
    multi_account_store::{self as store, AccountRole},
    multi_binding_reader, multi_binding_state as state,
    runtime::MultiServices,
};
use std::{
    collections::HashSet,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant},
};

// 每个客户端中同一轮绑定最多启动一个监听。
#[derive(Default)]
pub struct BindingWatchState(Mutex<HashSet<String>>);

#[cfg(test)]
#[path = "multi_binding_watch_tests.rs"]
mod tests;

// 两次连续读取同一稳定身份后才自动结束游戏，避免读取初始化中的暂态对象。
#[derive(Default)]
pub(crate) struct StableRole {
    previous: Option<(u64, u64)>,
    count: u8,
}
impl StableRole {
    pub fn observe(&mut self, role: Option<&AccountRole>) -> bool {
        let identity = role.map(|role| (role.server_id, role.short_id));
        if identity.is_some() && identity == self.previous {
            self.count = self.count.saturating_add(1);
        } else {
            self.previous = identity;
            self.count = u8::from(identity.is_some());
        }
        self.count >= 2
    }
}

// 在后台启动监听，账号和专用窗口组成唯一任务标识。
pub fn start(services: MultiServices, account_id: String, window_id: String) {
    let key = format!("{account_id}:{window_id}");
    if !services
        .binding_watch
        .0
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .insert(key.clone())
    {
        return;
    }
    std::thread::spawn(move || {
        if let Err((process, error)) = watch(&services, &account_id, &window_id) {
            state::error(&services, &account_id, &process, error);
        }
        services
            .binding_watch
            .0
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .remove(&key);
    });
}

// 提醒独立计时，给用户一分钟完成扫码，后台身份读取仍持续进行。
fn watch(
    services: &MultiServices,
    id: &str,
    window_id: &str,
) -> Result<(), (AccountProcess, String)> {
    let target = match store::load(&store::root(&services.paths)) {
        Ok(file) => file
            .accounts
            .into_iter()
            .find(|record| record.id == id)
            .and_then(|record| record.active),
        Err(_) => None,
    };
    let Some(target) = target.filter(|process| process.window_id == window_id) else {
        return Ok(());
    };
    // 新版恢复同一绑定窗口时清除旧监听错误，再继续读取当前已登录角色。
    state::update(services, id, &target, |record| {
        let changed = record.binding_error.take().is_some();
        Ok(((), changed))
    })
    .map_err(|error| (target.clone(), error))?;
    let authenticated = Arc::new(AtomicBool::new(false));
    let reminder_services = services.clone();
    let reminder_id = id.to_owned();
    let reminder_target = target.clone();
    let reminder_cancel = authenticated.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(60));
        if !reminder_cancel.load(Ordering::Acquire)
            && state::remind(&reminder_services, &reminder_id, &reminder_target).unwrap_or(false)
        {
            state::foreground(&reminder_services);
        }
    });
    let result = run(services, id, &target, &authenticated);
    authenticated.store(true, Ordering::Release);
    result.map_err(|error| (target, error))
}

// 每轮只读取少量身份字段，普通多开不会进入本流程。
fn run(
    services: &MultiServices,
    id: &str,
    target: &AccountProcess,
    authenticated: &AtomicBool,
) -> Result<(), String> {
    let deadline = Instant::now() + Duration::from_secs(900);
    let mut stable = StableRole::default();
    while Instant::now() < deadline {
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
            authenticated.store(true, Ordering::Release);
            process::terminate(target)?;
            state::update(services, id, target, |record| {
                record.binding_closed = true;
                record.binding_error = None;
                Ok(((), true))
            })?;
            state::foreground(services);
            return Ok(());
        }
        if !process::is_running(target)? {
            return Err("绑定窗口已关闭，尚未完成绑定，可点击继续绑定。".into());
        }
        let role = multi_binding_reader::read(target.pid, services.binding_reader.as_ref())?;
        if let Some(role) = role.as_ref() {
            authenticated.store(true, Ordering::Release);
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
        std::thread::sleep(Duration::from_secs(2));
    }
    Err("等待扫码绑定已超时，请关闭绑定窗口后继续绑定。".into())
}

// 更新重启后恢复尚未结束的绑定监听，不接管普通多开。
pub fn resume(services: MultiServices) {
    std::thread::spawn(move || {
        let root = store::root(&services.paths);
        let Ok(file) = store::load(&root) else {
            return;
        };
        for record in file.accounts {
            if !record.binding_closed
                && let (Some(window), Some(active)) = (record.binding_window_id, record.active)
                && window == active.window_id
                && process::is_running(&active).unwrap_or(false)
            {
                start(services.clone(), record.id, window);
            }
        }
    });
}
