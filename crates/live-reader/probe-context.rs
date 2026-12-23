// 为维护探针注入构建时的工程目录；沿用既有执行器，不改变远程入口或读取正式账号的协议。

// script 为原始 Python 脚本，directory 为调用方的 Cargo 清单目录；返回共用执行器的状态码。
pub fn run(script: &str, directory: &str) -> u32 {
    // contextual 是纯 ASCII 路径前缀和原脚本，路径中的中文、引号与反斜杠仅作为数据。
    let contextual = with_root(script, directory);
    crate::bridge_runtime::run_script(&contextual)
}

// root 是明确的工程位置，不根据游戏当前目录或环境变量猜测；返回可供宿主执行的原脚本。
fn with_root(script: &str, root: &str) -> String {
    // literal 按 UTF-8 字节转义，兼容游戏 Python 2 与离线 Python 3。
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

    // 路径包含中文、空格、引号和换行时不能插入 Python 语句；原脚本保持逐字相同。
    #[test]
    fn encodes_relocated_path_without_changing_script() {
        // script 是原始探针，contextual 是迁移到含特殊字符目录后的待执行内容。
        let script = "print('原始探针')";
        let contextual = with_root(script, "D:/中文 目录/'\\\n");
        assert!(contextual.contains("\\xe4\\xb8\\xad"));
        assert!(contextual.contains("\\x27\\x5c\\x0a"));
        assert!(!contextual.contains("D:/"));
        assert!(contextual.ends_with(script));
    }
}
