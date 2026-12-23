// 读取已经加载的活动公共配置及界面静态引用，不调用游戏方法或网络接口。
#[path = "../../bridge-runtime.rs"]
mod bridge_runtime;
#[path = "../../reader-context.rs"]
mod reader_context;

/// context 为启动器提供的本地输出目录，返回现有宿主执行器状态码。
/// # Safety
/// context 必须指向线程执行期间有效、以 NUL 结尾的 UTF-8 绝对目录。
#[no_mangle]
pub unsafe extern "system" fn agent_run(context: *mut std::ffi::c_void) -> u32 {
    // script 仅枚举活动相关模块、公共配置和已有代码引用，不创建界面或修改玩家。
    let script = concat!(
        include_str!("public_rows.py"),
        "\n",
        include_str!("probe.py")
    );
    // SAFETY: 指针由既有启动器保持到线程退出，仅交给共用目录适配器。
    unsafe { reader_context::run(script, context) }
}
