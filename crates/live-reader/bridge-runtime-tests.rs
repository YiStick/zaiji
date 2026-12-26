// 验证共用隔离执行器的线程门控、GIL 配对、独立 globals 引用计数闭环与 FFI catch_unwind 边界。
use super::{execute, run_agent_entrypoint, PythonApi};
use std::ffi::{c_void, CStr};
use std::ptr;
use std::sync::Mutex;

const DICT_PTR: usize = 0x1000;
const BUILTINS_PTR: usize = 0x2000;
const RESULT_PTR: usize = 0x3000;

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
unsafe extern "C" fn dict_set_item_string(
    dict: *mut c_void,
    key: *const i8,
    val: *mut c_void,
) -> i32 {
    assert_eq!(dict as usize, DICT_PTR);
    assert_eq!(val as usize, BUILTINS_PTR);
    let key_str = unsafe { CStr::from_ptr(key) }.to_str().unwrap();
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
    assert_eq!(start, 257);
    assert_eq!(globals as usize, DICT_PTR);
    assert_eq!(locals as usize, DICT_PTR);
    assert!(flags.is_null());
    let text = unsafe { CStr::from_ptr(script) }.to_str().unwrap();
    CALLS.lock().unwrap().push(format!("run:{text}"));
    if text == "failure" {
        ptr::null_mut()
    } else {
        RESULT_PTR as *mut c_void
    }
}
unsafe extern "C" fn dec_ref(obj: *mut c_void) {
    let tag = match obj as usize {
        DICT_PTR => "globals",
        RESULT_PTR => "result",
        _ => "unexpected",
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
        dict_set_item_string,
        dict_clear,
        run_string_flags,
        dec_ref,
        err_clear,
    }
}

#[test]
fn preserves_script_gil_and_failure_boundaries() {
    let mut api = base_api();

    CALLS.lock().unwrap().clear();
    assert_eq!(unsafe { execute(&api, "print('完整脚本')") }, 0);
    assert_eq!(
        *CALLS.lock().unwrap(),
        vec![
            "ensure",
            "dict_new",
            "set_item:__builtins__",
            "run:print('完整脚本')",
            "dec_ref:result",
            "dict_clear",
            "dec_ref:globals",
            "release:17",
        ]
    );

    CALLS.lock().unwrap().clear();
    assert_eq!(unsafe { execute(&api, "failure") }, 4);
    assert_eq!(
        *CALLS.lock().unwrap(),
        vec![
            "ensure",
            "dict_new",
            "set_item:__builtins__",
            "run:failure",
            "err_clear",
            "dict_clear",
            "dec_ref:globals",
            "release:17",
        ]
    );

    // 内嵌 NUL、未初始化解释器或未初始化多线程 GIL 均在获取 GIL 前安全返回。
    CALLS.lock().unwrap().clear();
    assert_eq!(unsafe { execute(&api, "invalid\0script") }, 4);
    assert!(CALLS.lock().unwrap().is_empty());

    api.threads_initialized = no;
    assert_eq!(unsafe { execute(&api, "before_gil_init") }, 3);
    assert!(CALLS.lock().unwrap().is_empty());

    api.threads_initialized = yes;
    api.initialized = no;
    assert_eq!(unsafe { execute(&api, "never executed") }, 3);
    assert!(CALLS.lock().unwrap().is_empty());

    // dict_new OOM 与 builtins 缺失均完整清理异常并释放 GIL。
    let mut oom_api = base_api();
    oom_api.dict_new = dict_new_null;
    CALLS.lock().unwrap().clear();
    assert_eq!(unsafe { execute(&oom_api, "x = 1") }, 4);
    assert_eq!(
        *CALLS.lock().unwrap(),
        vec!["ensure", "dict_new_null", "err_clear", "release:17"]
    );

    let mut no_builtins_api = base_api();
    no_builtins_api.get_builtins = get_builtins_null;
    CALLS.lock().unwrap().clear();
    assert_eq!(unsafe { execute(&no_builtins_api, "x = 1") }, 4);
    assert_eq!(
        *CALLS.lock().unwrap(),
        vec![
            "ensure",
            "dict_new",
            "err_clear",
            "dict_clear",
            "dec_ref:globals",
            "release:17"
        ]
    );

    // FFI 入口包装器必须捕获任意 Rust panic 并转为错误码 4，绝不向外展开。
    assert_eq!(run_agent_entrypoint(|| 0), 0);
    assert_eq!(run_agent_entrypoint(|| panic!("simulated ffi panic")), 4);
}
