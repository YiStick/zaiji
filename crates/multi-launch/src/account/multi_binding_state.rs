// 自动绑定监听的持久化状态转换，所有修改都核对本轮窗口及进程身份；通知界面前必须先释放双锁。
use crate::{
    multi_account_identity::finish_record,
    multi_account_process::AccountProcess,
    multi_account_store::{self as store, AccountRecord, AccountRole},
    multi_launch::normalize_id,
    runtime::MultiServices,
};

// 更新回调返回真时才写入并通知界面；所有变更都限定本轮绑定，且绝不持锁派发事件防止重入死锁。
pub fn update<T>(
    services: &MultiServices,
    id: &str,
    process: &AccountProcess,
    operation: impl FnOnce(&mut AccountRecord) -> Result<(T, bool), String>,
) -> Result<T, String> {
    let id = normalize_id(id)?;
    let proc_wid = normalize_id(&process.window_id)?;
    let (result, changed) = {
        let _guard = services
            .account
            .0
            .lock()
            .map_err(|_| "账号档案暂不可用。")?;
        let root = store::root(&services.paths);
        let _lock = store::lock(&root)?;
        let mut file = store::load(&root)?;
        let record = file
            .accounts
            .iter_mut()
            .find(|record| record.id == id)
            .ok_or("绑定档案已移除。")?;
        let current = record.active.as_ref().ok_or("绑定进程记录缺失。")?;
        if current.pid != process.pid
            || current.created != process.created
            || !current.window_id.eq_ignore_ascii_case(&proc_wid)
            || !record
                .binding_window_id
                .as_deref()
                .is_some_and(|wid| wid.eq_ignore_ascii_case(&proc_wid))
        {
            return Err("绑定窗口已经变化，旧监听已停止。".into());
        }
        let (result, changed) = operation(record)?;
        if changed {
            store::save(&root, &file)?;
        }
        (result, changed)
    };
    if changed {
        let _ = services.events.on_binding_changed(&id);
    }
    Ok(result)
}

// 角色身份有效才标记已登录，游戏窗口出现不算扫码成功。
pub fn logged_in(
    services: &MultiServices,
    id: &str,
    process: &AccountProcess,
) -> Result<(), String> {
    update(services, id, process, |record| {
        let changed = !record.binding_logged_in;
        record.binding_logged_in = true;
        Ok(((), changed))
    })
}

// 核对并持久化成功后标记绑定已验证，供监听任务无缝收口本次绑定会话并保留游戏窗口运行。
pub fn verified(
    services: &MultiServices,
    id: &str,
    process: &AccountProcess,
    role: &AccountRole,
) -> Result<(), String> {
    update(services, id, process, |record| {
        finish_record(record, role, &process.window_id)?;
        record.binding_logged_in = true;
        record.binding_error = None;
        Ok(((), true))
    })
}

// 失败保留窗口和档案，不覆盖已有角色身份。
pub fn error(services: &MultiServices, id: &str, process: &AccountProcess, message: String) {
    let _ = update(services, id, process, |record| {
        let changed = record.binding_error.as_ref() != Some(&message);
        record.binding_error = Some(message);
        Ok(((), changed))
    });
}

// 一分钟提醒每轮最多一次，已经登录或结束时不再打断用户。
pub fn remind(
    services: &MultiServices,
    id: &str,
    process: &AccountProcess,
) -> Result<bool, String> {
    if !crate::multi_account_process::is_running(process)? {
        return Ok(false);
    }
    update(services, id, process, |record| {
        let needed = reminder_needed(record);
        if needed {
            record.binding_reminded = true;
        }
        Ok((needed, needed))
    })
}

// 提醒判断与计时解耦，测试可验证已登录、已读提醒和完成状态不会再次打断用户。
pub(crate) fn reminder_needed(record: &AccountRecord) -> bool {
    !record.binding_reminded
        && !record.binding_logged_in
        && !record.binding_verified
        && !record.binding_closed
}

// 用户要求的提醒与结果将崽记带回前台，不模拟任何鼠标键盘输入。
pub fn foreground(services: &MultiServices) {
    services.events.on_open_binding_foreground();
}
