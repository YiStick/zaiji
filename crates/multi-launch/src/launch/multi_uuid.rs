//! 多开实例、账号档案与启动批次的标准 `8-4-4-4-12` 36 位十六进制 UUID 严格校验与小写归一化。

/// 严格校验标准 `8-4-4-4-12` UUID 结构（连字符固定位于索引 8/13/18/23，其余 32 位为十六进制字符）。
pub fn validate_uuid_id(id: &str) -> Result<(), String> {
    let bytes = id.as_bytes();
    if bytes.len() != 36 {
        return Err("实例标识无效。".into());
    }
    for (idx, &b) in bytes.iter().enumerate() {
        let ok = if matches!(idx, 8 | 13 | 18 | 23) {
            b == b'-'
        } else {
            b.is_ascii_hexdigit()
        };
        if !ok {
            return Err("实例标识无效。".into());
        }
    }
    Ok(())
}

/// 严格校验标准 UUID 并统一归一化为 ASCII 全小写，确保内存映射键与大小写不敏感 NTFS 目录 1:1 同构。
pub fn normalize_uuid_id(id: &str) -> Result<String, String> {
    validate_uuid_id(id)?;
    Ok(id.to_ascii_lowercase())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn enforces_canonical_hyphen_positions_and_lowercases_hex() {
        assert!(validate_uuid_id(&"-".repeat(36)).is_err());
        assert!(validate_uuid_id("1111111-11111-4111-8111-111111111111").is_err());
        assert!(validate_uuid_id("11111111-1111-4111-8111-11111111111g").is_err());
        assert_eq!(
            normalize_uuid_id("AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE").unwrap(),
            "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"
        );
    }
}
