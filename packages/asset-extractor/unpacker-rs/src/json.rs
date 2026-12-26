//! 零外部依赖标准 RFC 8259 JSON 字符串转义辅助函数。

use std::fmt::Write;

/// 将任意 UTF-8 字符串按 RFC 8259 规范转义为可放入 JSON 双引号内的安全内容。
pub fn escape_json_str(input: &str) -> String {
    let mut out = String::with_capacity(input.len() + 8);
    for ch in input.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\x08' => out.push_str("\\b"),
            '\x0c' => out.push_str("\\f"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            ctrl if (ctrl as u32) < 0x20 => {
                let _ = write!(&mut out, "\\u{:04x}", ctrl as u32);
            }
            normal => out.push(normal),
        }
    }
    out
}
