//! `unpacker-rs` 离线解包索引、流式哈希、防放大预算与 JSON 转义回归测试。

use crate::json::escape_json_str;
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
fn verifies_sha256_standard_and_padding_boundary_vectors() {
    assert_eq!(
        sha256_hex(b""),
        "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
    );
    assert_eq!(
        sha256_hex(b"abc"),
        "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    );
    // 55 字节：恰好单尾块极限（55 + 1 + 8 = 64）
    assert_eq!(
        sha256_hex(&[b'a'; 55]),
        "9f4390f8d30c2dd92ec9f095b65e2b9ae9b0a925a5258e241c9f1e910f734318"
    );
    // 56 字节：跨入双尾块首边界（NIST 标准向量）
    assert_eq!(
        sha256_hex(b"abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"),
        "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1"
    );
    // 64 字节：恰好完整单分组 + 纯填充尾块
    assert_eq!(
        sha256_hex(&[b'a'; 64]),
        "ffe054fe7ae0cb6dc65c3af9b61d5209f439851db43d0ba5997337df154668eb"
    );
    // 112 字节：跨分组双尾块（NIST 标准向量）
    assert_eq!(
        sha256_hex(
            b"abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu"
        ),
        "cf5b16a778af8380036ce59e7b0492370b249b11e8f07a51afac45037afee9d1"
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
fn rejects_non_nxpk_magic_and_oversized_index_table() {
    let bad = vec![0u8; 32];
    let err = parse_npk_index_bytes(&bad).expect_err("非法魔数应返回错误");
    assert!(err.contains("NXPK"));

    // 声明超过 64 MiB 索引表上限的条目数（3,000,000 * 28 > 64 MiB）
    let mut oversized = Vec::from(&b"NXPK"[..]);
    oversized.extend_from_slice(&3_000_000u32.to_le_bytes());
    oversized.extend_from_slice(&[0u8; 12]);
    oversized.extend_from_slice(&24u32.to_le_bytes());
    let table_err = parse_npk_index_bytes(&oversized).expect_err("超限索引表应立即拒绝");
    assert!(table_err.contains("64 MiB"));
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

#[test]
fn deduplicates_identical_ranges_and_caps_staggered_overlapping_dos() {
    let payload = vec![0x5au8; 4096];
    let entry_count = 4_000usize;
    let index_offset = (24 + payload.len()) as u32;
    let mut pkg = Vec::with_capacity(24 + payload.len() + entry_count * 28);
    pkg.extend_from_slice(b"NXPK");
    pkg.extend_from_slice(&(entry_count as u32).to_le_bytes());
    pkg.extend_from_slice(&[0u8; 12]);
    pkg.extend_from_slice(&index_offset.to_le_bytes());
    pkg.extend_from_slice(&payload);

    for i in 0..entry_count {
        let key_hash = (i as u32) + 1;
        // 前 2000 条完全相同区间命中缓存；后 2000 条错位 1 字节重叠触发总流量预算熔断。
        let (offset, size) = if i < 2_000 {
            (24u32, 4096u32)
        } else {
            let shift = ((i - 2_000) % 512) as u32;
            (24 + shift, 4096 - shift)
        };
        pkg.extend_from_slice(&key_hash.to_le_bytes());
        pkg.extend_from_slice(&offset.to_le_bytes());
        pkg.extend_from_slice(&size.to_le_bytes());
        pkg.extend_from_slice(&size.to_le_bytes());
        pkg.extend_from_slice(&0xdeadbeefu32.to_le_bytes());
        pkg.extend_from_slice(&0u32.to_le_bytes());
        pkg.extend_from_slice(&0u16.to_le_bytes());
        pkg.extend_from_slice(&0u16.to_le_bytes());
    }

    let mem_entries = parse_npk_index_bytes(&pkg).expect("重叠包应安全受控完成解析");
    assert_eq!(mem_entries.len(), entry_count);
    let expected_first = sha256_hex(&payload);
    assert_eq!(mem_entries[0].fingerprint, expected_first);
    assert_eq!(mem_entries[1_999].fingerprint, expected_first);
    assert!(
        mem_entries
            .iter()
            .skip(2_000)
            .any(|e| e.fingerprint.starts_with("meta:deadbeef:")),
        "超出 2x 文件体积预算的错位重叠条目应自动降级为元信息指纹"
    );

    let path = std::env::temp_dir().join(format!("zaiji-npk-dos-{}.npk", std::process::id()));
    std::fs::write(&path, &pkg).unwrap();
    let disk_entries = scan_package_file_readonly(&path).expect("磁盘只读扫描与内存语义一致");
    let _ = std::fs::remove_file(&path);
    assert_eq!(disk_entries, mem_entries);
}

#[test]
fn escapes_rfc8259_json_control_chars_and_windows_paths() {
    let raw = "路径\"C:\\Games\\阴阳师\\bad'file\"\n\r\t\x08\x0c\x00\x1b";
    let escaped = escape_json_str(raw);
    assert_eq!(
        escaped,
        r#"路径\"C:\\Games\\阴阳师\\bad'file\"\n\r\t\b\f\u0000\u001b"#
    );
}

#[test]
fn deduplicates_duplicate_key_hashes_last_wins_and_includes_compress_flag_in_meta() {
    let data = b"patched-payload";
    let idx_off = (24 + data.len()) as u32;
    let mut pkg = Vec::from(&b"NXPK"[..]);
    pkg.extend_from_slice(&2u32.to_le_bytes());
    pkg.extend_from_slice(&[0u8; 12]);
    pkg.extend_from_slice(&idx_off.to_le_bytes());
    pkg.extend_from_slice(data);
    for flag in [1u16, 2u16] {
        for word in [0x777u32, 24, 0, 128, 0xaabbccdd, 0] {
            pkg.extend_from_slice(&word.to_le_bytes());
        }
        pkg.extend_from_slice(&flag.to_le_bytes());
        pkg.extend_from_slice(&0u16.to_le_bytes());
    }
    let parsed = parse_npk_index_bytes(&pkg).expect("重复 key_hash 解析应成功去重");
    assert_eq!(parsed.len(), 1);
    assert_eq!(parsed[0].compress_flag, 2);
    assert_eq!(parsed[0].fingerprint, "meta:aabbccdd:0:128:2");
}
