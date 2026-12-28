//! NeoX `.npk` / `.idx` 静态资源包只读索引解析与版本差集比对器。

use std::collections::{BTreeMap, HashMap};
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;

use crate::npk_path_guard::open_verified_regular_package;
use crate::sha256::sha256_hex;

/// NXPK 标准四字节文件头魔数。
pub const NXPK_MAGIC: &[u8; 4] = b"NXPK";
/// 静态包索引表最大允许字节数（64 MiB，约 239 万条索引）。
pub const MAX_INDEX_TABLE_BYTES: u64 = 64 * 1024 * 1024;
/// 单条压缩块允许直接计算内容哈希的最大体积（16 MiB）。
pub const MAX_ENTRY_HASH_BYTES: u64 = 16 * 1024 * 1024;
const MAX_TOTAL_HASH_HARD_CAP_BYTES: u64 = 4 * 1024 * 1024 * 1024;
const MAX_RANGE_CACHE_ENTRIES: usize = 250_000;
const INDEX_ENTRY_STRIDE: u64 = 28;

/// 单个静态包索引条目元数据。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NpkIndexEntry {
    pub key_hash: u32,
    pub offset: u32,
    pub compressed_size: u32,
    pub raw_size: u32,
    pub compress_flag: u16,
    pub fingerprint: String,
}

/// 两次版本快照之间的增量差集统计结果。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct IndexDiffReport {
    pub added: Vec<u32>,
    pub changed: Vec<u32>,
    pub unchanged_count: usize,
}

/// 按偏移安全读取固定长度小端字节切片。
fn read_le<const N: usize>(buf: &[u8], pos: usize) -> Result<[u8; N], String> {
    buf.get(pos..pos + N)
        .and_then(|b| b.try_into().ok())
        .ok_or_else(|| format!("索引越界：pos={pos}"))
}
fn read_u32_le(buf: &[u8], pos: usize) -> Result<u32, String> {
    read_le::<4>(buf, pos).map(u32::from_le_bytes)
}
fn read_u16_le(buf: &[u8], pos: usize) -> Result<u16, String> {
    read_le::<2>(buf, pos).map(u16::from_le_bytes)
}

/// 校验 24 字节 NXPK 头部并计算安全的 `(entry_count, index_offset, table_bytes)`。
fn parse_nxpk_header(header: &[u8], total_len: u64) -> Result<(usize, u64, u64), String> {
    if total_len < 24 || header.len() < 24 {
        return Err("文件长度不足 NXPK 最小头部 24 字节".to_string());
    }
    if &header[0..4] != NXPK_MAGIC {
        return Err("文件魔数不是 NXPK".to_string());
    }
    let entry_count = read_u32_le(header, 4)? as usize;
    let index_offset = u64::from(read_u32_le(header, 20)?);
    let table_bytes = (entry_count as u64)
        .checked_mul(INDEX_ENTRY_STRIDE)
        .ok_or_else(|| "索引表长度溢出".to_string())?;
    if table_bytes > MAX_INDEX_TABLE_BYTES {
        return Err("静态包索引表体积超出安全上限（64 MiB）".to_string());
    }
    let table_end = index_offset
        .checked_add(table_bytes)
        .ok_or_else(|| "索引表偏移溢出".to_string())?;
    if total_len < table_end {
        return Err("文件长度不足以容纳声明的索引表".to_string());
    }
    Ok((entry_count, index_offset, table_bytes))
}

/// 按区间去重缓存、累计读取预算与重复 `key_hash` 末条覆盖语义解析索引表。
fn parse_index_table_with_budget<F>(
    table: &[u8],
    entry_count: usize,
    total_len: u64,
    mut hash_slice: F,
) -> Result<Vec<NpkIndexEntry>, String>
where
    F: FnMut(u64, usize) -> Result<String, String>,
{
    let max_budget = total_len
        .saturating_mul(2)
        .min(MAX_TOTAL_HASH_HARD_CAP_BYTES);
    let (mut total_hashed, mut range_cache) = (0u64, HashMap::<(u32, u32), String>::new());
    let mut index_by_key: HashMap<u32, usize> = HashMap::with_capacity(entry_count);
    let mut entries = Vec::with_capacity(entry_count);
    for i in 0..entry_count {
        let base = i * 28;
        let (key_hash, offset) = (read_u32_le(table, base)?, read_u32_le(table, base + 4)?);
        let (compressed_size, raw_size) = (
            read_u32_le(table, base + 8)?,
            read_u32_le(table, base + 12)?,
        );
        let (expected_crc, compress_flag) = (
            read_u32_le(table, base + 16)?,
            read_u16_le(table, base + 24)?,
        );
        let size_u64 = u64::from(compressed_size);
        let in_bounds = compressed_size > 0
            && size_u64 <= MAX_ENTRY_HASH_BYTES
            && u64::from(offset) + size_u64 <= total_len;
        let meta_fp =
            || format!("meta:{expected_crc:08x}:{compressed_size}:{raw_size}:{compress_flag}");
        let next_hashed = total_hashed + size_u64;
        let fingerprint = if !in_bounds {
            meta_fp()
        } else if let Some(cached) = range_cache.get(&(offset, compressed_size)) {
            cached.clone()
        } else if next_hashed <= max_budget {
            let digest = hash_slice(u64::from(offset), compressed_size as usize)?;
            total_hashed = next_hashed;
            if range_cache.len() < MAX_RANGE_CACHE_ENTRIES {
                range_cache.insert((offset, compressed_size), digest.clone());
            }
            digest
        } else {
            meta_fp()
        };
        let entry = NpkIndexEntry {
            key_hash,
            offset,
            compressed_size,
            raw_size,
            compress_flag,
            fingerprint,
        };
        if let Some(&pos) = index_by_key.get(&key_hash) {
            entries[pos] = entry;
        } else {
            index_by_key.insert(key_hash, entries.len());
            entries.push(entry);
        }
    }
    Ok(entries)
}

/// 解析 NXPK 二进制头与索引表（纯内存只读切片，含 64 MiB 索引上限与重叠区间哈希预算保护）。
pub fn parse_npk_index_bytes(bytes: &[u8]) -> Result<Vec<NpkIndexEntry>, String> {
    let total_len = bytes.len() as u64;
    let (count, idx_off, tbl_len) =
        parse_nxpk_header(bytes.get(0..24).unwrap_or(bytes), total_len)?;
    let start = idx_off as usize;
    parse_index_table_with_budget(
        &bytes[start..start + tbl_len as usize],
        count,
        total_len,
        |o, n| Ok(sha256_hex(&bytes[o as usize..o as usize + n])),
    )
}

/// 比对旧版本快照与当前包索引，筛出新增与变更条目供增量解包。
pub fn diff_index_entries(
    previous: &[NpkIndexEntry],
    current: &[NpkIndexEntry],
) -> IndexDiffReport {
    let prev_map: BTreeMap<u32, &NpkIndexEntry> =
        previous.iter().map(|e| (e.key_hash, e)).collect();
    let (mut added, mut changed, mut unchanged_count) = (Vec::new(), Vec::new(), 0usize);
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

/// 以严格只读文件句柄按需 `Seek` 扫描本机普通静态包（拦截符号链接、目录联接、ADS 与设备节点），防 OOM 与重叠偏移放大。
pub fn scan_package_file_readonly(path: &Path) -> Result<Vec<NpkIndexEntry>, String> {
    let (mut file, file_len) = open_verified_regular_package(path)?;
    if file_len < 24 {
        return Err("文件长度不足 NXPK 最小头部 24 字节".to_string());
    }
    let err = |label: &'static str| move |e: std::io::Error| format!("{label}：{e}");
    let mut header = [0u8; 24];
    file.read_exact(&mut header)
        .map_err(err("读取静态包头部失败"))?;
    let (count, idx_off, tbl_len) = parse_nxpk_header(&header, file_len)?;
    file.seek(SeekFrom::Start(idx_off))
        .map_err(err("定位静态包索引表失败"))?;
    let mut table = vec![0u8; tbl_len as usize];
    file.read_exact(&mut table)
        .map_err(err("读取静态包索引表失败"))?;
    let mut scratch = Vec::new();
    parse_index_table_with_budget(&table, count, file_len, |offset, len| {
        file.seek(SeekFrom::Start(offset))
            .map_err(err("定位静态包条目失败"))?;
        scratch.resize(len, 0);
        file.read_exact(&mut scratch)
            .map_err(err("读取静态包条目失败"))?;
        Ok(sha256_hex(&scratch))
    })
}
