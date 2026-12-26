//! 多开核心存储韧性子模块：原子 JSON 备份自愈、跨目录影子快照与 NTFS 重解析点安全清理。

pub mod config_snapshot;
pub mod json_store;
pub(crate) mod reparse_guard;
pub mod safe_remove;
pub mod sha256;
