// 虚拟定位专用入口：只改写游戏进程内缓存的定位属性，共用解释器执行及错误码。
#[path = "../../bridge-runtime.rs"]
mod bridge_runtime;
#[path = "../../reader-context.rs"]
mod reader_context;

// context 为启动器传入的 UTF-8 结果目录，在线程执行期间有效；返回 0–4 状态码。
/// # Safety
/// context 必须为空，或指向在线程执行期间有效、以 NUL 结束的 UTF-8 目录。
#[no_mangle]
pub unsafe extern "system" fn agent_run(context: *mut std::ffi::c_void) -> u32 {
    // 值工具片段必须先于主流程，片段之间保留换行。
    let script = concat!(
        include_str!("location_values.py"),
        "\n",
        include_str!("location_store.py"),
        "\n",
        include_str!("location_sync.py"),
        "\n",
        include_str!("location.py")
    );
    // SAFETY: context 由启动器在远程线程存活期内保持有效并交由共用目录解析器校验空指针与 UTF-8。
    unsafe { reader_context::run(script, context) }
}
