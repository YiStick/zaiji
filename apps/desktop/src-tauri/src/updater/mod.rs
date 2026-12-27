//! 崽记应用增量更新子系统：Ed25519 验签、ZJDELTA1 二进制差分应用、同卷原子替换、回退 NSIS 安装与单实例重启衔接。

pub(crate) mod apply;
pub(crate) mod commands;
pub(crate) mod delta;
pub(crate) mod download;
pub(crate) mod download_guard;
pub(crate) mod full_installer;
pub(crate) mod install_swap;
pub(crate) mod manifest;
pub(crate) mod manifest_validate;
pub(crate) mod pending_restart;
pub(crate) mod runner;
pub(crate) mod verify;
pub(crate) mod wait_pid;
pub(crate) mod win_registry;

pub(crate) use download_guard::UpdaterState;
pub(crate) use install_swap::{cleanup_stale_backups, cleanup_stale_staging};
pub use wait_pid::wait_for_parent_exit_if_requested;

#[cfg(test)]
mod updater_swap_tests;
#[cfg(test)]
mod updater_tests;
