// 为实际读取脚本提供显式目录，生成 ASCII 前缀并在 FFI `catch_unwind` 保护下兼容游戏 Python 2 与离线 Python 3。
use std::ffi::{c_void, CStr};
use std::panic::AssertUnwindSafe;

// script 为入口原脚本；context 指向调用方保持有效的 NUL 结尾 UTF-8 目录，空值拒绝执行。
// SAFETY: 调用方保证非空 context 在当前远程线程结束前指向以 NUL 终止的有效内存块。
unsafe fn contextual_script(script: &str, context: *mut c_void) -> Result<String, ()> {
    if context.is_null() {
        return Err(());
    }
    let root = CStr::from_ptr(context.cast()).to_str().map_err(|_| ())?;
    if root.is_empty() {
        return Err(());
    }
    Ok(with_root(script, root))
}

// context 必须由本项目启动器提供并在线程结束前保持有效；格式错误或内部异常统一返回失败码 4。
/// # Safety
/// `context` 必须为空指针，或指向在本次调用完成前保持有效的 NUL 结尾字节串。
pub unsafe fn run(script: &str, context: *mut c_void) -> u32 {
    crate::bridge_runtime::run_agent_entrypoint(AssertUnwindSafe(|| {
        // SAFETY: `context` 指针满足外层调用方在远程线程执行期保持有效的契约。
        match unsafe { contextual_script(script, context) } {
            Ok(full_script) => crate::bridge_runtime::run_script(&full_script),
            Err(()) => 4,
        }
    }))
}

// root 逐字节转义，空格、中文、反斜杠或引号均不能改变 Python 语句。
fn with_root(script: &str, root: &str) -> String {
    let literal: String = root
        .as_bytes()
        .iter()
        .map(|byte| format!("\\x{byte:02x}"))
        .collect();
    format!("# -*- coding: utf-8 -*-\n__reader_root__ = b'{literal}'.decode('utf-8')\n{script}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encodes_path_and_preserves_script() {
        let script = with_root("print('原脚本')", "C:/中文 测试/'\\");
        assert!(script.contains("\\xe4\\xb8\\xad"));
        assert!(script.contains("\\x27\\x5c"));
        assert!(script.ends_with("print('原脚本')"));
        assert!(unsafe { contextual_script("", std::ptr::null_mut()) }.is_err());
        assert_eq!(unsafe { run("print('x')", std::ptr::null_mut()) }, 4);
    }
}
