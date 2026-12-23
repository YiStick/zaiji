// 角色预设头像、轮换状态与推荐头像配置表只读探针入口，复用读取器执行器。
#[path = "../../../crates/live-reader/bridge-runtime.rs"]
mod bridge_runtime;
#[path = "../../../crates/live-reader/probe-context.rs"]
mod probe_context;

// _reserved 为远程线程保留参数；返回共用执行器状态，仅在目标游戏进程内只读采样。
#[no_mangle]
pub extern "system" fn agent_run(_reserved: *mut std::ffi::c_void) -> u32 {
    probe_context::run(include_str!("probe.py"), env!("CARGO_MANIFEST_DIR"))
}
