/**
 * @file 纯 TypeScript 同步 RFC 1950/1951 LZ77 + 固定哈夫曼压缩引擎，兼容标准 zlib 与游戏 `#TA#` 长码。
 */
import { DIST_BASE, DIST_EXTRA, LEN_BASE, LEN_EXTRA, adler32 } from './zlib-tables';

/** 比特流写入状态。 */
interface BitWriter {
  /** 已完成的输出字节、低位比特缓存与已写入比特数。 */
  readonly out: number[];
  bitBuf: number;
  bitLen: number;
}

/** 按低位优先写入指定比特数。@param writer 写入器。@param value 待写数值。@param count 比特数。 */
function writeBits(writer: BitWriter, value: number, count: number): void {
  writer.bitBuf |= value << writer.bitLen;
  writer.bitLen += count;
  while (writer.bitLen >= 8) {
    writer.out.push(writer.bitBuf & 0xff);
    writer.bitBuf >>>= 8;
    writer.bitLen -= 8;
  }
}

/** 按高位优先反转比特后写入。@param writer 写入器。@param code 码字。@param count 码长。 */
function writeReversedBits(writer: BitWriter, code: number, count: number): void {
  let rev = 0;
  for (let i = 0; i < count; i++) rev = (rev << 1) | ((code >>> i) & 1);
  writeBits(writer, rev, count);
}

/** 写入固定哈夫曼字面或长度符号（0~285）。@param writer 写入器。@param sym 符号编号。 */
function writeFixedLitLen(writer: BitWriter, sym: number): void {
  if (sym <= 143) writeReversedBits(writer, 0x30 + sym, 8);
  else if (sym <= 255) writeReversedBits(writer, 0x190 + (sym - 144), 9);
  else if (sym <= 279) writeReversedBits(writer, sym - 256, 7);
  else writeReversedBits(writer, 0xc0 + (sym - 280), 8);
}

/** 查找匹配长度对应的符号索引。@param length 匹配长度（3~258）。@returns 长度表索引。 */
function findLengthIndex(length: number): number {
  for (let i = LEN_BASE.length - 1; i >= 0; i--) {
    if (length >= LEN_BASE[i]) return i;
  }
  return 0;
}

/** 查找匹配距离对应的符号索引。@param distance 匹配距离（1~32768）。@returns 距离表索引。 */
function findDistanceIndex(distance: number): number {
  for (let i = DIST_BASE.length - 1; i >= 0; i--) {
    if (distance >= DIST_BASE[i]) return i;
  }
  return 0;
}

/** 在滑动窗口内寻找当前位置的最长 LZ77 匹配。@param data 原字节。@param pos 当前位置。@param head 哈希链表头。@param prev 哈希前驱。@returns 匹配长度与距离。 */
function findLongestMatch(
  data: Uint8Array,
  pos: number,
  head: Int32Array,
  prev: Int32Array,
): { readonly len: number; readonly dist: number } {
  const maxLen = Math.min(258, data.length - pos);
  if (maxLen < 3) return { len: 0, dist: 0 };
  const hash = ((data[pos] << 10) ^ (data[pos + 1] << 5) ^ data[pos + 2]) & 0x7fff;
  let candidate = head[hash];
  let bestLen = 2;
  let bestDist = 0;
  let steps = 32;
  while (candidate >= 0 && steps-- > 0) {
    const dist = pos - candidate;
    if (dist > 32768) break;
    let len = 0;
    while (len < maxLen && data[candidate + len] === data[pos + len]) len++;
    if (len > bestLen) {
      bestLen = len;
      bestDist = dist;
      if (bestLen === maxLen) break;
    }
    candidate = prev[candidate];
  }
  return bestLen >= 3 ? { len: bestLen, dist: bestDist } : { len: 0, dist: 0 };
}

/** 将位置写入 3 字节滚动哈希表。@param data 原字节。@param pos 位置。@param head 哈希头表。@param prev 前驱链。 */
function insertHash(data: Uint8Array, pos: number, head: Int32Array, prev: Int32Array): void {
  if (pos + 2 >= data.length) return;
  const hash = ((data[pos] << 10) ^ (data[pos + 1] << 5) ^ data[pos + 2]) & 0x7fff;
  prev[pos] = head[hash];
  head[hash] = pos;
}

/** 执行 RFC 1951 原始 deflate 压缩。@param input 明文字节。@returns 原始 deflate 压缩字节。 */
export function deflateRaw(input: Uint8Array): Uint8Array {
  const writer: BitWriter = { out: [], bitBuf: 0, bitLen: 0 };
  const head = new Int32Array(32768).fill(-1);
  const prev = new Int32Array(input.length).fill(-1);
  writeBits(writer, 1, 1);
  writeBits(writer, 1, 2);
  let pos = 0;
  while (pos < input.length) {
    const match = findLongestMatch(input, pos, head, prev);
    if (match.len >= 3) {
      const lenIdx = findLengthIndex(match.len);
      writeFixedLitLen(writer, 257 + lenIdx);
      if (LEN_EXTRA[lenIdx] > 0) writeBits(writer, match.len - LEN_BASE[lenIdx], LEN_EXTRA[lenIdx]);
      const distIdx = findDistanceIndex(match.dist);
      writeReversedBits(writer, distIdx, 5);
      if (DIST_EXTRA[distIdx] > 0) {
        writeBits(writer, match.dist - DIST_BASE[distIdx], DIST_EXTRA[distIdx]);
      }
      for (let i = 0; i < match.len; i++) insertHash(input, pos + i, head, prev);
      pos += match.len;
    } else {
      writeFixedLitLen(writer, input[pos]);
      insertHash(input, pos, head, prev);
      pos++;
    }
  }
  writeFixedLitLen(writer, 256);
  if (writer.bitLen > 0) writer.out.push(writer.bitBuf & 0xff);
  return new Uint8Array(writer.out);
}

/** 执行 RFC 1950 zlib 压缩（含 0x78 0x9c 标准头与大端 Adler-32 尾）。@param input 明文字节。@returns zlib 压缩字节。 */
export function deflateZlib(input: Uint8Array): Uint8Array {
  const body = deflateRaw(input);
  const checksum = adler32(input);
  const out = new Uint8Array(2 + body.length + 4);
  out[0] = 0x78;
  out[1] = 0x9c;
  out.set(body, 2);
  const tail = 2 + body.length;
  out[tail] = (checksum >>> 24) & 0xff;
  out[tail + 1] = (checksum >>> 16) & 0xff;
  out[tail + 2] = (checksum >>> 8) & 0xff;
  out[tail + 3] = checksum & 0xff;
  return out;
}
