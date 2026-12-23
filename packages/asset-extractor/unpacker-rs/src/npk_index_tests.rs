//! `unpacker-rs` 离线解包索引与哈希回归测试。

use crate::npk_index::{diff_index_entries, parse_npk_index_bytes, scan_package_file_readonly};
use crate::sha256::sha256_hex;

/// 构造最小合法 NXPK 测试包字节流。
fn build_mock_nxpk(payloads: &[(u32, &[u8])]) -> Vec<u8> {
    let mut buf = Vec::new();
    buf.extend_from_slice(b"NXPK");
    buf.extend_from_slice(&(payloads.len() as u32).to_le_bytes());
    buf.extend_from_slice(&0u32.to_le_bytes());
    buf.extend_from_slice(&0u32.to_le_bytes());
    buf.extend_from_slice(&0u32.to_le_bytes());

    let mut offsets = Vec::with_capacity(payloads.len());
    let data_start = 24usize;
    buf.extend_from_slice(&0u32.to_le_bytes());

    let mut cursor = data_start;
    for (_, data) in payloads {
        offsets.push(cursor as u32);
        buf.extend_from_slice(data);
        cursor += data.len();
    }

    let index_offset = buf.len() as u32;
    buf[20..24].copy_from_slice(&index_offset.to_le_bytes());

    for (idx, (key_hash, data)) in payloads.iter().enumerate() {
        buf.extend_from_slice(&key_hash.to_le_bytes());
        buf.extend_from_slice(&offsets[idx].to_le_bytes());
        buf.extend_from_slice(&(data.len() as u32).to_le_bytes());
        buf.extend_from_slice(&(data.len() as u32).to_le_bytes());
        buf.extend_from_slice(&0x12345678u32.to_le_bytes());
        buf.extend_from_slice(&0u32.to_le_bytes());
        buf.extend_from_slice(&0u16.to_le_bytes());
        buf.extend_from_slice(&0u16.to_le_bytes());
    }
    buf
}

#[test]
fn verifies_sha256_standard_vector() {
    assert_eq!(
        sha256_hex(b"abc"),
        "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    );
}

#[test]
fn parses_nxpk_and_computes_incremental_diff() {
    let v1_bytes = build_mock_nxpk(&[(1001, b"sprite-a-v1"), (1002, b"mesh-b-v1")]);
    let v2_bytes = build_mock_nxpk(&[
        (1001, b"sprite-a-v1"),
        (1002, b"mesh-b-v2-updated"),
        (1003, b"new-shiranui-tex"),
    ]);

    let v1 = parse_npk_index_bytes(&v1_bytes).expect("v1 NXPK 解析应成功");
    let v2 = parse_npk_index_bytes(&v2_bytes).expect("v2 NXPK 解析应成功");
    assert_eq!(v1.len(), 2);
    assert_eq!(v2.len(), 3);

    let report = diff_index_entries(&v1, &v2);
    assert_eq!(report.unchanged_count, 1);
    assert_eq!(report.changed, vec![1002]);
    assert_eq!(report.added, vec![1003]);
}

#[test]
fn rejects_non_nxpk_magic() {
    let bad = vec![0u8; 32];
    let err = parse_npk_index_bytes(&bad).expect_err("非法魔数应返回错误");
    assert!(err.contains("NXPK"));
}

#[test]
fn scans_package_file_via_seek_matching_in_memory_parse() {
    let raw = build_mock_nxpk(&[(2001, b"alpha-chunk"), (2002, b"beta-chunk-payload")]);
    let expected = parse_npk_index_bytes(&raw).unwrap();
    let path = std::env::temp_dir().join(format!("zaiji-npk-seek-{}.npk", std::process::id()));
    std::fs::write(&path, &raw).unwrap();
    let actual = scan_package_file_readonly(&path).unwrap();
    let _ = std::fs::remove_file(&path);
    assert_eq!(actual, expected);
}
