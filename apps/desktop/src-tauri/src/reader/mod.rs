// 实时读取调度、读取组件路径与工作台数据：按领域归组的子模块声明，名称经 lib.rs 重新导出，保持 crate::模块名 路径不变。
pub(crate) mod avatar_cache;
pub(crate) mod batch_reader;
pub(crate) mod launcher_exec;
pub(crate) mod live_reader;
pub(crate) mod location_bridge;
pub(crate) mod location_commands;
pub(crate) mod location_geocode;
pub(crate) mod memory_probe;
pub(crate) mod reader_paths;
