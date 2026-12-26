// 共用 Python C ABI 执行器；五种读取入口只提供各自脚本，保留原有返回码和解释器锁边界。
use std::ffi::CString;
use windows_sys::Win32::System::LibraryLoader::{GetModuleHandleW, GetProcAddress};

// 解释器导出必须来自当前宿主，调用约定与游戏内嵌 Python C API 一致。
struct PythonApi {
    // 查询解释器初始化状态；未初始化时不得获取 GIL 或执行脚本。
    initialized: unsafe extern "C" fn() -> i32,
    // 获取和释放当前线程的解释器锁，锁状态必须成对传回。
    ensure: unsafe extern "C" fn() -> i32,
    release: unsafe extern "C" fn(i32),
    // 执行以 NUL 结束的完整脚本，第二个参数不提供编译选项。
    run: unsafe extern "C" fn(*const i8, *mut std::ffi::c_void) -> i32,
}

// script 是当前入口已嵌入的只读脚本；返回 0 成功、1 宿主缺失、2 导出缺失、3 尚未初始化、4 执行失败。
pub fn run_script(script: &str) -> u32 {
    // SAFETY: 仅只读查询当前宿主进程已加载主模块及其公开 CPython C ABI 导出符号，四个符号齐全后按 C ABI 调用。
    unsafe {
        // module 仅为当前宿主主模块，不按磁盘路径加载另一份 Python。
        let module = GetModuleHandleW(std::ptr::null());
        if module.is_null() {
            return 1;
        }
        // 四个入口必须同时存在，缺失时不调用任何不完整的函数表。
        let initialized = GetProcAddress(module, c"Py_IsInitialized".as_ptr().cast());
        let ensure = GetProcAddress(module, c"PyGILState_Ensure".as_ptr().cast());
        let release = GetProcAddress(module, c"PyGILState_Release".as_ptr().cast());
        let run = GetProcAddress(module, c"PyRun_SimpleStringFlags".as_ptr().cast());
        let (Some(initialized), Some(ensure), Some(release), Some(run)) =
            (initialized, ensure, release, run)
        else {
            return 2;
        };
        // api 将已核实的宿主导出转换为各自的 C ABI，不改变执行脚本或调用顺序。
        let api = PythonApi {
            initialized: std::mem::transmute::<
                unsafe extern "system" fn() -> isize,
                unsafe extern "C" fn() -> i32,
            >(initialized),
            ensure: std::mem::transmute::<
                unsafe extern "system" fn() -> isize,
                unsafe extern "C" fn() -> i32,
            >(ensure),
            release: std::mem::transmute::<
                unsafe extern "system" fn() -> isize,
                unsafe extern "C" fn(i32),
            >(release),
            run: std::mem::transmute::<
                unsafe extern "system" fn() -> isize,
                unsafe extern "C" fn(*const i8, *mut std::ffi::c_void) -> i32,
            >(run),
        };
        execute(&api, script)
    }
}

// api 必须是有效宿主导出或测试替身；script 为完整脚本。所有执行结果都先释放 GIL 再返回状态码。
// SAFETY: 调用方保证 api 函数表来自已核实的宿主 CPython 导出或单测替身，且 GIL 获取与释放严格成对执行。
unsafe fn execute(api: &PythonApi, script: &str) -> u32 {
    if (api.initialized)() == 0 {
        return 3;
    }
    // script 转换为 C 字符串；嵌入 NUL 时拒绝执行，不让 DLL 线程发生 panic。
    let Ok(script) = CString::new(script) else {
        return 4;
    };
    // gil 为锁状态；result 为 Python 的实际执行结果，非零不能当成成功。
    let gil = (api.ensure)();
    let result = (api.run)(script.as_ptr(), std::ptr::null_mut());
    (api.release)(gil);
    if result == 0 {
        0
    } else {
        4
    }
}

#[cfg(test)]
#[path = "bridge-runtime-tests.rs"]
mod tests;
