// 账号档案管理与角色核对命令；移除只处理档案记录，保留游戏保存的登录目录。
use crate::{
    multi_account_store::{self as store, AccountRecord, AccountView},
    multi_launch::validate_id,
    runtime::MultiServices,
};

// 列出本客户端档案及经 PID、创建时间和路径核实的占用状态。
pub fn list_multi_accounts(services: &MultiServices) -> Result<Vec<AccountView>, String> {
    // file 只在读取一致快照时持锁，核实各外部进程不占用账号写入锁。
    let file = {
        let _guard = services
            .account
            .0
            .lock()
            .map_err(|_| "账号档案暂不可用。")?;
        let root = store::root(&services.paths);
        let _file_lock = store::lock(&root)?;
        crate::multi_account_cache::load(&root)?
    };
    file.accounts.iter().map(store::view).collect()
}

// 新建或修改备注；运行时禁止修改档案，登录由玩家在游戏内完成。
pub fn save_multi_account(
    id: String,
    label: String,
    services: &MultiServices,
) -> Result<(), String> {
    validate_id(&id)?;
    store::validate_label(&label)?;
    let _guard = services
        .account
        .0
        .lock()
        .map_err(|_| "账号档案暂不可用。")?;
    let root = store::root(&services.paths);
    let _file_lock = store::lock(&root)?;
    let mut file = store::load(&root)?;
    if let Some(record) = file.accounts.iter_mut().find(|account| account.id == id) {
        if store::view(record)?.running {
            return Err("请先关闭该账号的游戏窗口，再修改备注。".into());
        }
        record.label = label.trim().to_owned();
        record.auto_label = false;
    } else {
        if file.accounts.len() >= 50 {
            return Err("最多保存 50 个账号档案。".into());
        }
        file.accounts.push(AccountRecord {
            id,
            label: label.trim().to_owned(),
            role: None,
            active: None,
            expected_role: None,
            binding_window_id: None,
            binding_verified: false,
            auto_label: false,
            binding_logged_in: false,
            binding_closed: false,
            binding_reminded: false,
            binding_error: None,
        });
    }
    store::save(&root, &file)
}

// 只移除记录，不递归删除登录缓存；旧窗口的无效绑定由界面明确提示。
pub fn remove_multi_account(id: String, services: &MultiServices) -> Result<(), String> {
    validate_id(&id)?;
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
        .iter()
        .find(|account| account.id == id)
        .ok_or("账号档案不存在。")?;
    if store::view(record)?.running {
        return Err("请先关闭该账号的游戏窗口，再移除档案。".into());
    }
    file.accounts.retain(|account| account.id != id);
    store::save(&root, &file)
}
