// 共用 Python 2.7 C ABI 隔离执行器：单模块原子解析、独立 globals 生命周期移交、GIL 门控与 FFI panic 兜底。
use std::ffi::{c_void, CStr, CString};
use std::panic::{catch_unwind, UnwindSafe};
use std::ptr;
use windows_sys::Win32::Foundation::HMODULE;
use windows_sys::Win32::System::LibraryLoader::{GetModuleHandleW, GetProcAddress};

/// CPython `compile.h` 标准多语句脚本输入模式常量（`Py_file_input`）。
const PY_FILE_INPUT: i32 = 257;

/// 解释器导出必须全部来自宿主同一模块实例，按独立 `globals` 字典隔离执行并确定性回收引用。
pub(crate) struct PythonApi {
    pub(crate) initialized: unsafe extern "C" fn() -> i32,
    pub(crate) threads_initialized: unsafe extern "C" fn() -> i32,
    pub(crate) ensure: unsafe extern "C" fn() -> i32,
    pub(crate) release: unsafe extern "C" fn(i32),
    pub(crate) dict_new: unsafe extern "C" fn() -> *mut c_void,
    pub(crate) get_builtins: unsafe extern "C" fn() -> *mut c_void,
    pub(crate) dict_get_item_string: unsafe extern "C" fn(*mut c_void, *const i8) -> *mut c_void,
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

// 将非零符号地址转换为目标 C ABI 函数指针。
// SAFETY: 调用方保证 `addr` 为来自已加载模块的合法 CPython C ABI 导出函数地址，且 `T` 为等宽函数指针。
unsafe fn ptr_to_fn<T>(addr: usize) -> Option<T> {
    debug_assert_eq!(std::mem::size_of::<T>(), std::mem::size_of::<usize>());
    if addr == 0 {
        return None;
    }
    Some(std::mem::transmute_copy(&addr))
}

// 从单个模块查找闭包原子解析全量 12 个 CPython 符号，缺任一符号立即整体返回 None。
// SAFETY: 调用方保证 `lookup` 返回的地址对应签名匹配的同一 CPython 实例导出函数。
pub(crate) unsafe fn resolve_api_from_lookup<F>(mut lookup: F) -> Option<PythonApi>
where
    F: FnMut(&'static CStr) -> Option<usize>,
{
    Some(PythonApi {
        initialized: ptr_to_fn(lookup(c"Py_IsInitialized")?)?,
        threads_initialized: ptr_to_fn(lookup(c"PyEval_ThreadsInitialized")?)?,
        ensure: ptr_to_fn(lookup(c"PyGILState_Ensure")?)?,
        release: ptr_to_fn(lookup(c"PyGILState_Release")?)?,
        dict_new: ptr_to_fn(lookup(c"PyDict_New")?)?,
        get_builtins: ptr_to_fn(lookup(c"PyEval_GetBuiltins")?)?,
        dict_get_item_string: ptr_to_fn(lookup(c"PyDict_GetItemString")?)?,
        dict_set_item_string: ptr_to_fn(lookup(c"PyDict_SetItemString")?)?,
        dict_clear: ptr_to_fn(lookup(c"PyDict_Clear")?)?,
        run_string_flags: ptr_to_fn(lookup(c"PyRun_StringFlags")?)?,
        dec_ref: ptr_to_fn(lookup(c"Py_DecRef")?)?,
        err_clear: ptr_to_fn(lookup(c"PyErr_Clear")?)?,
    })
}

// 先尝试从主模块完整解析 12 个符号；若主模块未完整导出，再整体回退到备选模块，严禁跨模块混拼指针。
// SAFETY: 调用方保证 `primary` 与 `fallback` 各自查询单一已加载模块的真实导出表。
pub(crate) unsafe fn resolve_api_atomic<P, B>(primary: P, fallback: B) -> Option<PythonApi>
where
    P: FnMut(&'static CStr) -> Option<usize>,
    B: FnMut(&'static CStr) -> Option<usize>,
{
    resolve_api_from_lookup(primary).or_else(|| resolve_api_from_lookup(fallback))
}

// 只读查询指定已加载模块中的单个符号地址（绝不触发磁盘 LoadLibrary）。
// SAFETY: `module` 为空或当前进程已加载模块句柄，`symbol` 为以 NUL 结尾的静态 ASCII 符号名。
unsafe fn module_proc_addr(module: HMODULE, symbol: &'static CStr) -> Option<usize> {
    if module.is_null() {
        return None;
    }
    GetProcAddress(module, symbol.as_ptr().cast()).map(|proc_fn| proc_fn as usize)
}

// script 是当前入口已嵌入的脚本；返回 0 成功、1 宿主缺失、2 导出缺失、3 尚未初始化、4 执行失败。
pub fn run_script(script: &str) -> u32 {
    // SAFETY: 仅只读查询当前宿主进程已加载模块及其公开 CPython 2.7 C ABI 导出符号，单模块 12 符号齐全后调用。
    unsafe {
        let module = GetModuleHandleW(ptr::null());
        if module.is_null() {
            return 1;
        }
        let py27_dll = b"python27.dll\0".map(u16::from);
        let fb = GetModuleHandleW(py27_dll.as_ptr());
        let Some(api) = resolve_api_atomic(
            |sym| module_proc_addr(module, sym),
            |sym| module_proc_addr(fb, sym),
        ) else {
            return 2;
        };
        execute(&api, script)
    }
}

// SAFETY: 调用方保证 api 函数表来自同一已核实的宿主 CPython 实例或单测替身，GIL 与新引用释放严格配对。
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
    // 若主线程异步回调仍在途（存在 __zaiji_async_inflight__），标记脚本已退出并将 dict_clear 移交主线程 finally。
    let async_inflight =
        !(api.dict_get_item_string)(globals, c"__zaiji_async_inflight__".as_ptr()).is_null();
    if async_inflight {
        if (api.dict_set_item_string)(globals, c"__zaiji_script_done__".as_ptr(), builtins) != 0 {
            (api.err_clear)();
        }
    } else {
        // 主动清空 globals 打破函数 __globals__ 自引用环，即使宿主禁用 cyclic GC 也能当场零残留释放。
        (api.dict_clear)(globals);
    }
    (api.dec_ref)(globals);
    (api.release)(gil);
    status
}

#[cfg(test)]
#[path = "bridge-runtime-tests.rs"]
mod tests;
