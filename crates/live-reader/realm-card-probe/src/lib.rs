// 只读导出结界卡公共配置和图标，复用现有 Python C ABI 执行器；不读取玩家资产。
#[path = "../../bridge-runtime.rs"]
mod bridge_runtime;
#[path = "../../probe-context.rs"]
mod probe_context;

// _reserved 是桥接线程保留参数；返回 0–4 执行状态，脚本只访问公共配置和图像接口。
#[no_mangle]
pub extern "system" fn agent_run(_reserved: *mut std::ffi::c_void) -> u32 {
    probe_context::run(include_str!("probe.py"), env!("CARGO_MANIFEST_DIR"))
}
