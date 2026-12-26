// 为维护探针注入构建时的工程目录；沿用共用隔离执行器与 FFI `catch_unwind` 防崩保护。
use std::panic::AssertUnwindSafe;

// script 为原始 Python 脚本，directory 为调用方的 Cargo 清单目录；返回共用执行器的状态码。
pub fn run(script: &str, directory: &str) -> u32 {
    crate::bridge_runtime::run_agent_entrypoint(AssertUnwindSafe(|| {
        let contextual = with_root(script, directory);
        crate::bridge_runtime::run_script(&contextual)
    }))
}

// root 是明确的工程位置，不根据游戏当前目录或环境变量猜测；返回可供宿主执行的原脚本。
fn with_root(script: &str, root: &str) -> String {
    let literal: String = root
        .as_bytes()
        .iter()
        .map(|byte| format!("\\x{byte:02x}"))
        .collect();
    format!("# -*- coding: utf-8 -*-\n__probe_root__ = b'{literal}'.decode('utf-8')\n{script}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encodes_relocated_path_without_changing_script() {
        let script = "print('原始探针')";
        let contextual = with_root(script, "D:/中文 目录/'\\\n");
        assert!(contextual.contains("\\xe4\\xb8\\xad"));
        assert!(contextual.contains("\\x27\\x5c\\x0a"));
        assert!(!contextual.contains("D:/"));
        assert!(contextual.ends_with(script));
    }
}
