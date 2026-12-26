// 共用 Python 2.7 C ABI 隔离执行器：独立 globals 字典防污染/泄漏、多线程 GIL 初始化门控与 FFI panic 兜底。
use std::ffi::{c_void, CString};
use std::panic::{catch_unwind, UnwindSafe};
use std::ptr;
use windows_sys::Win32::Foundation::HMODULE;
use windows_sys::Win32::System::LibraryLoader::{GetModuleHandleW, GetProcAddress};

/// CPython `compile.h` 标准多语句脚本输入模式常量（`Py_file_input`）。
const PY_FILE_INPUT: i32 = 257;

/// 解释器导出必须来自当前宿主进程，按每次独立 `globals` 字典隔离执行并确定性回收引用。
pub(crate) struct PythonApi {
    pub(crate) initialized: unsafe extern "C" fn() -> i32,
    pub(crate) threads_initialized: unsafe extern "C" fn() -> i32,
    pub(crate) ensure: unsafe extern "C" fn() -> i32,
    pub(crate) release: unsafe extern "C" fn(i32),
    pub(crate) dict_new: unsafe extern "C" fn() -> *mut c_void,
    pub(crate) get_builtins: unsafe extern "C" fn() -> *mut c_void,
    pub(crate) dict_set_item_string:
        unsafe extern "C" fn(*mut c_void, *const i8, *mut c_void) -> i32,
    pub(crate) dict_clear: unsafe extern "C" fn(*mut c_void),
    pub(crate) run_string_flags:
        unsafe extern "C" fn(*const i8, i32, *mut c_void, *mut c_void, *mut c_void) -> *mut c_void,
    pub(crate) dec_ref: unsafe extern "C" fn(*mut c_void),
    pub(crate) err_clear: unsafe extern "C" fn(),
}

/// 统一包裹 `extern "system" fn agent_run` FFI 入口，拦截一切意外 Rust panic 转为错误码 `4`，绝不跨 FFI abort 游戏。
pub fn run_agent_entrypoint<F>(f: F) -> u32
where
    F: FnOnce() -> u32 + UnwindSafe,
{
    catch_unwind(f).unwrap_or(4)
}

// 只读解析当前进程已加载主模块或已加载 `python27.dll` 中的导出符号（绝不触发磁盘 LoadLibrary）。
// SAFETY: `primary` 非空且 `fallback` 为空或已加载模块句柄，`symbol` 为以 NUL 结尾的静态 ASCII 符号名；`T` 为函数指针。
unsafe fn resolve_fn<T>(
    primary: HMODULE,
    fallback: HMODULE,
    symbol: &'static std::ffi::CStr,
) -> Option<T> {
    debug_assert_eq!(std::mem::size_of::<T>(), std::mem::size_of::<usize>());
    let ptr_name = symbol.as_ptr().cast();
    let raw = GetProcAddress(primary, ptr_name).or_else(|| {
        if fallback.is_null() {
            None
        } else {
            GetProcAddress(fallback, ptr_name)
        }
    })?;
    Some(std::mem::transmute_copy(&raw))
}

// script 是当前入口已嵌入的只读脚本；返回 0 成功、1 宿主缺失、2 导出缺失、3 尚未初始化、4 执行失败。
pub fn run_script(script: &str) -> u32 {
    // SAFETY: 仅只读查询当前宿主进程已加载模块及其公开 CPython 2.7 C ABI 导出符号，11 个符号齐全后按 C ABI 调用。
    unsafe {
        let module = GetModuleHandleW(ptr::null());
        if module.is_null() {
            return 1;
        }
        let py27_dll = b"python27.dll\0".map(u16::from);
        let fb = GetModuleHandleW(py27_dll.as_ptr());
        let (
            Some(initialized),
            Some(threads_initialized),
            Some(ensure),
            Some(release),
            Some(dict_new),
            Some(get_builtins),
            Some(dict_set_item_string),
            Some(dict_clear),
            Some(run_string_flags),
            Some(dec_ref),
            Some(err_clear),
        ) = (
            resolve_fn(module, fb, c"Py_IsInitialized"),
            resolve_fn(module, fb, c"PyEval_ThreadsInitialized"),
            resolve_fn(module, fb, c"PyGILState_Ensure"),
            resolve_fn(module, fb, c"PyGILState_Release"),
            resolve_fn(module, fb, c"PyDict_New"),
            resolve_fn(module, fb, c"PyEval_GetBuiltins"),
            resolve_fn(module, fb, c"PyDict_SetItemString"),
            resolve_fn(module, fb, c"PyDict_Clear"),
            resolve_fn(module, fb, c"PyRun_StringFlags"),
            resolve_fn(module, fb, c"Py_DecRef"),
            resolve_fn(module, fb, c"PyErr_Clear"),
        )
        else {
            return 2;
        };
        let api = PythonApi {
            initialized,
            threads_initialized,
            ensure,
            release,
            dict_new,
            get_builtins,
            dict_set_item_string,
            dict_clear,
            run_string_flags,
            dec_ref,
            err_clear,
        };
        execute(&api, script)
    }
}

// SAFETY: 调用方保证 api 函数表来自已核实的宿主 CPython 导出或单测替身，GIL 获取与释放及新引用释放严格配对。
unsafe fn execute(api: &PythonApi, script: &str) -> u32 {
    if (api.initialized)() == 0 || (api.threads_initialized)() == 0 {
        return 3;
    }
    let Ok(c_script) = CString::new(script) else {
        return 4;
    };
    let gil = (api.ensure)();
    let globals = (api.dict_new)();
    if globals.is_null() {
        (api.err_clear)();
        (api.release)(gil);
        return 4;
    }
    let builtins = (api.get_builtins)();
    if builtins.is_null()
        || (api.dict_set_item_string)(globals, c"__builtins__".as_ptr(), builtins) != 0
    {
        (api.err_clear)();
        (api.dict_clear)(globals);
        (api.dec_ref)(globals);
        (api.release)(gil);
        return 4;
    }
    let outcome = (api.run_string_flags)(
        c_script.as_ptr(),
        PY_FILE_INPUT,
        globals,
        globals,
        ptr::null_mut(),
    );
    let status = if outcome.is_null() {
        (api.err_clear)();
        4
    } else {
        (api.dec_ref)(outcome);
        0
    };
    // 主动清空 globals 打破函数 __globals__ 自引用环，即使宿主禁用 cyclic GC 也能当场零残留释放。
    (api.dict_clear)(globals);
    (api.dec_ref)(globals);
    (api.release)(gil);
    status
}

#[cfg(test)]
#[path = "bridge-runtime-tests.rs"]
mod tests;
