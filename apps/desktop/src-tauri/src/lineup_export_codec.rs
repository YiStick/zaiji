// 攻略一图流 PNG 导出的文件名安全清洗、标准 Base64 解码与 PNG 魔数/体积校验。

// 单张导出 PNG 最大允许 16 MiB，防止恶意或异常超大画布耗尽内存与磁盘。
pub(crate) const MAX_EXPORT_PNG_BYTES: usize = 16 * 1024 * 1024;
// 标准 PNG 8 字节文件头魔数。
const PNG_MAGIC: [u8; 8] = [0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A];
// Windows 保留设备名，不能直接作为文件主干名。
const WINDOWS_RESERVED_STEMS: [&str; 22] = [
    "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
    "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];

/// 严格清洗导出文件名：阻断路径穿越与非法字符、规避 Windows 保留名并统一补全 `.png`。
pub(crate) fn sanitize_png_file_name(raw_name: &str) -> String {
    let trimmed = raw_name.trim();
    let bytes = trimmed.as_bytes();
    let without_ext = if bytes.len() >= 4 && bytes[bytes.len() - 4..].eq_ignore_ascii_case(b".png")
    {
        &trimmed[..bytes.len() - 4]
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
    let cleaned = cleaned.replace("..", "_");
    let stem = cleaned.trim_matches(|c: char| c.is_whitespace() || c == '.' || c == '_');
    let truncated: String = stem.chars().take(80).collect();
    let base_stem = truncated.split('.').next().unwrap_or("");
    let final_stem = if truncated.is_empty() {
        "zaiji-lineup-guide".to_owned()
    } else if WINDOWS_RESERVED_STEMS.contains(&base_stem.to_ascii_uppercase().as_str()) {
        format!("lineup-{truncated}")
    } else {
        truncated
    };
    format!("{final_stem}.png")
}

/// 将单字符映射为标准 Base64 6 位索引值。
fn base64_val(byte: u8) -> Option<u8> {
    match byte {
        b'A'..=b'Z' => Some(byte - b'A'),
        b'a'..=b'z' => Some(byte - b'a' + 26),
        b'0'..=b'9' => Some(byte - b'0' + 52),
        b'+' => Some(62),
        b'/' => Some(63),
        _ => None,
    }
}

/// 解码 Base64 并严格校验体积上限与 PNG 文件头魔数。
pub(crate) fn decode_validated_png_base64(input: &str) -> Result<Vec<u8>, String> {
    let payload = input
        .trim()
        .strip_prefix("data:image/png;base64,")
        .unwrap_or_else(|| input.trim());
    let compact: Vec<u8> = payload
        .bytes()
        .filter(|b| !b.is_ascii_whitespace())
        .collect();
    if compact.is_empty() || !compact.len().is_multiple_of(4) {
        return Err("导出图片编码格式无效。".into());
    }
    let max_encoded = MAX_EXPORT_PNG_BYTES.div_ceil(3) * 4;
    if compact.len() > max_encoded {
        return Err("导出图片超过 16 MiB 体积限制。".into());
    }
    let mut out = Vec::with_capacity((compact.len() / 4) * 3);
    let (chunks, _) = compact.as_chunks::<4>();
    for (idx, chunk) in chunks.iter().enumerate() {
        let is_last = (idx + 1) * 4 == compact.len();
        let a = base64_val(chunk[0]).ok_or("导出图片 Base64 包含非法字符。")?;
        let b = base64_val(chunk[1]).ok_or("导出图片 Base64 包含非法字符。")?;
        out.push((a << 2) | (b >> 4));
        if chunk[2] == b'=' {
            if !is_last || chunk[3] != b'=' {
                return Err("导出图片 Base64 填充无效。".into());
            }
            break;
        }
        let c = base64_val(chunk[2]).ok_or("导出图片 Base64 包含非法字符。")?;
        out.push((b << 4) | (c >> 2));
        if chunk[3] == b'=' {
            if !is_last {
                return Err("导出图片 Base64 填充无效。".into());
            }
            break;
        }
        let d = base64_val(chunk[3]).ok_or("导出图片 Base64 包含非法字符。")?;
        out.push((c << 6) | d);
    }
    if out.len() > MAX_EXPORT_PNG_BYTES {
        return Err("导出图片超过 16 MiB 体积限制。".into());
    }
    if out.len() < PNG_MAGIC.len() || out[..PNG_MAGIC.len()] != PNG_MAGIC {
        return Err("导出数据不是合法的 PNG 图片。".into());
    }
    Ok(out)
}
