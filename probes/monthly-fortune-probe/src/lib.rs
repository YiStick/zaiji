// 月度运势礼包（12 个月月卡）购买次数只读探针入口，复用读取器执行器。
#[path = "../../../crates/live-reader/bridge-runtime.rs"]
mod bridge_runtime;
#[path = "../../../crates/live-reader/probe-context.rs"]
mod probe_context;

// _reserved 为远程线程保留参数；返回共用执行器状态，仅在目标游戏进程内只读采样。
#[no_mangle]
pub extern "system" fn agent_run(_reserved: *mut std::ffi::c_void) -> u32 {
    // script 先注入公共序列化与模块扫描辅助，再执行角色采样与落盘。
    let script = concat!(include_str!("helpers.py"), "\n", include_str!("probe.py"));
    probe_context::run(script, env!("CARGO_MANIFEST_DIR"))
}
