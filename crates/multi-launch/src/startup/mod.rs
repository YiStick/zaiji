//! 多开启动流程、门控、布局与等待子模块。

pub mod multi_startup_discovery;
pub mod multi_startup_gate;
pub mod multi_startup_initialize;
pub mod multi_startup_layout;
#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
pub(crate) mod multi_startup_overlap_tests;
pub mod multi_startup_placement;
pub mod multi_startup_protocol;
pub mod multi_startup_resources;
pub mod multi_startup_task;
pub mod multi_startup_trace;
pub mod multi_startup_wait;
#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
pub(crate) mod multi_startup_window_tests;
pub mod multi_startup_workload;
