// 队伍预设只读维护入口：复用现有宿主执行器，不调用游戏保存或联网接口。
#[path = "../../bridge-runtime.rs"]
mod bridge_runtime;
#[path = "../../reader-context.rs"]
mod reader_context;

/// context 为启动器提供的本地结果目录，返回现有执行器的 0–4 状态码。
/// # Safety
/// context 必须为空或指向执行期间有效、以 NUL 结束的 UTF-8 目录。
#[no_mangle]
pub unsafe extern "system" fn agent_run(context: *mut std::ffi::c_void) -> u32 {
    // SAFETY: 指针由现有启动器保留到远程线程结束，目录解析由共用入口校验。
    unsafe { reader_context::run(include_str!("probe.py"), context) }
}
