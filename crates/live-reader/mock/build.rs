// 模拟宿主的链接配置：导出桥接离线验证所需的 12 个标准 CPython 2.7 C API 替身符号。

fn main() {
    for name in [
        "Py_IsInitialized",
        "PyEval_ThreadsInitialized",
        "PyGILState_Ensure",
        "PyGILState_Release",
        "PyDict_New",
        "PyEval_GetBuiltins",
        "PyDict_GetItemString",
        "PyDict_SetItemString",
        "PyDict_Clear",
        "PyRun_StringFlags",
        "Py_DecRef",
        "PyErr_Clear",
    ] {
        println!("cargo:rustc-link-arg=/EXPORT:{name}");
    }
}
