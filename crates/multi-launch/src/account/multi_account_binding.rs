// 创建专用扫码绑定窗口；历史快照只提供身份模板，成功读取实际角色后才完成绑定。
use crate::{
    multi_account_store::{self as store, AccountRecord, AccountRole},
    multi_launch::{self, check_root, normalize_id},
    runtime::MultiServices,
};
use serde::{Deserialize, Serialize};
use std::path::Path;

// 一个独立绑定请求，窗口标识与常规多开配置无关。
#[derive(Deserialize)]
pub struct BindingInput {
    pub account_id: String,
    pub window_id: String,
    pub root: String,
    pub label: String,
    pub expected_role: Option<AccountRole>,
    pub auto_label: bool,
    pub high_dpi: bool,
}

// 返回进程信息供界面等待窗口，不表示登录或绑定成功。
#[derive(Serialize)]
pub struct BindingStarted {
    pub account_id: String,
    pub window_id: String,
    pub pid: u32,
}

#[cfg(test)]
#[path = "multi_account_binding_tests.rs"]
mod tests;

// 保存待绑定档案；已有角色与缓存保持不变，防止失败重试覆盖身份。
pub(crate) fn prepare(file: &mut store::AccountFile, input: &BindingInput) -> Result<(), String> {
    let account_id = normalize_id(&input.account_id)?;
    let window_id = normalize_id(&input.window_id)?;
    store::validate_label(&input.label)?;
    let expected_role = match &input.expected_role {
        Some(expected) => {
            let clean_name: String = expected
                .name
                .chars()
                .filter(|ch| !ch.is_control())
                .collect();
            let clean_name = clean_name.trim().to_owned();
            if expected.server_id == 0 || expected.short_id == 0 || clean_name.is_empty() {
                return Err("选择的历史角色身份不完整，请重新读取或使用扫码绑定。".into());
            }
            Some(AccountRole {
                name: clean_name,
                ..expected.clone()
            })
        }
        None => None,
    };
    let index = match file
        .accounts
        .iter()
        .position(|record| record.id.eq_ignore_ascii_case(&account_id))
    {
        Some(index) => index,
        None => {
            if file.accounts.len() >= 50 {
                return Err("最多保存 50 个账号档案。".into());
            }
            file.accounts.push(AccountRecord {
                id: account_id,
                label: input.label.trim().to_owned(),
                role: None,
                active: None,
                expected_role,
                binding_window_id: None,
                binding_verified: false,
                auto_label: input.auto_label,
                binding_logged_in: false,
                binding_closed: false,
                binding_reminded: false,
                binding_error: None,
            });
            file.accounts.len() - 1
        }
    };
    let record = &mut file.accounts[index];
    record.id = record.id.to_ascii_lowercase();
    if store::view(record)?.running {
        return Err("这个档案已有游戏运行，请先关闭对应窗口。".into());
    }
    record.binding_window_id = Some(window_id);
    record.binding_verified = false;
    record.binding_logged_in = false;
    record.binding_closed = false;
    record.binding_reminded = false;
    record.binding_error = None;
    Ok(())
}

// 用户点击后单独打开绑定游戏；不创建、启动或排列常规窗口配置。
pub fn begin_multi_account_binding(
    mut input: BindingInput,
    services: &MultiServices,
) -> Result<BindingStarted, String> {
    input.account_id = normalize_id(&input.account_id)?;
    input.window_id = normalize_id(&input.window_id)?;
    check_root(Path::new(&input.root))?;
    {
        let _guard = services
            .account
            .0
            .lock()
            .map_err(|_| "账号档案暂不可用。")?;
        let root = store::root(&services.paths);
        let _file_lock = store::lock(&root)?;
        let mut file = store::load(&root)?;
        prepare(&mut file, &input)?;
        store::save(&root, &file)?;
    }
    let pid = multi_launch::launch_instance(
        input.root,
        input.window_id.clone(),
        Some(input.high_dpi),
        Some(input.account_id.clone()),
        None,
        None,
        None,
        services,
    )?;
    crate::multi_binding_watch::start(
        services.clone(),
        input.account_id.clone(),
        input.window_id.clone(),
    );
    Ok(BindingStarted {
        account_id: input.account_id,
        window_id: input.window_id,
        pid,
    })
}
