// 持久化本客户端的账号备注、角色核对信息和进程占用；登录缓存由游戏自行保存。
use crate::{
    multi_account_process::{AccountProcess, is_running},
    runtime::StoragePaths,
    storage::json_store::{self, LoadedJson},
};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
};

#[path = "multi_account_validate.rs"]
mod validate;
use validate::normalize_and_validate;
pub use validate::validate_label;

// 串行处理档案修改和启动，避免同一账号被并发拉起。
#[derive(Default)]
pub struct AccountState(pub Mutex<()>);

// 来自实际游戏读取的角色标识，备注和窗口标题不作为身份依据。
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct AccountRole {
    pub name: String,
    pub server_id: u64,
    pub short_id: u64,
    #[serde(default)]
    pub old_server_id: Option<u64>,
}

// 一个账号档案的稳定标识、用户备注以及最近一次运行记录。
#[derive(Clone, Serialize, Deserialize)]
pub struct AccountRecord {
    pub id: String,
    pub label: String,
    pub role: Option<AccountRole>,
    pub active: Option<AccountProcess>,
    #[serde(default)]
    pub expected_role: Option<AccountRole>,
    #[serde(default)]
    pub binding_window_id: Option<String>,
    #[serde(default)]
    pub binding_verified: bool,
    #[serde(default)]
    pub auto_label: bool,
    #[serde(default)]
    pub binding_logged_in: bool,
    #[serde(default)]
    pub binding_closed: bool,
    #[serde(default)]
    pub binding_reminded: bool,
    #[serde(default)]
    pub binding_error: Option<String>,
}

// 界面只接收备注、核对身份与运行状态，不接收 SDK 缓存内容或内部路径。
#[derive(Serialize)]
pub struct AccountView {
    pub id: String,
    pub label: String,
    pub role: Option<AccountRole>,
    pub running: bool,
    pub window_id: Option<String>,
    pub expected_role: Option<AccountRole>,
    pub binding_window_id: Option<String>,
    pub binding_verified: bool,
    pub binding_logged_in: bool,
    pub binding_closed: bool,
    pub binding_reminded: bool,
    pub binding_error: Option<String>,
}

// 显式版本防止未来格式变化时误覆盖已有档案。
#[derive(Clone, Serialize, Deserialize)]
pub struct AccountFile {
    pub version: u32,
    pub accounts: Vec<AccountRecord>,
}

#[cfg(test)]
#[path = "multi_account_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "multi_account_heal_tests.rs"]
mod heal_tests;

pub fn root(paths: &StoragePaths) -> PathBuf {
    paths.accounts_dir()
}

pub fn lock(root: &Path) -> Result<fs::File, String> {
    crate::multi_account_environment::private_directory(root)?;
    let file = fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(root.join("accounts.lock"))
        .map_err(|error| format!("无法锁定账号档案：{error}"))?;
    file.try_lock()
        .map_err(|error| format!("其他客户端正在操作账号档案，请稍后重试：{error}"))?;
    Ok(file)
}

pub(crate) fn parse_bytes(bytes: &[u8]) -> Result<AccountFile, String> {
    let mut file: AccountFile = serde_json::from_slice(bytes)
        .map_err(|error| format!("账号档案格式损坏，已保留原文件：{error}"))?;
    normalize_and_validate(&mut file, true)?;
    Ok(file)
}

pub(crate) fn load_with_source(root: &Path) -> Result<LoadedJson<AccountFile>, String> {
    json_store::load_with_previous(
        &root.join("accounts.json"),
        &root.join("accounts.previous.json"),
        "账号档案",
        || AccountFile {
            version: 1,
            accounts: vec![],
        },
        parse_bytes,
    )
}

pub fn load(root: &Path) -> Result<AccountFile, String> {
    load_with_source(root).map(|loaded| loaded.value)
}

pub fn save(root: &Path, file: &AccountFile) -> Result<(), String> {
    let mut normalized = file.clone();
    normalize_and_validate(&mut normalized, false)?;
    let bytes = serde_json::to_vec_pretty(&normalized).map_err(|error| error.to_string())?;
    let primary = root.join("accounts.json");
    json_store::save_atomic_with_previous(
        &primary,
        &root.join("accounts.previous.json"),
        &root.join("accounts.next.json"),
        "账号档案",
        &bytes,
        || {
            let existing =
                fs::read(&primary).map_err(|error| format!("无法读取账号档案：{error}"))?;
            parse_bytes(&existing).map(|_| ())
        },
    )?;
    crate::multi_account_cache::invalidate(root);
    Ok(())
}

pub fn view(record: &AccountRecord) -> Result<AccountView, String> {
    let running = record
        .active
        .as_ref()
        .map(is_running)
        .transpose()?
        .unwrap_or(false);
    let label = if !record.auto_label && !record.label.trim().is_empty() {
        record.label.clone()
    } else {
        record
            .role
            .as_ref()
            .or(record.expected_role.as_ref())
            .map(|role| {
                crate::multi_account_names::label(&role.name, role.server_id, role.old_server_id)
            })
            .unwrap_or_else(|| record.label.clone())
    };
    Ok(AccountView {
        id: record.id.clone(),
        label,
        role: record.role.clone(),
        running,
        window_id: record
            .active
            .as_ref()
            .filter(|_| running)
            .map(|p| p.window_id.clone()),
        expected_role: record.expected_role.clone(),
        binding_window_id: record.binding_window_id.clone(),
        binding_verified: record.binding_verified,
        binding_logged_in: record.binding_logged_in,
        binding_closed: record.binding_closed,
        binding_reminded: record.binding_reminded,
        binding_error: record.binding_error.clone(),
    })
}
