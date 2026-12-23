//! 多开功能 Tauri IPC 薄适配层：仅负责命令路由、路径/事件注入与异步桥接，核心逻辑由 `zaiji-multi-launch` 承载。

pub(crate) mod commands_account;
pub(crate) mod commands_audio_game;
pub(crate) mod commands_launch;
pub(crate) mod commands_layout;
pub(crate) mod commands_query;
pub(crate) mod commands_recovery;
pub(crate) mod commands_startup;
pub(crate) mod commands_window;
pub(crate) mod host;
pub(crate) mod read_sync_bridge;
