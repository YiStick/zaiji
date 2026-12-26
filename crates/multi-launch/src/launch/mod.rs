//! 多开启动、批量创建、实例与网络探测子模块。

pub mod multi_creation_command;
pub mod multi_creation_control;
pub(crate) mod multi_creation_presync;
pub mod multi_creation_protocol;
pub mod multi_creation_sequence;
#[cfg(test)]
pub(crate) mod multi_creation_tests;
pub mod multi_instance;
pub(crate) mod multi_instance_occupancy;
pub mod multi_instance_repair;
pub mod multi_launch;
pub mod multi_launch_detach;
pub mod multi_launch_options;
pub mod multi_launch_phases;
pub mod multi_launch_prefetch;
pub mod multi_launch_priority;
pub mod multi_launch_size;
pub mod multi_launch_state;
pub mod multi_managed_process;
pub mod multi_network_probe;
pub mod multi_uuid;
