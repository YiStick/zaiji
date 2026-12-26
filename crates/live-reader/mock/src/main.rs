// 模拟游戏 CPython 2.7 C API 接口，核验独立 globals 字典、引用计数平衡与跨进程目录传递。
use std::{
    ffi::{c_void, CStr},
    path::PathBuf,
    ptr,
    sync::Mutex,
    time::Duration,
};

const MOCK_DICT_PTR: usize = 0x1100;
const MOCK_BUILTINS_PTR: usize = 0x2200;
const MOCK_RESULT_PTR: usize = 0x3300;

#[derive(Default)]
struct MockRuntimeState {
    gil_held: bool,
    dict_refcount: isize,
    dict_has_builtins: bool,
    dict_cleared: bool,
    result_refcount: isize,
    last_root: Option<PathBuf>,
}

static STATE: Mutex<MockRuntimeState> = Mutex::new(MockRuntimeState {
    gil_held: false,
    dict_refcount: 0,
    dict_has_builtins: false,
    dict_cleared: false,
    result_refcount: 0,
    last_root: None,
});

#[no_mangle]
pub extern "C" fn Py_IsInitialized() -> i32 {
    1
}

#[no_mangle]
pub extern "C" fn PyEval_ThreadsInitialized() -> i32 {
    1
}

#[no_mangle]
pub extern "C" fn PyGILState_Ensure() -> i32 {
    if let Ok(mut st) = STATE.lock() {
        st.gil_held = true;
        st.dict_refcount = 0;
        st.dict_has_builtins = false;
        st.dict_cleared = false;
        st.result_refcount = 0;
        st.last_root = None;
    }
    42
}

#[no_mangle]
pub extern "C" fn PyGILState_Release(token: i32) {
    let Ok(mut st) = STATE.lock() else {
        return;
    };
    let leaked = token != 42
        || !st.gil_held
        || st.dict_refcount != 0
        || !st.dict_cleared
        || st.result_refcount != 0;
    st.gil_held = false;
    if leaked {
        if let Some(root) = st.last_root.as_ref() {
            let _ = std::fs::write(root.join("mock-result.txt"), "mock runtime refcount leak");
        }
    }
}

#[no_mangle]
pub extern "C" fn PyDict_New() -> *mut c_void {
    let Ok(mut st) = STATE.lock() else {
        return ptr::null_mut();
    };
    if !st.gil_held {
        return ptr::null_mut();
    }
    st.dict_refcount += 1;
    st.dict_cleared = false;
    MOCK_DICT_PTR as *mut c_void
}

#[no_mangle]
pub extern "C" fn PyEval_GetBuiltins() -> *mut c_void {
    MOCK_BUILTINS_PTR as *mut c_void
}

/// # Safety
/// `key` 必须指向以 NUL 结尾的有效 C 字符串。
#[no_mangle]
pub unsafe extern "C" fn PyDict_SetItemString(
    dict: *mut c_void,
    key: *const i8,
    val: *mut c_void,
) -> i32 {
    if dict as usize != MOCK_DICT_PTR || key.is_null() || val as usize != MOCK_BUILTINS_PTR {
        return -1;
    }
    let key_bytes = unsafe { CStr::from_ptr(key) }.to_bytes();
    if key_bytes != b"__builtins__" {
        return -1;
    }
    let Ok(mut st) = STATE.lock() else {
        return -1;
    };
    st.dict_has_builtins = true;
    0
}

#[no_mangle]
pub extern "C" fn PyDict_Clear(dict: *mut c_void) {
    if dict as usize == MOCK_DICT_PTR {
        if let Ok(mut st) = STATE.lock() {
            st.dict_cleared = true;
        }
    }
}

#[no_mangle]
pub extern "C" fn Py_DecRef(obj: *mut c_void) {
    let Ok(mut st) = STATE.lock() else {
        return;
    };
    match obj as usize {
        MOCK_DICT_PTR => st.dict_refcount -= 1,
        MOCK_RESULT_PTR => st.result_refcount -= 1,
        _ => st.dict_refcount = -99,
    }
}

#[no_mangle]
pub extern "C" fn PyErr_Clear() {}

/// # Safety
/// `code` 必须为空，或指向调用期间有效且以 NUL 结束的脚本文本。
#[no_mangle]
pub unsafe extern "C" fn PyRun_StringFlags(
    code: *const i8,
    start: i32,
    globals: *mut c_void,
    locals: *mut c_void,
    flags: *mut c_void,
) -> *mut c_void {
    if code.is_null()
        || start != 257
        || globals as usize != MOCK_DICT_PTR
        || locals as usize != MOCK_DICT_PTR
        || !flags.is_null()
    {
        return ptr::null_mut();
    }
    let script = unsafe { CStr::from_ptr(code) }.to_bytes();
    let recognized = script.windows(12).any(|w| w == b"ClientAvatar")
        || script.windows(13).any(|w| w == b"location_main");
    if !recognized {
        return ptr::null_mut();
    }
    let text = String::from_utf8_lossy(script);
    let Some(literal) = text
        .lines()
        .nth(1)
        .and_then(|line| line.strip_prefix("__reader_root__ = b'"))
        .and_then(|line| line.strip_suffix("'.decode('utf-8')"))
    else {
        return ptr::null_mut();
    };
    let bytes: Result<Vec<u8>, _> = literal
        .split("\\x")
        .skip(1)
        .map(|byte| u8::from_str_radix(byte, 16))
        .collect();
    let Ok(bytes) = bytes else {
        return ptr::null_mut();
    };
    let Ok(root) = String::from_utf8(bytes) else {
        return ptr::null_mut();
    };
    let root_path = PathBuf::from(&root);
    let Ok(mut st) = STATE.lock() else {
        return ptr::null_mut();
    };
    if !st.gil_held || !st.dict_has_builtins {
        return ptr::null_mut();
    }
    st.last_root = Some(root_path.clone());
    if std::fs::write(
        root_path.join("mock-result.txt"),
        "bridge called mock runtime",
    )
    .is_err()
    {
        return ptr::null_mut();
    }
    st.result_refcount += 1;
    MOCK_RESULT_PTR as *mut c_void
}

fn main() {
    std::thread::sleep(Duration::from_secs(90));
}
