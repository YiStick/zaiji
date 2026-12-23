// 题库只读探针入口：仅执行静态题表探测，不读取登录凭据。
#[path = "../../bridge-runtime.rs"]
mod bridge_runtime;
#[path = "../../probe-context.rs"]
mod probe_context;

// _reserved 为远程线程保留参数，不读取其内容；返回共用执行器的 0–4 状态码。
#[no_mangle]
pub extern "system" fn agent_run(_reserved: *mut std::ffi::c_void) -> u32 {
    probe_context::run(include_str!("probe.py"), env!("CARGO_MANIFEST_DIR"))
}
