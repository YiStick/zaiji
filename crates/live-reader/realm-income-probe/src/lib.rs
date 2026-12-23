// 只读检查寄养收益字段和已加载代码；不调用领取、寄养或联网方法。
#[path = "../../bridge-runtime.rs"]
mod bridge_runtime;
#[path = "../../reader-context.rs"]
mod reader_context;

/// context 是启动器提供的输出目录；返回共用宿主执行器的状态码。
/// # Safety
/// context 必须指向执行期间有效、以 NUL 结束的 UTF-8 目录。
#[no_mangle]
pub unsafe extern "system" fn agent_run(context: *mut std::ffi::c_void) -> u32 {
    // script 将受限预览、来源证据、完整汇总与主流程按依赖顺序嵌入。
    let script = concat!(
        include_str!("snapshot.py"),
        "\n",
        include_str!("inspect_code.py"),
        "\n",
        include_str!("../../foster_rewards.py"),
        "\n",
        include_str!("read_income.py"),
        "\n",
        include_str!("probe.py")
    );
    // SAFETY: 使用现有启动器传入的目录，线程完成前保持指针有效。
    unsafe { reader_context::run(script, context) }
}
