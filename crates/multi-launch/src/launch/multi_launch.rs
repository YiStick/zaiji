// 独立窗口目录、公共资源链接及启动状态；不读取账号凭据。
use crate::{multi_account_process, runtime::MultiServices};
use serde::Serialize;
use std::{
    path::{Path, PathBuf},
    process::Command,
};

// 进程状态同时包含本次启动的句柄和重启后核实恢复的身份。
pub use crate::multi_launch_state::LaunchState;
#[path = "multi_launch_create.rs"]
mod creation;
pub use creation::{LaunchResult, launch_recorded};

#[path = "multi_launch_batch.rs"]
pub mod batch;

// 单个实例当前进程状态，不代表账号已登录。
#[derive(Serialize)]
pub struct InstanceStatus {
    // 管理器启动的进程编号；未运行时为空。
    pub pid: Option<u32>,
    // 是否仍在运行。
    pub running: bool,
    // 恢复的窗口保留当前尺寸和位置，前端不重新初始化布局。
    pub recovered: bool,
}

// 校验由界面生成的实例标识，避免路径穿越。
pub fn validate_id(id: &str) -> Result<(), String> {
    if id.len() != 36 || !id.chars().all(|c| c.is_ascii_hexdigit() || c == '-') {
        return Err("实例标识无效。".into());
    }
    Ok(())
}

// 检查用户所选游戏根目录，返回规范化路径，不修改文件。
pub fn check_root(root: &Path) -> Result<PathBuf, String> {
    let root = root
        .canonicalize()
        .map_err(|e| format!("游戏目录不可用：{e}"))?;
    if !root.join("Launch.exe").is_file() || !root.join("bin/onmyoji.exe").is_file() {
        return Err("请选择包含 Launch.exe 和 bin/onmyoji.exe 的游戏根目录。".into());
    }
    Ok(root)
}

// 选择目录后立即校验，避免把不正确的路径保存为游戏目录。
pub fn validate_game_root(root: String) -> Result<(), String> {
    check_root(Path::new(&root)).map(|_| ())
}

// 启动专用扫码窗口；该入口只返回已登记进程，不参与普通多开首窗检查。
#[allow(clippy::too_many_arguments)]
pub fn launch_instance(
    root: String,
    id: String,
    high_dpi: Option<bool>,
    account_id: Option<String>,
    batch_token: Option<String>,
    initial_size: Option<crate::multi_launch_size::LaunchSize>,
    priority: Option<crate::multi_launch_options::LaunchPriority>,
    services: &MultiServices,
) -> Result<u32, String> {
    let (result, _) = launch_recorded(
        root,
        id,
        high_dpi,
        account_id,
        batch_token,
        initial_size,
        priority,
        services,
        None,
    )?;
    match result {
        LaunchResult::Started(pid) => Ok(pid),
        LaunchResult::Updated { .. } => Err("扫码窗口未保留，请重新启动绑定。".into()),
    }
}

// 查询本工具已核实的进程，包括上次运行期间启动且尚未退出的窗口。
pub fn instance_status(id: String, state: &LaunchState) -> Result<InstanceStatus, String> {
    validate_id(&id)?;
    state.ensure_recovered()?;
    if let Some((identity, recovered)) = state.identity(&id)?
        && multi_account_process::is_running(&identity)?
    {
        return Ok(InstanceStatus {
            pid: Some(identity.pid),
            running: true,
            recovered,
        });
    }
    Ok(InstanceStatus {
        pid: None,
        running: false,
        recovered: false,
    })
}

// 只结束已核实的托管进程，包括恢复的旧窗口，不按进程名批量结束游戏。
pub fn force_close_instance(id: String, state: &LaunchState) -> Result<(), String> {
    validate_id(&id)?;
    state.ensure_recovered()?;
    let mut processes = state.0.lock().map_err(|_| "启动状态不可用。")?;
    let process = processes.get_mut(&id).ok_or("未找到已关联的窗口进程。")?;
    if process.running()? {
        process.terminate()?;
    }
    Ok(())
}

// DPI 设置仅传给本次新进程，常规启动和账号启动共用。
pub(crate) fn apply_dpi(command: &mut Command, enabled: bool) {
    if enabled {
        let mut layers = std::env::var_os("__COMPAT_LAYER").unwrap_or_default();
        if !layers.is_empty() {
            layers.push(" ");
        }
        layers.push("HIGHDPIAWARE");
        command.env("__COMPAT_LAYER", layers);
    }
}
