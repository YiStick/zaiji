//! `ZJDELTA1` 流式二进制差分补丁还原器：基于 zlib 指令流在有限内存内安全重建目标文件。

use flate2::read::ZlibDecoder;
use std::{
    fs::File,
    io::{BufReader, BufWriter, Read, Seek, SeekFrom, Write},
    path::Path,
};

/// 差分格式 8 字节魔数头。
pub(crate) const DELTA_MAGIC: &[u8; 8] = b"ZJDELTA1";
/// 单次差分还原允许的最大输出体积（350 MiB），防御恶意畸形补丁占满磁盘。
pub(crate) const MAX_PATCH_OUTPUT_BYTES: u64 = 350 * 1024 * 1024;
/// 单条 COPY / INSERT 指令允许的最大分片长度（64 MiB）。
const MAX_INSTRUCTION_LEN: u32 = 64 * 1024 * 1024;

const OP_EOF: u8 = 0x00;
const OP_COPY: u8 = 0x01;
const OP_INSERT: u8 = 0x02;

/// 读取精确长度的定长字节数组。
fn read_exact_array<const N: usize>(reader: &mut impl Read) -> Result<[u8; N], String> {
    let mut buf = [0_u8; N];
    reader
        .read_exact(&mut buf)
        .map_err(|e| format!("差分补丁数据提前截断或损坏：{e}"))?;
    Ok(buf)
}

/// 将指定字节数从 `reader` 流式搬运到 `writer`，避免整块读入内存。
fn stream_exact_bytes(
    reader: &mut impl Read,
    writer: &mut impl Write,
    mut remaining: u64,
    buffer: &mut [u8],
) -> Result<(), String> {
    while remaining > 0 {
        let want = (remaining as usize).min(buffer.len());
        reader
            .read_exact(&mut buffer[..want])
            .map_err(|e| format!("读取差分数据流失败：{e}"))?;
        writer
            .write_all(&buffer[..want])
            .map_err(|e| format!("写入差分目标文件失败：{e}"))?;
        remaining -= want as u64;
    }
    Ok(())
}

/// 对基准文件应用 `ZJDELTA1` 二进制差分补丁，将完整目标文件流式写入 `output_path`。
pub(crate) fn apply_zaiji_delta(
    base_path: &Path,
    patch_path: &Path,
    output_path: &Path,
) -> Result<u64, String> {
    let mut base_file = File::open(base_path).map_err(|e| format!("无法打开差分基准文件：{e}"))?;
    let base_len = base_file
        .metadata()
        .map_err(|e| format!("无法读取基准文件大小：{e}"))?
        .len();
    let patch_file = File::open(patch_path).map_err(|e| format!("无法打开差分补丁文件：{e}"))?;
    let mut patch_reader = BufReader::with_capacity(64 * 1024, patch_file);

    let magic = read_exact_array::<8>(&mut patch_reader)?;
    if &magic != DELTA_MAGIC {
        return Err("差分补丁文件头魔数无效（非 ZJDELTA1 格式）。".into());
    }
    let expected_target_size = u64::from_le_bytes(read_exact_array::<8>(&mut patch_reader)?);
    if expected_target_size > MAX_PATCH_OUTPUT_BYTES {
        return Err("差分目标文件声明体积超出安全上限。".into());
    }

    let out_file = File::create(output_path).map_err(|e| format!("无法创建差分输出文件：{e}"))?;
    let mut writer = BufWriter::with_capacity(64 * 1024, out_file);
    let mut decoder = ZlibDecoder::new(patch_reader);
    let mut written = 0_u64;
    let mut buffer = [0_u8; 64 * 1024];

    loop {
        let op = read_exact_array::<1>(&mut decoder)?[0];
        match op {
            OP_EOF => break,
            OP_COPY => {
                let offset = u64::from_le_bytes(read_exact_array::<8>(&mut decoder)?);
                let len = u32::from_le_bytes(read_exact_array::<4>(&mut decoder)?);
                if len > MAX_INSTRUCTION_LEN {
                    return Err("差分 COPY 指令长度超出限制。".into());
                }
                let end = offset
                    .checked_add(u64::from(len))
                    .ok_or("差分 COPY 偏移溢出。")?;
                if end > base_len {
                    return Err("差分 COPY 偏移越出基准文件范围。".into());
                }
                written = written
                    .checked_add(u64::from(len))
                    .ok_or("差分输出长度溢出。")?;
                if written > expected_target_size {
                    return Err("差分输出实际字节数超过声明目标体积。".into());
                }
                base_file
                    .seek(SeekFrom::Start(offset))
                    .map_err(|e| format!("定位基准文件偏移失败：{e}"))?;
                stream_exact_bytes(&mut base_file, &mut writer, u64::from(len), &mut buffer)?;
            }
            OP_INSERT => {
                let len = u32::from_le_bytes(read_exact_array::<4>(&mut decoder)?);
                if len > MAX_INSTRUCTION_LEN {
                    return Err("差分 INSERT 指令长度超出限制。".into());
                }
                written = written
                    .checked_add(u64::from(len))
                    .ok_or("差分输出长度溢出。")?;
                if written > expected_target_size {
                    return Err("差分输出实际字节数超过声明目标体积。".into());
                }
                stream_exact_bytes(&mut decoder, &mut writer, u64::from(len), &mut buffer)?;
            }
            unknown => return Err(format!("差分补丁包含未知操作码：0x{unknown:02x}")),
        }
    }

    if written != expected_target_size {
        return Err(format!(
            "差分输出长度不匹配（期望 {expected_target_size} 字节，实际 {written} 字节）。"
        ));
    }
    writer
        .flush()
        .map_err(|e| format!("刷新差分输出文件失败：{e}"))?;
    Ok(written)
}
