//! 独立只读 `.npk` 索引扫描命令行入口（输出结构化 JSON，严禁触碰游戏进程）。

use std::env;
use std::path::PathBuf;
use std::process::ExitCode;

use zaiji_unpacker::{escape_json_str, scan_package_file_readonly};

fn main() -> ExitCode {
    let mut args = env::args().skip(1);
    let mut input_path: Option<PathBuf> = None;

    while let Some(arg) = args.next() {
        if arg == "--input" {
            input_path = args.next().map(PathBuf::from);
        } else if arg == "--help" || arg == "-h" {
            println!(r#"{{"tool":"zaiji-unpacker","readonly":true}}"#);
            return ExitCode::SUCCESS;
        }
    }

    let Some(path) = input_path else {
        let msg = escape_json_str("缺少 --input <静态包路径> 参数");
        eprintln!(r#"{{"ok":false,"error":"{msg}"}}"#);
        return ExitCode::from(2);
    };

    match scan_package_file_readonly(&path) {
        Ok(entries) => {
            println!(r#"{{"ok":true,"entryCount":{}}}"#, entries.len());
            ExitCode::SUCCESS
        }
        Err(err) => {
            let escaped = escape_json_str(&err);
            eprintln!(r#"{{"ok":false,"error":"{escaped}"}}"#);
            ExitCode::from(1)
        }
    }
}
