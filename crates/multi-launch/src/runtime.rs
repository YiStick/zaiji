//! 多开核心运行环境抽象：剥离 GUI 宿主依赖，统一路径、事件、身份读取与区服目录契约。

use crate::{
    multi_account_store::AccountState, multi_audio::AudioState,
    multi_binding_watch::BindingWatchState, multi_creation_control::CreationState,
    multi_launch_state::LaunchState, multi_process_recovery::RecoveryState,
};
use std::{
    collections::HashMap,
    fs::File,
    path::{Path, PathBuf},
    sync::{Arc, OnceLock},
};

/// 宿主注入的持久化根目录配置，替代直接读取 GUI 应用句柄路径。
#[derive(Clone, Debug)]
pub struct StoragePaths {
    /// 客户端应用数据根目录，存放账号、进程、设置与音频目录。
    pub app_data_dir: PathBuf,
    /// 系统实际桌面目录，用于账号隔离环境补齐文件选择器桌面入口。
    pub desktop_dir: Option<PathBuf>,
    /// 音频恢复监护期望校验的音频目录，由宿主注入以解耦应用标识硬编码。
    pub audio_guard_dir: PathBuf,
    /// 可选跨目录影子快照备份根目录（如 `%LOCALAPPDATA%\ZaijiRecoveryBackup\<bundleId>`）。
    pub backup_dir: Option<PathBuf>,
}

impl StoragePaths {
    /// 构建宿主路径配置；`backup_dir` 默认为空，可经 `with_backup_dir` 注入跨目录快照位置。
    #[rustfmt::skip]
    pub fn new(app_data_dir: PathBuf, desktop_dir: Option<PathBuf>, audio_guard_dir: PathBuf) -> Self {
        Self { app_data_dir, desktop_dir, audio_guard_dir, backup_dir: None }
    }

    /// 为路径配置绑定跨目录影子快照根目录。
    pub fn with_backup_dir(mut self, backup_dir: Option<PathBuf>) -> Self {
        self.backup_dir = backup_dir;
        self
    }

    /// 返回可选的跨目录影子快照根目录。
    #[rustfmt::skip]
    pub fn backup_dir(&self) -> Option<&Path> { self.backup_dir.as_deref() }
    /// 账号档案与隔离运行目录。
    #[rustfmt::skip]
    pub fn accounts_dir(&self) -> PathBuf { self.app_data_dir.join("multi-accounts") }
    /// 托管进程身份与首窗更新记录目录。
    #[rustfmt::skip]
    pub fn windows_dir(&self) -> PathBuf { self.app_data_dir.join("multi-windows") }
    /// 窗口偏好设置目录（固定尺寸、纯享模式、16:9 比例）。
    #[rustfmt::skip]
    pub fn settings_dir(&self) -> PathBuf { self.app_data_dir.join("settings") }
    /// 音频托管设置与退出恢复记录目录。
    #[rustfmt::skip]
    pub fn audio_dir(&self) -> PathBuf { self.app_data_dir.join("audio") }
    /// 游戏内公共默认设置根目录。
    #[rustfmt::skip]
    pub fn game_settings_dir(&self) -> &Path { &self.app_data_dir }
}

/// 面向宿主的只读通知出口，屏蔽前端事件总线与主窗口操作细节。
pub trait MultiEventSink: Send + Sync {
    /// 账号绑定状态或核对角色发生变化时通知界面刷新。
    fn on_binding_changed(&self, account_id: &str) -> Result<(), String>;
    /// 绑定提醒或完成需要把宿主窗口带回前台并打开绑定视图。
    fn on_open_binding_foreground(&self);
    /// 多开启动任务工作预算进入或退出忙碌状态时广播通知。
    fn on_workload_changed(&self, busy: bool);
}

/// 无头测试与离线基准使用的空事件出口，所有回调均为零副作用空操作。
#[derive(Clone, Copy, Default)]
pub struct NoopEventSink;

impl MultiEventSink for NoopEventSink {
    fn on_binding_changed(&self, _account_id: &str) -> Result<(), String> {
        Ok(())
    }
    fn on_open_binding_foreground(&self) {}
    fn on_workload_changed(&self, _busy: bool) {}
}

/// 专用绑定监听所需的只读身份读取组件路径。
#[derive(Clone, Debug)]
pub struct BindingReaderPaths {
    pub root: PathBuf,
    pub launcher: PathBuf,
    pub identity_agent: PathBuf,
}

/// 跨越子进程生命周期的（受锁运行目录防重命名句柄 + 启动器只读锁句柄）共享保活对。
pub type RuntimePinPair = Arc<(File, File)>;

/// 宿主提供的绑定身份读取组件定位器与启动器只读哈希校验锁接口。
pub trait BindingReaderLocator: Send + Sync {
    /// 解析当前可用的身份读取组件路径，缺失时返回明确错误。
    fn resolve(&self) -> Result<BindingReaderPaths, String>;

    /// 解析组件路径并同时返回跨越子进程全程的（受锁目录锚定锁 + 启动器只读锁）。
    fn resolve_pinned(&self) -> Result<(BindingReaderPaths, Option<RuntimePinPair>), String> {
        self.resolve().map(|p| (p, None))
    }

    /// 在拉起启动器子进程前获取只读校验锁句柄（离线测试替身默认返回 `Ok(None)`）。
    fn lock_launcher(&self, _launcher: &Path) -> Result<Option<File>, String> {
        Ok(None)
    }
}

/// 未配置读取组件时的默认占位定位器，明确返回不可用错误而不伪造路径。
#[derive(Clone, Copy, Default)]
pub struct NoopBindingReaderLocator;

impl BindingReaderLocator for NoopBindingReaderLocator {
    fn resolve(&self) -> Result<BindingReaderPaths, String> {
        Err("后台账号识别组件未配置。".into())
    }
}

/// 宿主资产读取结果中供账号身份核对使用的最小字段投影。
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct PlayerIdentity {
    /// 实时读取到的角色名称。
    pub name: Option<String>,
    /// 当前所在区服编号。
    pub server_id: Option<u64>,
    /// 角色原始区服编号（合区场景用于展示原区服名）。
    pub old_server_id: Option<u64>,
    /// 角色短编号。
    pub short_id: Option<u64>,
}

static SERVER_CATALOG: OnceLock<HashMap<String, String>> = OnceLock::new();

/// 注册全局区服中文名映射（JSON 对象：`{"10001": "春之樱", ...}`）；仅首次生效。
pub fn init_server_catalog(json: &str) -> Result<(), String> {
    let parsed: HashMap<String, String> =
        serde_json::from_str(json).map_err(|error| format!("区服目录 JSON 无效：{error}"))?;
    let _ = SERVER_CATALOG.set(parsed);
    Ok(())
}

/// 查询区服编号对应的中文名；优先使用原区服编号，未注册或未命中时返回 `None`。
pub fn server_name(server_id: u64, old_server_id: Option<u64>) -> Option<&'static str> {
    let key = old_server_id
        .filter(|id| *id > 0)
        .unwrap_or(server_id)
        .to_string();
    SERVER_CATALOG
        .get()
        .and_then(|map| map.get(&key).map(String::as_str))
}

/// 聚合全部多开核心状态与宿主抽象接口的线程安全服务容器。
#[derive(Clone)]
pub struct MultiServices {
    pub paths: Arc<StoragePaths>,
    pub events: Arc<dyn MultiEventSink>,
    pub binding_reader: Arc<dyn BindingReaderLocator>,
    pub launch: Arc<LaunchState>,
    pub creation: Arc<CreationState>,
    pub account: Arc<AccountState>,
    pub binding_watch: Arc<BindingWatchState>,
    pub audio: Arc<AudioState>,
    pub recovery: Arc<RecoveryState>,
}

impl MultiServices {
    /// 使用宿主提供的路径、事件与读取组件定位器构建完整多开服务集合。
    pub fn new(
        paths: StoragePaths,
        events: Arc<dyn MultiEventSink>,
        binding_reader: Arc<dyn BindingReaderLocator>,
    ) -> Self {
        Self {
            paths: Arc::new(paths),
            events,
            binding_reader,
            launch: Arc::new(LaunchState::default()),
            creation: Arc::new(CreationState::default()),
            account: Arc::new(AccountState::default()),
            binding_watch: Arc::new(BindingWatchState::default()),
            audio: Arc::new(AudioState::default()),
            recovery: Arc::new(RecoveryState::default()),
        }
    }

    /// 创建无头测试或离线基准使用的独立服务集合，不触碰外部 UI 或读取器。
    pub fn headless(app_data_dir: PathBuf) -> Self {
        let audio_guard_dir = app_data_dir.join("audio");
        Self::new(
            StoragePaths::new(app_data_dir, None, audio_guard_dir),
            Arc::new(NoopEventSink),
            Arc::new(NoopBindingReaderLocator),
        )
    }
}
