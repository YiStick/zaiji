// 验证共用执行器的锁配对、脚本内容及错误码；只使用本测试提供的 C ABI 函数，不访问游戏。
use super::{execute, PythonApi};
use std::ffi::CStr;
use std::sync::Mutex;

// 调用记录由互斥锁保护；一个测试按不同状态顺序核对全部执行边界。
static CALLS: Mutex<Vec<String>> = Mutex::new(Vec::new());

// 测试宿主始终已初始化，返回与实际 C API 相同的整数口径。
unsafe extern "C" fn initialized() -> i32 {
    1
}
// 未初始化宿主禁止后续调用解释器函数。
unsafe extern "C" fn unavailable() -> i32 {
    0
}
// 获取测试锁并返回可核对的状态值，不创建实际 Python 运行时。
unsafe extern "C" fn ensure() -> i32 {
    CALLS.lock().unwrap().push("ensure".into());
    17
}
// state 必须是 ensure 返回的原值，执行失败也必须释放一次。
unsafe extern "C" fn release(state: i32) {
    CALLS.lock().unwrap().push(format!("release:{state}"));
}
// script 是执行器生成的 C 字符串；flags 应为空；仅记录内容并模拟执行结果。
unsafe extern "C" fn run(script: *const i8, flags: *mut std::ffi::c_void) -> i32 {
    assert!(flags.is_null());
    let script = CStr::from_ptr(script).to_str().unwrap();
    CALLS.lock().unwrap().push(format!("run:{script}"));
    if script == "failure" {
        -1
    } else {
        0
    }
}

#[test]
fn preserves_script_gil_and_failure_boundaries() {
    // api 是完整的可控函数表；records 核对每次调用的实际顺序与原脚本内容。
    let mut api = PythonApi {
        initialized,
        ensure,
        release,
        run,
    };
    for (script, expected) in [("print('完整脚本')", 0), ("failure", 4)] {
        CALLS.lock().unwrap().clear();
        assert_eq!(unsafe { execute(&api, script) }, expected);
        let records = CALLS.lock().unwrap().clone();
        assert_eq!(
            records,
            vec![
                "ensure".to_string(),
                format!("run:{script}"),
                "release:17".to_string()
            ]
        );
    }
    CALLS.lock().unwrap().clear();
    assert_eq!(unsafe { execute(&api, "invalid\0script") }, 4);
    assert!(CALLS.lock().unwrap().is_empty());
    api.initialized = unavailable;
    assert_eq!(unsafe { execute(&api, "never executed") }, 3);
    assert!(CALLS.lock().unwrap().is_empty());
}
