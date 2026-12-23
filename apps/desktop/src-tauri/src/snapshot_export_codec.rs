// 账号快照 JSON 导出的文件名安全清洗与 JSON 载荷体积/语法校验。

// 单份快照 JSON 导出体积上限（64 MiB），防止异常超大载荷耗尽内存或磁盘。
pub(super) const MAX_EXPORT_JSON_BYTES: usize = 64 * 1024 * 1024;
// Windows 保留设备名，不能直接作为文件主干名。
const WINDOWS_RESERVED_STEMS: [&str; 22] = [
    "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
    "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];

/// 严格清洗导出快照文件名：阻断路径穿越与非法字符、规避 Windows 保留名并统一补全 `.json`。
pub(super) fn sanitize_json_file_name(raw_name: &str) -> String {
    let trimmed = raw_name.trim();
    let bytes = trimmed.as_bytes();
    let without_ext = if bytes.len() >= 5 && bytes[bytes.len() - 5..].eq_ignore_ascii_case(b".json")
    {
        &trimmed[..bytes.len() - 5]
    } else {
        trimmed
    };
    let mut cleaned = String::with_capacity(without_ext.len());
    for ch in without_ext.chars() {
        if ch.is_control() || matches!(ch, '/' | '\\' | '<' | '>' | ':' | '"' | '|' | '?' | '*') {
            cleaned.push('_');
        } else {
            cleaned.push(ch);
        }
    }
    while cleaned.contains("..") {
        cleaned = cleaned.replace("..", "_");
    }
    let stem = cleaned.trim_matches(|c: char| c.is_whitespace() || c == '.' || c == '_');
    let truncated: String = stem.chars().take(80).collect();
    let truncated = truncated
        .trim_end_matches(|c: char| c.is_whitespace() || c == '.')
        .to_owned();
    let reserved_base = truncated
        .split('.')
        .next()
        .unwrap_or("")
        .to_ascii_uppercase();
    let final_stem = if truncated.is_empty() {
        "zaiji-snapshot".to_owned()
    } else if WINDOWS_RESERVED_STEMS.contains(&reserved_base.as_str()) {
        format!("snapshot-{truncated}")
    } else {
        truncated
    };
    format!("{final_stem}.json")
}

/// 校验待落盘的 JSON 字符串非空、未超限且符合合法 JSON 语法。
pub(super) fn validate_json_content(content: &str) -> Result<&[u8], String> {
    if content.trim().is_empty() {
        return Err("导出快照内容为空，无法写入文件。".into());
    }
    let bytes = content.as_bytes();
    if bytes.len() > MAX_EXPORT_JSON_BYTES {
        return Err("导出快照超过 64 MiB 体积限制。".into());
    }
    serde_json::from_str::<serde::de::IgnoredAny>(content)
        .map_err(|error| format!("导出内容不是合法的 JSON 格式：{error}"))?;
    Ok(bytes)
}
