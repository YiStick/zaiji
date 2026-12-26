/** @file `ZJDELTA1` 内容切块（Gear Hash CDC）二进制差分编解码器，与 Rust `updater::delta` 字节级边界兼容。 */
import { createHash } from 'node:crypto';
import { deflateSync, inflateSync } from 'node:zlib';

/** 8 字节差分文件魔数头。 */
export const ZAIJI_DELTA_MAGIC = Buffer.from('ZJDELTA1', 'ascii');
const OP_EOF = 0x00;
const OP_COPY = 0x01;
const OP_INSERT = 0x02;
/** 单条 COPY 指令合并上限（32 MiB），严守 Rust 还原器 64 MiB 单指令安全上限。 */
export const MAX_COPY_RUN_BYTES = 32 * 1024 * 1024;
/** 与 Rust `updater::delta` 对齐的单指令最大长度（64 MiB）与单文件还原最大体积（350 MiB）。 */
const MAX_INSTRUCTION_BYTES = 64 * 1024 * 1024;
const MAX_PATCH_OUTPUT_BYTES = 350 * 1024 * 1024;
const MAX_DECOMPRESSED_STREAM_BYTES = MAX_PATCH_OUTPUT_BYTES + 16 * 1024 * 1024;

/** CDC 切块参数（最小 4 KiB、平均 16 KiB、最大 64 KiB），兼顾内嵌资源偏移匹配率与索引开销。 */
const MIN_CHUNK = 4 * 1024;
const MAX_CHUNK = 64 * 1024;
const MASK_AVG_16K = 0x3fff;

/** 确定性 256 项 Gear 哈希查找表（由 SHA-256 派生，零外部依赖、跨平台一致）。 */
const GEAR_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    const digest = createHash('sha256').update(`zaiji-gear-${i}`).digest();
    table[i] = digest.readUInt32LE(0);
  }
  return table;
})();

/** 切块边界结构。 */
interface ChunkSlice {
  readonly offset: number;
  readonly length: number;
  readonly digest: string;
}

/** 切分输入字节流为内容定界块，避免插入/删除导致的全局偏移失效。 */
function chunkBuffer(buf: Buffer): ChunkSlice[] {
  const chunks: ChunkSlice[] = [];
  let start = 0;
  while (start < buf.length) {
    const remaining = buf.length - start;
    if (remaining <= MIN_CHUNK) {
      const digest = createHash('sha256').update(buf.subarray(start)).digest('hex');
      chunks.push({ offset: start, length: remaining, digest });
      break;
    }
    const maxEnd = Math.min(buf.length, start + MAX_CHUNK);
    let pos = start + MIN_CHUNK;
    let fp = 0;
    while (pos < maxEnd) {
      fp = ((fp << 1) + GEAR_TABLE[buf[pos]!]!) >>> 0;
      pos += 1;
      if ((fp & MASK_AVG_16K) === 0) break;
    }
    const length = pos - start;
    const digest = createHash('sha256')
      .update(buf.subarray(start, start + length))
      .digest('hex');
    chunks.push({ offset: start, length, digest });
    start = pos;
  }
  return chunks;
}

/** 单条压缩前差分指令。 */
type DeltaOp =
  | { readonly kind: 'copy'; offset: number; length: number }
  | { readonly kind: 'insert'; readonly data: Buffer };

/**
 * 对比基准字节与目标字节，生成与 Rust `apply_zaiji_delta` 完全兼容的 `ZJDELTA1` 差分补丁。
 * @param base 历史基准文件字节。
 * @param target 新版目标文件字节。
 * @returns `ZJDELTA1` 二进制补丁缓冲区。
 */
export function encodeZaijiDelta(base: Buffer, target: Buffer): Buffer {
  const baseIndex = new Map<string, ChunkSlice[]>();
  for (const chunk of chunkBuffer(base)) {
    const list = baseIndex.get(chunk.digest);
    if (list) list.push(chunk);
    else baseIndex.set(chunk.digest, [chunk]);
  }

  const ops: DeltaOp[] = [];
  for (const chunk of chunkBuffer(target)) {
    const candidates = baseIndex.get(chunk.digest);
    const targetSlice = target.subarray(chunk.offset, chunk.offset + chunk.length);
    const matched = candidates?.find(
      (c) =>
        c.length === chunk.length &&
        base.subarray(c.offset, c.offset + c.length).equals(targetSlice),
    );
    if (matched) {
      const prev = ops.at(-1);
      if (
        prev &&
        prev.kind === 'copy' &&
        prev.offset + prev.length === matched.offset &&
        prev.length + matched.length <= MAX_COPY_RUN_BYTES
      ) {
        prev.length += matched.length;
      } else {
        ops.push({ kind: 'copy', offset: matched.offset, length: matched.length });
      }
    } else {
      ops.push({ kind: 'insert', data: targetSlice });
    }
  }

  const streamParts: Buffer[] = [];
  for (const op of ops) {
    if (op.kind === 'copy') {
      const rec = Buffer.allocUnsafe(13);
      rec.writeUInt8(OP_COPY, 0);
      rec.writeBigUInt64LE(BigInt(op.offset), 1);
      rec.writeUInt32LE(op.length, 9);
      streamParts.push(rec);
    } else {
      const hdr = Buffer.allocUnsafe(5);
      hdr.writeUInt8(OP_INSERT, 0);
      hdr.writeUInt32LE(op.data.length, 1);
      streamParts.push(hdr, op.data);
    }
  }
  streamParts.push(Buffer.from([OP_EOF]));

  const compressed = deflateSync(Buffer.concat(streamParts), { level: 6 });
  const header = Buffer.allocUnsafe(16);
  ZAIJI_DELTA_MAGIC.copy(header, 0);
  header.writeBigUInt64LE(BigInt(target.length), 8);
  return Buffer.concat([header, compressed]);
}

/**
 * 在 Node 侧严格按边界核验还原 `ZJDELTA1` 补丁，防解压炸弹与越界静默补零。
 * @param base 历史基准文件字节。
 * @param patch `ZJDELTA1` 补丁缓冲区。
 * @returns 还原后的目标文件完整字节。
 */
export function decodeZaijiDelta(base: Buffer, patch: Buffer): Buffer {
  if (patch.length < 16 || !patch.subarray(0, 8).equals(ZAIJI_DELTA_MAGIC)) {
    throw new Error('差分补丁头部不是有效的 ZJDELTA1 魔数。');
  }
  const rawExpected = patch.readBigUInt64LE(8);
  if (rawExpected > BigInt(MAX_PATCH_OUTPUT_BYTES)) {
    throw new Error(
      `差分目标体积超出安全上限（${rawExpected.toString()} > ${MAX_PATCH_OUTPUT_BYTES}）。`,
    );
  }
  const expectedSize = Number(rawExpected);
  const raw = inflateSync(patch.subarray(16), { maxOutputLength: MAX_DECOMPRESSED_STREAM_BYTES });
  const chunks: Buffer[] = [];
  let cursor = 0;
  let written = 0;
  let sawEof = false;

  while (cursor < raw.length) {
    const op = raw.readUInt8(cursor++);
    if (op === OP_EOF) {
      sawEof = true;
      break;
    }
    if (op === OP_COPY) {
      if (cursor + 12 > raw.length) throw new Error('COPY 指令头部截断。');
      const rawOffset = raw.readBigUInt64LE(cursor);
      const len = raw.readUInt32LE(cursor + 8);
      cursor += 12;
      if (rawOffset > BigInt(Number.MAX_SAFE_INTEGER)) {
        throw new Error('COPY 偏移超出安全整数范围。');
      }
      const offset = Number(rawOffset);
      if (len > MAX_INSTRUCTION_BYTES) throw new Error('COPY 指令长度超出 64 MiB 上限。');
      if (offset + len > base.length) throw new Error('COPY 偏移超出基准文件长度。');
      if (written + len > expectedSize) throw new Error('COPY 输出超出声明的目标总长度。');
      chunks.push(base.subarray(offset, offset + len));
      written += len;
    } else if (op === OP_INSERT) {
      if (cursor + 4 > raw.length) throw new Error('INSERT 指令头部截断。');
      const len = raw.readUInt32LE(cursor);
      cursor += 4;
      if (len > MAX_INSTRUCTION_BYTES) throw new Error('INSERT 指令长度超出 64 MiB 上限。');
      if (cursor + len > raw.length) throw new Error('INSERT 数据负载截断。');
      if (written + len > expectedSize) throw new Error('INSERT 输出超出声明的目标总长度。');
      chunks.push(raw.subarray(cursor, cursor + len));
      cursor += len;
      written += len;
    } else {
      throw new Error(`未知差分操作码：0x${op.toString(16)}`);
    }
  }
  if (!sawEof) {
    throw new Error('差分指令流缺少 OP_EOF 结束标记（补丁截断）。');
  }
  if (written !== expectedSize) {
    throw new Error(`差分输出字节数不符（期望 ${expectedSize}，实际 ${written}）。`);
  }
  return Buffer.concat(chunks, written);
}
