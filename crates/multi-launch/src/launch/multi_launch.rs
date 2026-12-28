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

// 严格校验 8-4-4-4-12 标准十六进制 UUID 实例标识，杜绝路径穿越与畸形连字符。
pub fn validate_id(id: &str) -> Result<(), String> {
    crate::multi_uuid::validate_uuid_id(id)
}

/// 严格校验并统一归一化为全小写 UUID 字符串，确保内存映射与 NTFS 目录大小写语义严格一致。
pub fn normalize_id(id: &str) -> Result<String, String> {
    crate::multi_uuid::normalize_uuid_id(id)
}

/// 在安装根目录或实例目录的 `bin` 下解析受支持的客户端主程序（兼容 `onmyoji.exe` 与 `onmyoji_future.exe`）。
pub(crate) fn resolve_game_binary(dir: &Path) -> Option<PathBuf> {
    ["bin/onmyoji.exe", "bin/onmyoji_future.exe"]
        .into_iter()
        .map(|rel| dir.join(rel))
        .find(|candidate| candidate.is_file())
}

// 检查用户所选游戏根目录，返回规范化路径，不修改文件。
pub fn check_root(root: &Path) -> Result<PathBuf, String> {
    let root = root
        .canonicalize()
        .map_err(|e| format!("游戏目录不可用：{e}"))?;
    if !root.join("Launch.exe").is_file() || resolve_game_binary(&root).is_none() {
        return Err(
            "请选择包含 Launch.exe 和 bin/onmyoji.exe（或 bin/onmyoji_future.exe）的游戏根目录。"
                .into(),
        );
    }
    Ok(root)
}

// 选择目录后立即校验，避免把不正确的路径保存为游戏目录。
pub fn validate_game_root(root: String) -> Result<(), String> {
    check_root(Path::new(&root)).map(|_| ())
}

// 启动专用扫码窗口（在同一启动队列锁与账号锁内原子完成档案准备与进程拉起）；不参与普通多开首窗检查。
pub(crate) fn launch_binding_instance(
    input: &crate::multi_account_binding::BindingInput,
    services: &MultiServices,
) -> Result<u32, String> {
    let (result, _) = creation::launch_recorded_with_binding(
        input.root.clone(),
        input.window_id.clone(),
        Some(input.high_dpi),
        Some(input.account_id.clone()),
        None,
        None,
        None,
        services,
        None,
        Some(input),
    )?;
    match result {
        LaunchResult::Started(pid) => Ok(pid),
        LaunchResult::Updated { .. } => Err("扫码窗口未保留，请重新启动绑定。".into()),
    }
}

// 启动独立窗口；该入口只返回已登记进程，不参与普通多开首窗检查。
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

// 查询本工具已核实的进程，包括上次运行期间启动且尚未退出的窗口；确认已退出时自动回收句柄与条目。
pub fn instance_status(id: String, state: &LaunchState) -> Result<InstanceStatus, String> {
    let id = normalize_id(&id)?;
    state.ensure_recovered()?;
    if let Some((identity, recovered)) = state.identity(&id)? {
        if multi_account_process::is_running(&identity)? {
            return Ok(InstanceStatus {
                pid: Some(identity.pid),
                running: true,
                recovered,
            });
        }
        if let Some(mut child) = state.take_matching(&id, &identity) {
            let _ = child.try_wait();
        }
    }
    Ok(InstanceStatus {
        pid: None,
        running: false,
        recovered: false,
    })
}

// 只结束已核实的托管进程（短锁复制身份、锁外等待退出），绝不长时间锁死全局 LaunchState。
pub fn force_close_instance(id: String, state: &LaunchState) -> Result<(), String> {
    let id = normalize_id(&id)?;
    state.ensure_recovered()?;
    let identity = {
        let mut processes = state.0.lock().map_err(|_| "启动状态不可用。")?;
        let process = processes.get_mut(&id).ok_or("未找到已关联的窗口进程。")?;
        if !process.running()? {
            processes.remove(&id);
            return Ok(());
        }
        process.identity.clone()
    };
    multi_account_process::terminate(&identity)?;
    if let Some(mut child) = state.take_matching(&id, &identity) {
        let _ = child.wait();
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

#[cfg(test)]
#[path = "multi_launch_lifecycle_tests.rs"]
mod lifecycle_tests;
