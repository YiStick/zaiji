//! NeoX `.npk` / `.idx` 静态资源包只读索引解析与版本差集比对器。

use std::collections::BTreeMap;
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;

use crate::sha256::sha256_hex;

/// NXPK 标准四字节文件头魔数。
pub const NXPK_MAGIC: &[u8; 4] = b"NXPK";

/// 单个静态包索引条目元数据。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NpkIndexEntry {
    /// 游戏资源签名键哈希。
    pub key_hash: u32,
    /// 包内字节偏移量。
    pub offset: u32,
    /// 压缩后字节长度。
    pub compressed_size: u32,
    /// 解压后原始字节长度。
    pub raw_size: u32,
    /// 压缩算法标记（0=无压缩，1=Zlib，2=LZ4，3=Zstd）。
    pub compress_flag: u16,
    /// 数据块内容或元信息指纹。
    pub fingerprint: String,
}

/// 两次版本快照之间的增量差集统计结果。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct IndexDiffReport {
    /// 新增条目键列表。
    pub added: Vec<u32>,
    /// 偏移或指纹发生变化的条目键列表。
    pub changed: Vec<u32>,
    /// 未变化可直接跳过的条目计数。
    pub unchanged_count: usize,
}

fn read_u32_le(buf: &[u8], pos: usize) -> Result<u32, String> {
    let slice = buf
        .get(pos..pos + 4)
        .ok_or_else(|| format!("索引越界：pos={pos}"))?;
    Ok(u32::from_le_bytes([slice[0], slice[1], slice[2], slice[3]]))
}

fn read_u16_le(buf: &[u8], pos: usize) -> Result<u16, String> {
    let slice = buf
        .get(pos..pos + 2)
        .ok_or_else(|| format!("索引越界：pos={pos}"))?;
    Ok(u16::from_le_bytes([slice[0], slice[1]]))
}

/// 解析 NXPK 二进制头与索引表（纯内存只读切片，单条 28 字节紧凑索引）。
pub fn parse_npk_index_bytes(bytes: &[u8]) -> Result<Vec<NpkIndexEntry>, String> {
    if bytes.len() < 24 {
        return Err("文件长度不足 NXPK 最小头部 24 字节".to_string());
    }
    if &bytes[0..4] != NXPK_MAGIC {
        return Err("文件魔数不是 NXPK".to_string());
    }
    let entry_count = read_u32_le(bytes, 4)? as usize;
    let index_offset = read_u32_le(bytes, 20)? as usize;
    let stride = 28usize;
    let needed = index_offset
        .checked_add(entry_count.saturating_mul(stride))
        .ok_or_else(|| "索引表长度溢出".to_string())?;
    if bytes.len() < needed {
        return Err("文件长度不足以容纳声明的索引表".to_string());
    }

    let mut entries = Vec::with_capacity(entry_count);
    for i in 0..entry_count {
        let base = index_offset + i * stride;
        let key_hash = read_u32_le(bytes, base)?;
        let offset = read_u32_le(bytes, base + 4)?;
        let compressed_size = read_u32_le(bytes, base + 8)?;
        let raw_size = read_u32_le(bytes, base + 12)?;
        let expected_crc = read_u32_le(bytes, base + 16)?;
        let compress_flag = read_u16_le(bytes, base + 24)?;

        let end = (offset as usize).saturating_add(compressed_size as usize);
        let fingerprint = if end <= bytes.len() && compressed_size > 0 {
            sha256_hex(&bytes[offset as usize..end])
        } else {
            format!("meta:{expected_crc:08x}:{compressed_size}:{raw_size}")
        };

        entries.push(NpkIndexEntry {
            key_hash,
            offset,
            compressed_size,
            raw_size,
            compress_flag,
            fingerprint,
        });
    }
    Ok(entries)
}

/// 比对旧版本快照与当前包索引，筛出新增与变更条目供增量解包。
pub fn diff_index_entries(
    previous: &[NpkIndexEntry],
    current: &[NpkIndexEntry],
) -> IndexDiffReport {
    let prev_map: BTreeMap<u32, &NpkIndexEntry> =
        previous.iter().map(|e| (e.key_hash, e)).collect();
    let mut added = Vec::new();
    let mut changed = Vec::new();
    let mut unchanged_count = 0usize;

    for item in current {
        match prev_map.get(&item.key_hash) {
            None => added.push(item.key_hash),
            Some(old) if old.fingerprint != item.fingerprint || old.raw_size != item.raw_size => {
                changed.push(item.key_hash);
            }
            Some(_) => unchanged_count += 1,
        }
    }
    IndexDiffReport {
        added,
        changed,
        unchanged_count,
    }
}

/// 静态包索引表安全上限（64 MiB）与单条条目内容哈希读取上限（16 MiB），按需 Seek 扫描支持超大 `.npk` 且防 OOM。
const MAX_INDEX_TABLE_BYTES: u64 = 64 * 1024 * 1024;
const MAX_ENTRY_HASH_BYTES: u64 = 16 * 1024 * 1024;

/// 以严格只读文件句柄按需 `Seek` 扫描本机静态包头部、索引表与条目指纹，避免整包读入内存导致 OOM。
pub fn scan_package_file_readonly(path: &Path) -> Result<Vec<NpkIndexEntry>, String> {
    let mut file = File::open(path).map_err(|err| format!("只读打开静态包失败：{err}"))?;
    let file_len = file
        .metadata()
        .map_err(|err| format!("读取静态包元信息失败：{err}"))?
        .len();
    if file_len < 24 {
        return Err("文件长度不足 NXPK 最小头部 24 字节".to_string());
    }
    let mut header = [0u8; 24];
    file.read_exact(&mut header)
        .map_err(|err| format!("读取静态包头部失败：{err}"))?;
    if &header[0..4] != NXPK_MAGIC {
        return Err("文件魔数不是 NXPK".to_string());
    }
    let entry_count = read_u32_le(&header, 4)? as usize;
    let index_offset = read_u32_le(&header, 20)? as u64;
    let stride = 28u64;
    let table_bytes = (entry_count as u64)
        .checked_mul(stride)
        .ok_or_else(|| "索引表长度溢出".to_string())?;
    if table_bytes > MAX_INDEX_TABLE_BYTES {
        return Err("静态包索引表体积超出安全上限（64 MiB）".to_string());
    }
    let table_end = index_offset
        .checked_add(table_bytes)
        .ok_or_else(|| "索引表偏移溢出".to_string())?;
    if file_len < table_end {
        return Err("文件长度不足以容纳声明的索引表".to_string());
    }
    file.seek(SeekFrom::Start(index_offset))
        .map_err(|err| format!("定位静态包索引表失败：{err}"))?;
    let mut table = vec![0u8; table_bytes as usize];
    file.read_exact(&mut table)
        .map_err(|err| format!("读取静态包索引表失败：{err}"))?;

    let mut entries = Vec::with_capacity(entry_count);
    let mut scratch = Vec::new();
    for i in 0..entry_count {
        let base = i * 28;
        let key_hash = read_u32_le(&table, base)?;
        let offset = read_u32_le(&table, base + 4)?;
        let compressed_size = read_u32_le(&table, base + 8)?;
        let raw_size = read_u32_le(&table, base + 12)?;
        let expected_crc = read_u32_le(&table, base + 16)?;
        let compress_flag = read_u16_le(&table, base + 24)?;
        let end = (offset as u64).saturating_add(compressed_size as u64);
        let fingerprint = if compressed_size > 0
            && (compressed_size as u64) <= MAX_ENTRY_HASH_BYTES
            && end <= file_len
        {
            file.seek(SeekFrom::Start(offset as u64))
                .map_err(|err| format!("定位静态包条目失败：{err}"))?;
            scratch.resize(compressed_size as usize, 0);
            file.read_exact(&mut scratch)
                .map_err(|err| format!("读取静态包条目失败：{err}"))?;
            sha256_hex(&scratch)
        } else {
            format!("meta:{expected_crc:08x}:{compressed_size}:{raw_size}")
        };
        entries.push(NpkIndexEntry {
            key_hash,
            offset,
            compressed_size,
            raw_size,
            compress_flag,
            fingerprint,
        });
    }
    Ok(entries)
}
