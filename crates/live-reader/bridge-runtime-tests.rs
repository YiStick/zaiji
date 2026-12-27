// 验证共用隔离执行器的单模块原子符号解析、在途异步回调 globals 延迟移交、GIL 配对与 FFI catch_unwind。
use super::{execute, resolve_api_atomic, run_agent_entrypoint, PythonApi};
use std::ffi::{c_void, CStr};
use std::ptr;
use std::sync::Mutex;

const DICT_PTR: usize = 0x1000;
const BUILTINS_PTR: usize = 0x2000;
const RESULT_PTR: usize = 0x3000;
const INFLIGHT_PTR: usize = 0x4000;

static CALLS: Mutex<Vec<String>> = Mutex::new(Vec::new());

unsafe extern "C" fn yes() -> i32 {
    1
}
unsafe extern "C" fn no() -> i32 {
    0
}
unsafe extern "C" fn ensure() -> i32 {
    CALLS.lock().unwrap().push("ensure".into());
    17
}
unsafe extern "C" fn release(state: i32) {
    CALLS.lock().unwrap().push(format!("release:{state}"));
}
unsafe extern "C" fn dict_new() -> *mut c_void {
    CALLS.lock().unwrap().push("dict_new".into());
    DICT_PTR as *mut c_void
}
unsafe extern "C" fn dict_new_null() -> *mut c_void {
    CALLS.lock().unwrap().push("dict_new_null".into());
    ptr::null_mut()
}
unsafe extern "C" fn get_builtins() -> *mut c_void {
    BUILTINS_PTR as *mut c_void
}
unsafe extern "C" fn get_builtins_null() -> *mut c_void {
    ptr::null_mut()
}
unsafe extern "C" fn dict_get_none(_dict: *mut c_void, _key: *const i8) -> *mut c_void {
    ptr::null_mut()
}
unsafe extern "C" fn dict_get_inflight(dict: *mut c_void, key: *const i8) -> *mut c_void {
    assert_eq!(dict as usize, DICT_PTR);
    if unsafe { CStr::from_ptr(key) }.to_str().unwrap() == "__zaiji_async_inflight__" {
        INFLIGHT_PTR as *mut c_void
    } else {
        ptr::null_mut()
    }
}
unsafe extern "C" fn dict_set_item_string(d: *mut c_void, k: *const i8, v: *mut c_void) -> i32 {
    assert_eq!((d as usize, v as usize), (DICT_PTR, BUILTINS_PTR));
    let key_str = unsafe { CStr::from_ptr(k) }.to_str().unwrap();
    CALLS.lock().unwrap().push(format!("set_item:{key_str}"));
    0
}
unsafe extern "C" fn dict_clear(dict: *mut c_void) {
    assert_eq!(dict as usize, DICT_PTR);
    CALLS.lock().unwrap().push("dict_clear".into());
}
unsafe extern "C" fn run_string_flags(
    script: *const i8,
    start: i32,
    globals: *mut c_void,
    locals: *mut c_void,
    flags: *mut c_void,
) -> *mut c_void {
    assert_eq!(
        (start, globals as usize, locals as usize, flags.is_null()),
        (257, DICT_PTR, DICT_PTR, true)
    );
    let text = unsafe { CStr::from_ptr(script) }.to_str().unwrap();
    CALLS.lock().unwrap().push(format!("run:{text}"));
    if text == "failure" {
        ptr::null_mut()
    } else {
        RESULT_PTR as *mut c_void
    }
}
unsafe extern "C" fn dec_ref(obj: *mut c_void) {
    let tag = if obj as usize == DICT_PTR {
        "globals"
    } else {
        "result"
    };
    CALLS.lock().unwrap().push(format!("dec_ref:{tag}"));
}
unsafe extern "C" fn err_clear() {
    CALLS.lock().unwrap().push("err_clear".into());
}

fn base_api() -> PythonApi {
    PythonApi {
        initialized: yes,
        threads_initialized: yes,
        ensure,
        release,
        dict_new,
        get_builtins,
        dict_get_item_string: dict_get_none,
        dict_set_item_string,
        dict_clear,
        run_string_flags,
        dec_ref,
        err_clear,
    }
}

#[test]
fn preserves_script_gil_inflight_handoff_and_failure_boundaries() {
    let mut api = base_api();
    CALLS.lock().unwrap().clear();
    assert_eq!(unsafe { execute(&api, "ok_script") }, 0);
    assert_eq!(
        *CALLS.lock().unwrap(),
        vec![
            "ensure",
            "dict_new",
            "set_item:__builtins__",
            "run:ok_script",
            "dec_ref:result",
            "dict_clear",
            "dec_ref:globals",
            "release:17"
        ]
    );

    // 主线程回调在途：写入 __zaiji_script_done__ 并跳过远程线程 dict_clear。
    let mut inflight_api = base_api();
    inflight_api.dict_get_item_string = dict_get_inflight;
    CALLS.lock().unwrap().clear();
    assert_eq!(unsafe { execute(&inflight_api, "async_timeout") }, 0);
    assert_eq!(
        *CALLS.lock().unwrap(),
        vec![
            "ensure",
            "dict_new",
            "set_item:__builtins__",
            "run:async_timeout",
            "dec_ref:result",
            "set_item:__zaiji_script_done__",
            "dec_ref:globals",
            "release:17"
        ]
    );

    CALLS.lock().unwrap().clear();
    assert_eq!(unsafe { execute(&api, "failure") }, 4);
    assert!(CALLS.lock().unwrap().contains(&"err_clear".to_string()));
    assert_eq!(unsafe { execute(&api, "invalid\0script") }, 4);

    api.threads_initialized = no;
    assert_eq!(unsafe { execute(&api, "before_gil_init") }, 3);
    api.threads_initialized = yes;
    api.initialized = no;
    assert_eq!(unsafe { execute(&api, "never_executed") }, 3);

    let mut oom_api = base_api();
    oom_api.dict_new = dict_new_null;
    assert_eq!(unsafe { execute(&oom_api, "x = 1") }, 4);
    let mut no_builtins_api = base_api();
    no_builtins_api.get_builtins = get_builtins_null;
    assert_eq!(unsafe { execute(&no_builtins_api, "x = 1") }, 4);
    assert_eq!(run_agent_entrypoint(|| 0), 0);
    assert_eq!(run_agent_entrypoint(|| panic!("simulated ffi panic")), 4);
}

#[test]
fn resolves_python_abi_atomically_from_single_module_without_mixing() {
    let full_table = |sym: &'static CStr| -> Option<usize> {
        Some(match sym.to_str().unwrap() {
            "Py_IsInitialized" | "PyEval_ThreadsInitialized" => yes as *const () as usize,
            "PyGILState_Ensure" => ensure as *const () as usize,
            "PyGILState_Release" => release as *const () as usize,
            "PyDict_New" => dict_new as *const () as usize,
            "PyEval_GetBuiltins" => get_builtins as *const () as usize,
            "PyDict_GetItemString" => dict_get_none as *const () as usize,
            "PyDict_SetItemString" => dict_set_item_string as *const () as usize,
            "PyDict_Clear" => dict_clear as *const () as usize,
            "PyRun_StringFlags" => run_string_flags as *const () as usize,
            "Py_DecRef" => dec_ref as *const () as usize,
            "PyErr_Clear" => err_clear as *const () as usize,
            _ => return None,
        })
    };
    let partial_primary = |sym: &'static CStr| -> Option<usize> {
        (sym.to_str().unwrap() == "Py_IsInitialized").then_some(no as *const () as usize)
    };
    let resolved = unsafe { resolve_api_atomic(partial_primary, full_table) }.expect("回退整表");
    assert_eq!(
        resolved.initialized as *const () as usize,
        yes as *const () as usize
    );
    let complement = |sym: &'static CStr| -> Option<usize> {
        (sym.to_str().unwrap() != "Py_IsInitialized")
            .then(|| full_table(sym))
            .flatten()
    };
    assert!(unsafe { resolve_api_atomic(partial_primary, complement) }.is_none());
}
