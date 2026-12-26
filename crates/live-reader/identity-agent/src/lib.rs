// 绑定专用轻量入口：只读取角色身份，共用解释器执行及错误码。
#[path = "../../bridge-runtime.rs"]
mod bridge_runtime;
#[path = "../../reader-context.rs"]
mod reader_context;

// context 为启动器传入的 UTF-8 结果目录，在线程执行期间有效；返回 0–4 状态码。
/// # Safety
/// context 必须为空，或指向在线程执行期间有效、以 NUL 结束的 UTF-8 目录。
#[no_mangle]
pub unsafe extern "system" fn agent_run(context: *mut std::ffi::c_void) -> u32 {
    // SAFETY: context 由启动器在远程线程存活期内保持有效，内部由 reader_context 包裹 catch_unwind 与空指针核验。
    unsafe { reader_context::run(include_str!("identity.py"), context) }
}
