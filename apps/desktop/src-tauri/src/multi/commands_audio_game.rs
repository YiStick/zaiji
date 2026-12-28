//! 分进程音量管理与游戏内公共默认设置 Tauri IPC 薄包装命令。

use super::host::{MultiHost, services_from};
use crate::window_acl::require_main_window;
use tauri::{AppHandle, State, WebviewWindow};
use zaiji_multi_launch::{
    AudioStatus,
    audio::multi_audio,
    game::{
        multi_game_settings::GameSettings,
        multi_game_settings_command::{self, GameSettingsSyncResult},
    },
};

/// 保存前台音量策略与启用开关，禁用时由后台线程恢复已改会话音量。
#[tauri::command]
pub(crate) fn configure_audio(
    window: WebviewWindow,
    enabled: bool,
    volume: u8,
    app: AppHandle,
) -> Result<(), String> {
    require_main_window(&window)?;
    let services = services_from(&app)?;
    multi_audio::configure_audio(enabled, volume, &services)
}

/// 查询音频后台管理器的最新错误及输出设备不匹配计数（仅允许主工作台窗口调用）。
#[tauri::command]
pub(crate) fn audio_status(
    window: WebviewWindow,
    state: State<'_, MultiHost>,
) -> Result<AudioStatus, String> {
    require_main_window(&window)?;
    multi_audio::audio_status(&state.services()?.audio)
}

/// 读取当前客户端保存的游戏内公共默认设置（仅允许主工作台窗口调用）。
#[tauri::command]
pub(crate) async fn get_game_settings(
    window: WebviewWindow,
    app: AppHandle,
) -> Result<GameSettings, String> {
    require_main_window(&window)?;
    let services = services_from(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        multi_game_settings_command::get_game_settings(&services)
    })
    .await
    .map_err(|error| error.to_string())?
}

/// 保存新的游戏公共默认设置并同步至未运行实例。
#[tauri::command]
pub(crate) async fn configure_game_settings(
    window: WebviewWindow,
    app: AppHandle,
    settings: GameSettings,
    root: Option<String>,
) -> Result<GameSettingsSyncResult, String> {
    require_main_window(&window)?;
    let services = services_from(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        multi_game_settings_command::configure_game_settings(&services, settings, root)
    })
    .await
    .map_err(|error| error.to_string())?
}
