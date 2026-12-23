// 模拟游戏 Python 接口，用于验证桥接程序的加载和调用。
use std::time::Duration;
// 返回已初始化状态，供测试读取组件。
#[no_mangle]
pub extern "C" fn Py_IsInitialized() -> i32 {
    1
}
#[no_mangle]
// 模拟获取解释器锁，返回占位状态。
pub extern "C" fn PyGILState_Ensure() -> i32 {
    0
}
#[no_mangle]
// 模拟释放解释器锁；参数是之前的锁状态。
pub extern "C" fn PyGILState_Release(_: i32) {}
#[no_mangle]
// 验证脚本内容并写入调用结果；code 为脚本，第二个参数为保留标志。
/// # Safety
/// code 必须为空，或指向调用期间有效、以 NUL 结束的脚本文本。
pub unsafe extern "C" fn PyRun_SimpleStringFlags(code: *const i8, _: *mut std::ffi::c_void) -> i32 {
    if code.is_null() {
        return -1;
    }
    // script：由桥接组件传入的脚本字节。
    let script = unsafe { std::ffi::CStr::from_ptr(code) }.to_bytes();
    if !script
        .windows(b"ClientAvatar".len())
        .any(|w| w == b"ClientAvatar")
    {
        return -1;
    }
    // root 是启动器传入的实际 UTF-8 目录，验证跨进程传参后按该目录输出。
    let text = String::from_utf8_lossy(script);
    let Some(literal) = text
        .lines()
        .nth(1)
        .and_then(|line| line.strip_prefix("__reader_root__ = b'"))
        .and_then(|line| line.strip_suffix("'.decode('utf-8')"))
    else {
        return -1;
    };
    let bytes: Result<Vec<u8>, _> = literal
        .split("\\x")
        .skip(1)
        .map(|byte| u8::from_str_radix(byte, 16))
        .collect();
    let Ok(bytes) = bytes else {
        return -1;
    };
    let Ok(root) = String::from_utf8(bytes) else {
        return -1;
    };
    match std::fs::write(
        std::path::Path::new(&root).join("mock-result.txt"),
        "bridge called mock runtime",
    ) {
        Ok(()) => 0,
        Err(_) => -1,
    }
}
// 保持模拟进程运行，供桥接组件连接。
fn main() {
    std::thread::sleep(Duration::from_secs(90));
}
