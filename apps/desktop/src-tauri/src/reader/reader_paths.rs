// 区分安装组件、游戏持有的 DLL 运行副本与读取结果目录。
#[path = "reader_runtime.rs"]
mod runtime;

use std::{
    path::{Path, PathBuf},
    sync::OnceLock,
};
use tauri::Manager;

// LIVE_AGENT 为完整资产库，IDENTITY_AGENT 为轻量身份库；更新版本时维护对应名称。
const LIVE_AGENT: &str = "zaiji_live_agent_v1.dll";
const IDENTITY_AGENT: &str = "zaiji_identity_agent_v1.dll";
// LOCATION_AGENT 为虚拟定位库，只改写游戏进程内缓存的定位属性。
const LOCATION_AGENT: &str = "zaiji_location_agent_v1.dll";
// RESOURCES 由启动时确认。PATHS 在首个读取任务准备好副本后供各读取入口共用。
static RESOURCES: OnceLock<ReaderResources> = OnceLock::new();
static PATHS: OnceLock<ReaderPaths> = OnceLock::new();

// 安装来源及运行目录，供后台任务首次读取时准备副本。
struct ReaderResources {
    // packaged 包含安装器写入且客户端启动时已校验的组件。
    packaged: ReaderPaths,
    // directory 专放供读取器加载的 DLL，可与新旧安装包并存。
    directory: PathBuf,
}

// 读取结果根目录、启动器与两种桥接库的路径，不含任何账号数据。
#[derive(Clone)]
pub(crate) struct ReaderPaths {
    // 当前用户的可写结果目录，不位于安装资源或游戏登录缓存中。
    pub(crate) root: PathBuf,
    // 当前用户的自定义角色头像缓存目录，供 avatar:// 协议与读取结果解析共用。
    pub(crate) avatars_dir: PathBuf,
    // 单次、批量及绑定读取共用的启动器。
    pub(crate) launcher: PathBuf,
    // 完整账号资产读取 DLL。分发给读取入口时已切换到运行副本。
    pub(crate) live_agent: PathBuf,
    // 轻量身份读取 DLL。分发给读取入口时已切换到运行副本。
    pub(crate) identity_agent: PathBuf,
    // 虚拟定位 DLL。分发给定位入口时已切换到运行副本。
    pub(crate) location_agent: PathBuf,
}

/// 仅调试构建编译期解析开发工作区读取器目录，发布产物绝不嵌入本机源码路径。
#[cfg(debug_assertions)]
fn resolve_dev_components(resource: &Path) -> Option<PathBuf> {
    let debug_output = Path::new(env!("CARGO_MANIFEST_DIR")).join("target/debug");
    let development = std::env::current_exe()
        .ok()
        .and_then(|path| path.parent().map(Path::to_path_buf))
        == Some(debug_output);
    if development && !resource.join(LIVE_AGENT).is_file() {
        Some(Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../crates/live-reader/target/debug"))
    } else {
        None
    }
}

#[cfg(not(debug_assertions))]
fn resolve_dev_components(_resource: &Path) -> Option<PathBuf> {
    None
}

impl ReaderPaths {
    // app 提供安装资源与用户目录；只有本项目调试可执行文件允许使用开发输出。
    pub(crate) fn initialize(app: &tauri::AppHandle) -> Result<(), String> {
        // resource 是安装资源目录，与用户目录中的结果及运行副本独立。
        let resource = app
            .path()
            .resource_dir()
            .map_err(|e| e.to_string())?
            .join("readers");
        let user_data = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
        // root 存读取结果；avatars_dir 存自定义头像缓存；directory 存随版本并存的 DLL 副本。
        let root = user_data.join("reader-results");
        let avatars_dir = user_data.join("avatars");
        let directory = user_data.join("reader-runtime");
        std::fs::create_dir_all(&root).map_err(|e| format!("无法准备读取目录：{e}"))?;
        let components = resolve_dev_components(&resource).unwrap_or(resource);
        // paths 必须指向完整组件；安装副本缺少任何一项时明确拒绝，不借用源码掩盖漏包。
        let paths = Self::at(root, avatars_dir, components);
        for file in [
            &paths.launcher,
            &paths.live_agent,
            &paths.identity_agent,
            &paths.location_agent,
        ] {
            if !file.is_file() {
                return Err(format!("读取组件缺失：{}", file.display()));
            }
        }
        RESOURCES
            .set(ReaderResources {
                packaged: paths,
                directory,
            })
            .map_err(|_| "读取路径已初始化".into())
    }

    // 从读取任务的工作线程取得路径。首次成功才记录运行副本，失败时可再次尝试。
    pub(crate) fn current() -> Result<Self, String> {
        if let Some(paths) = PATHS.get() {
            return Ok(paths.clone());
        }
        // resources 保存已经校验的安装来源；paths 准备用于本次后台任务的运行路径。
        let resources = RESOURCES.get().ok_or("读取组件尚未初始化")?;
        let mut paths = resources.packaged.clone();
        for agent in [
            &mut paths.live_agent,
            &mut paths.identity_agent,
            &mut paths.location_agent,
        ] {
            *agent = runtime::stage(&resources.directory, agent)
                .map_err(|error| format!("无法准备读取组件 {}：{error}", agent.display()))?;
        }
        Ok(PATHS.get_or_init(|| paths).clone())
    }

    // root 为读取器根目录，avatars_dir 为头像缓存目录；仅组装路径，不创建、移动或删除现有构建产物。
    fn at(root: PathBuf, avatars_dir: PathBuf, components: PathBuf) -> Self {
        Self {
            root,
            avatars_dir,
            launcher: components.join("zaiji-live-launcher.exe"),
            live_agent: components.join(LIVE_AGENT),
            identity_agent: components.join(IDENTITY_AGENT),
            location_agent: components.join(LOCATION_AGENT),
        }
    }
}

/// 核实目标 PID 存活且映像为阴阳师客户端 `onmyoji.exe`，供实机读取与虚拟定位共用前置防线。
pub(crate) fn verify_onmyoji_process(
    pid: u32,
) -> Result<zaiji_multi_launch::AccountProcess, String> {
    let process = zaiji_multi_launch::inspect_game_process(pid, String::new())
        .map_err(|_| "无法核实目标游戏进程，请确认游戏正在运行且权限足够。".to_owned())?
        .ok_or_else(|| "目标游戏进程不是有效的阴阳师客户端或已退出。".to_owned())?;
    let is_game = Path::new(&process.image)
        .file_name()
        .and_then(|n| n.to_str())
        .is_some_and(|n| n.eq_ignore_ascii_case("onmyoji.exe"));
    if !is_game {
        return Err("目标游戏进程不是有效的阴阳师客户端或已退出。".into());
    }
    Ok(process)
}

#[cfg(test)]
mod tests {
    use super::*;
    // 安装目录与用户结果目录可含中文和空格，且不要求开发工作区存在。
    #[test]
    fn separates_installed_components_from_user_results() {
        let paths = ReaderPaths::at(
            PathBuf::from("C:/用户/读取"),
            PathBuf::from("C:/用户/头像"),
            PathBuf::from("D:/安装 测试/readers"),
        );
        assert_eq!(paths.root, PathBuf::from("C:/用户/读取"));
        assert_eq!(paths.avatars_dir, PathBuf::from("C:/用户/头像"));
        assert_eq!(
            paths.live_agent,
            PathBuf::from("D:/安装 测试/readers/zaiji_live_agent_v1.dll")
        );
        assert_ne!(paths.root, paths.launcher.parent().unwrap());
    }
}
