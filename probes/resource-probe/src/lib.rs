// 契灵公共配置探针入口，复用读取器执行器并注入当前探针目录。
#[path = "../../../crates/live-reader/bridge-runtime.rs"]
mod bridge_runtime;
#[path = "../../../crates/live-reader/probe-context.rs"]
mod probe_context;

// _reserved 为远程线程保留参数；返回共用执行器状态，不读取调用方账号信息。
#[no_mangle]
pub extern "system" fn agent_run(_reserved: *mut std::ffi::c_void) -> u32 {
    probe_context::run(include_str!("probe.py"), env!("CARGO_MANIFEST_DIR"))
}
