// 主动读取游戏角色并核对稳定身份，不通过标题或账号备注推断登录成功。
use crate::{
    multi_account_process::AccountProcess,
    multi_account_store::{self as store, AccountRecord, AccountRole},
    multi_launch::{instance_status, normalize_id},
    runtime::{MultiServices, PlayerIdentity},
};

/// 主动核对前的已校验目标窗口与进程身份快照，供宿主读取后再提交验证。
#[derive(Clone, Debug)]
pub struct IdentifyTarget {
    /// 目标窗口实例标识。
    pub window_id: String,
    /// 目标账号档案标识。
    pub account_id: String,
    /// 本次应读取的游戏进程编号。
    pub pid: u32,
    /// 读取开始前的原进程身份快照（含创建时间和路径）。
    pub process_identity: AccountProcess,
}

/// 读取前先校验窗口与账号档案的运行绑定一致，防止对无关窗口执行读取。
pub fn prepare_identify_target(
    id: &str,
    account_id: &str,
    services: &MultiServices,
) -> Result<IdentifyTarget, String> {
    let id = normalize_id(id)?;
    let account_id = normalize_id(account_id)?;
    let pid = instance_status(id.clone(), &services.launch)?
        .pid
        .ok_or("请先启动绑定账号的窗口并进入庭院。")?;
    let _guard = services
        .account
        .0
        .lock()
        .map_err(|_| "账号档案暂不可用。")?;
    let root = store::root(&services.paths);
    let _file_lock = store::lock(&root)?;
    let file = store::load(&root)?;
    let record = file
        .accounts
        .iter()
        .find(|record| record.id == account_id)
        .ok_or("账号档案不存在。")?;
    let Some(active) = record
        .active
        .as_ref()
        .filter(|active| active.pid == pid && active.window_id == id)
    else {
        return Err("该窗口与账号的运行绑定不一致。".into());
    };
    let process_identity = active.clone();
    Ok(IdentifyTarget {
        window_id: id,
        account_id,
        pid,
        process_identity,
    })
}

/// 宿主读取完成后复核窗口与进程身份未变化，再写入核对后的角色档案。
pub fn commit_identified_role(
    target: &IdentifyTarget,
    player: &PlayerIdentity,
    services: &MultiServices,
) -> Result<AccountRole, String> {
    let window_id = normalize_id(&target.window_id)?;
    let account_id = normalize_id(&target.account_id)?;
    let role = role_from_player(player)?;
    if instance_status(window_id.clone(), &services.launch)?.pid != Some(target.pid) {
        return Err("读取期间窗口已退出或重新启动。".into());
    }
    let _guard = services
        .account
        .0
        .lock()
        .map_err(|_| "账号档案暂不可用。")?;
    let root = store::root(&services.paths);
    let _file_lock = store::lock(&root)?;
    let mut file = store::load(&root)?;
    let record = file
        .accounts
        .iter_mut()
        .find(|record| record.id == account_id)
        .ok_or("账号档案不存在。")?;
    if !record.active.as_ref().is_some_and(|active| {
        active.pid == target.process_identity.pid
            && active.created == target.process_identity.created
            && active.window_id == window_id
    }) {
        return Err("读取期间账号对应的进程发生变化，请重新核对。".into());
    }
    finish_record(record, &role, &window_id)?;
    store::save(&root, &file)?;
    Ok(role)
}

/// 将 player 的实时读取结果收窄为角色身份，缺失或无效的字段返回核对错误。
pub fn role_from_player(player: &PlayerIdentity) -> Result<AccountRole, String> {
    let name = player
        .name
        .as_ref()
        .filter(|name| !name.trim().is_empty() && !name.chars().any(char::is_control))
        .ok_or("未读取到有效角色名称，请先进入庭院。")?;
    Ok(AccountRole {
        name: name.clone(),
        old_server_id: player.old_server_id,
        server_id: player
            .server_id
            .filter(|value| *value > 0)
            .ok_or("未读取到有效区服编号。")?,
        short_id: player
            .short_id
            .filter(|value| *value > 0)
            .ok_or("未读取到有效角色编号。")?,
    })
}

// 所有身份检查通过后才更改档案；历史身份和窗口标题都不能直接完成绑定。
pub fn finish_record(
    record: &mut AccountRecord,
    role: &AccountRole,
    window_id: &str,
) -> Result<(), String> {
    ensure_role(record.role.as_ref(), role)?;
    ensure_role(record.expected_role.as_ref(), role)?;
    if record.auto_label || record.label.trim().is_empty() {
        record.label =
            crate::multi_account_names::label(&role.name, role.server_id, role.old_server_id);
    }
    if record
        .binding_window_id
        .as_deref()
        .is_some_and(|wid| wid.eq_ignore_ascii_case(window_id))
    {
        record.binding_verified = true;
    }
    record.expected_role = None;
    record.role = Some(role.clone());
    Ok(())
}

// 角色唯一身份由区服和角色编号构成；改名不改变身份，备注也不能覆盖身份。
pub fn ensure_role(previous: Option<&AccountRole>, current: &AccountRole) -> Result<(), String> {
    if previous
        .is_some_and(|old| old.server_id != current.server_id || old.short_id != current.short_id)
    {
        return Err(format!(
            "当前读取角色为 {}，与档案已核对角色不一致，请检查游戏中的账号和区服。",
            current.name
        ));
    }
    Ok(())
}

#[cfg(test)]
#[path = "multi_account_identity_tests.rs"]
mod tests;
