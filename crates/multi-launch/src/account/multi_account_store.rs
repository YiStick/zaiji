// 持久化本客户端的账号备注、角色核对信息和进程占用；登录缓存由游戏自行保存。
use crate::{
    multi_account_process::{AccountProcess, is_running},
    multi_launch::validate_id,
    runtime::StoragePaths,
    storage::json_store::{self, LoadedJson},
};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
};

// 串行处理档案修改和启动，避免同一账号被并发拉起。
#[derive(Default)]
pub struct AccountState(pub Mutex<()>);

// 来自实际游戏读取的角色标识，备注和窗口标题不作为身份依据。
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct AccountRole {
    // 角色名称、区服编号和角色编号，均来自本次游戏读取。
    pub name: String,
    pub server_id: u64,
    pub short_id: u64,
    // 实际读取到的原区服，缺失时兼容旧档案。
    #[serde(default)]
    pub old_server_id: Option<u64>,
}

// 一个账号档案的稳定标识、用户备注以及最近一次运行记录。
#[derive(Clone, Serialize, Deserialize)]
pub struct AccountRecord {
    // 稳定标识及用户备注，与登录密码无关。
    pub id: String,
    pub label: String,
    // 已核对的角色和最近一次进程身份；首次使用时均为空。
    pub role: Option<AccountRole>,
    pub active: Option<AccountProcess>,
    // 历史读取只提供待核对身份；独立窗口实际读取成功后才写入 role。
    #[serde(default)]
    pub expected_role: Option<AccountRole>,
    // 单独的绑定窗口及其本轮核对结果，旧档案缺失时按未开始处理。
    #[serde(default)]
    pub binding_window_id: Option<String>,
    #[serde(default)]
    pub binding_verified: bool,
    // 未填写备注时，在完成绑定后使用真实角色昵称。
    #[serde(default)]
    pub auto_label: bool,
    // 自动监听的登录、关闭、提醒和错误状态；旧档案默认未执行。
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
    // 界面显示的档案标识和备注。
    pub id: String,
    pub label: String,
    // 最近一次核对的角色与实时占用状态。
    pub role: Option<AccountRole>,
    pub running: bool,
    pub window_id: Option<String>,
    // 绑定向导只显示预期角色与进度，不暴露登录缓存。
    pub expected_role: Option<AccountRole>,
    pub binding_window_id: Option<String>,
    pub binding_verified: bool,
    // 界面据此自动撤下扫码提醒，并在确实关闭后显示成功。
    pub binding_logged_in: bool,
    pub binding_closed: bool,
    pub binding_reminded: bool,
    pub binding_error: Option<String>,
}

// 显式版本防止未来格式变化时误覆盖已有档案。
#[derive(Clone, Serialize, Deserialize)]
pub struct AccountFile {
    // 当前格式版本及账号记录列表。
    pub version: u32,
    pub accounts: Vec<AccountRecord>,
}

#[cfg(test)]
#[path = "multi_account_tests.rs"]
mod tests;

// 本客户端独有的持久化目录，不导入或修改其他工具的档案。
pub fn root(paths: &StoragePaths) -> PathBuf {
    paths.accounts_dir()
}

// 跨客户端实例占用独立锁文件，避免两个客户端同时读取旧记录并启动同一账号。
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

// 解析并校验账号档案字节；版本、数量、唯一标识与备注均须合法。
pub(crate) fn parse_bytes(bytes: &[u8]) -> Result<AccountFile, String> {
    let file: AccountFile = serde_json::from_slice(bytes)
        .map_err(|error| format!("账号档案格式损坏，已保留原文件：{error}"))?;
    if file.version != 1 || file.accounts.len() > 50 {
        return Err("账号档案版本或数量无效。".into());
    }
    let mut ids = std::collections::HashSet::new();
    for account in &file.accounts {
        validate_id(&account.id)?;
        validate_label(&account.label)?;
        if !ids.insert(&account.id) {
            return Err("账号档案存在重复标识。".into());
        }
    }
    Ok(file)
}

// 读取并验证档案并返回数据来源；主文件缺失时自动回查上一版备份，主文件损坏时保留原件。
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

// 读取并验证档案；损坏时返回错误，不静默重建。
pub fn load(root: &Path) -> Result<AccountFile, String> {
    load_with_source(root).map(|loaded| loaded.value)
}

// 临时文件刷盘后原子替换，提交前保留上一版备份，写入失败时保留原记录。
pub fn save(root: &Path, file: &AccountFile) -> Result<(), String> {
    let bytes = serde_json::to_vec_pretty(file).map_err(|error| error.to_string())?;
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

// 备注只用于区分账号，限制长度和控制字符。
pub fn validate_label(label: &str) -> Result<(), String> {
    if label.trim().is_empty() || label.chars().count() > 40 || label.chars().any(char::is_control)
    {
        return Err("账号备注请输入 1 到 40 个有效字符。".into());
    }
    Ok(())
}

// 以实时进程身份计算占用；旧的运行标记不会直接决定状态。
pub fn view(record: &AccountRecord) -> Result<AccountView, String> {
    let running = record
        .active
        .as_ref()
        .map(is_running)
        .transpose()?
        .unwrap_or(false);
    Ok(AccountView {
        id: record.id.clone(),
        label: record
            .role
            .as_ref()
            .or(record.expected_role.as_ref())
            .map(|role| {
                crate::multi_account_names::label(&role.name, role.server_id, role.old_server_id)
            })
            .unwrap_or_else(|| record.label.clone()),
        role: record.role.clone(),
        running,
        window_id: record
            .active
            .as_ref()
            .filter(|_| running)
            .map(|proc_info| proc_info.window_id.clone()),
        expected_role: record.expected_role.clone(),
        binding_window_id: record.binding_window_id.clone(),
        binding_verified: record.binding_verified,
        binding_logged_in: record.binding_logged_in,
        binding_closed: record.binding_closed,
        binding_reminded: record.binding_reminded,
        binding_error: record.binding_error.clone(),
    })
}
