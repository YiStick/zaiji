// 区分安装组件、受管理员独占写 DACL 保护且按次复核哈希的 DLL 运行副本与读取结果目录。
#[path = "reader_runtime.rs"]
pub(crate) mod runtime;

use std::{
    path::{Path, PathBuf},
    sync::{
        OnceLock,
        atomic::{AtomicBool, Ordering},
    },
};
use tauri::Manager;

const LIVE_AGENT: &str = "zaiji_live_agent_v1.dll";
const IDENTITY_AGENT: &str = "zaiji_identity_agent_v1.dll";
const LOCATION_AGENT: &str = "zaiji_location_agent_v1.dll";
static RESOURCES: OnceLock<ReaderResources> = OnceLock::new();
static PRUNED_STALE_COPIES: AtomicBool = AtomicBool::new(false);

struct ReaderResources {
    packaged: ReaderPaths,
    directory: PathBuf,
}

/// 读取结果根目录、启动器与三种桥接库的路径，不含任何账号数据。
#[derive(Clone)]
pub(crate) struct ReaderPaths {
    pub(crate) root: PathBuf,
    pub(crate) avatars_dir: PathBuf,
    pub(crate) launcher: PathBuf,
    pub(crate) live_agent: PathBuf,
    pub(crate) identity_agent: PathBuf,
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
    /// 初始化读取组件基准路径、锁定 `reader-runtime` DACL 并清扫历史残留读取文件。
    pub(crate) fn initialize(app: &tauri::AppHandle) -> Result<(), String> {
        let resource = app
            .path()
            .resource_dir()
            .map_err(|e| e.to_string())?
            .join("readers");
        let user_data = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
        let root = user_data.join("reader-results");
        let avatars_dir = user_data.join("avatars");
        let directory = user_data.join("reader-runtime");
        crate::launcher_exec::prepare_and_sweep_reader_dirs(&root)?;
        crate::win_security::ensure_admin_locked_dir(&directory, true)?;
        let components = resolve_dev_components(&resource).unwrap_or(resource);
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

    /// 每次启动读取/定位前实时复核 `reader-runtime` 目录 DACL、非重解析点属性与三个暂存 DLL 完整内容一致性。
    pub(crate) fn current() -> Result<Self, String> {
        let resources = RESOURCES.get().ok_or("读取组件尚未初始化")?;
        let mut paths = resources.packaged.clone();
        for agent in [
            &mut paths.live_agent,
            &mut paths.identity_agent,
            &mut paths.location_agent,
        ] {
            *agent = runtime::stage(&resources.directory, agent)
                .map_err(|error| format!("无法准备或校验读取组件 {}：{error}", agent.display()))?;
        }
        if !PRUNED_STALE_COPIES.swap(true, Ordering::AcqRel) {
            runtime::prune_stale_copies(
                &resources.directory,
                &[
                    &paths.live_agent,
                    &paths.identity_agent,
                    &paths.location_agent,
                ],
            );
        }
        Ok(paths)
    }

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

/// 核实目标 PID 存活且映像为阴阳师客户端 `onmyoji.exe` 或 `onmyoji_future.exe`，返回完整进程三元组。
pub(crate) fn verify_onmyoji_process(
    pid: u32,
) -> Result<zaiji_multi_launch::AccountProcess, String> {
    let process = zaiji_multi_launch::inspect_game_process(pid, String::new())
        .map_err(|_| "无法核实目标游戏进程，请确认游戏正在运行且权限足够。".to_owned())?
        .ok_or_else(|| "目标游戏进程不是有效的阴阳师客户端或已退出。".to_owned())?;
    let is_game = Path::new(&process.image)
        .file_name()
        .and_then(|n| n.to_str())
        .is_some_and(|n| {
            n.eq_ignore_ascii_case("onmyoji.exe") || n.eq_ignore_ascii_case("onmyoji_future.exe")
        });
    if !is_game {
        return Err("目标游戏进程不是有效的阴阳师客户端或已退出。".into());
    }
    Ok(process)
}

#[cfg(test)]
mod tests {
    use super::*;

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
