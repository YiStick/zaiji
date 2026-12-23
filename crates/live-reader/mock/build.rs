// 模拟宿主的链接配置：仅导出桥接离线验证所需的四个 Python C API 替身。

// 无输入参数；向 Cargo 输出链接参数，使本项目模拟进程可被 GetProcAddress 检查。
fn main() {
    // name 逐一登记初始化、获取锁、释放锁与执行脚本的测试导出。
    for name in [
        "Py_IsInitialized",
        "PyGILState_Ensure",
        "PyGILState_Release",
        "PyRun_SimpleStringFlags",
    ] {
        println!("cargo:rustc-link-arg=/EXPORT:{name}");
    }
}
