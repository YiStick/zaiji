/**
 * @file 纯 TypeScript 同步 RFC 1950/1951 zlib 与 raw-deflate 解压引擎，零外部依赖。
 */
import {
  CODE_LENGTH_ORDER,
  DIST_BASE,
  DIST_EXTRA,
  LEN_BASE,
  LEN_EXTRA,
  adler32,
} from './zlib-tables';

export { adler32 };

/** 解压输出上限（1 MB），防止畸形载荷引发内存膨胀。 */
const MAX_INFLATE_BYTES = 1_048_576;

/** 规范哈夫曼解码树（基于 Mark Adler 规范计数法）。 */
interface HuffmanTree {
  /** 各码长对应的码字数量与按码长升序排列的符号表。 */
  readonly counts: Uint16Array;
  readonly symbols: Uint16Array;
}

/** 比特流读取状态。 */
interface BitReader {
  /** 原始字节、当前字节游标、低位比特缓存及有效比特数。 */
  readonly data: Uint8Array;
  pos: number;
  bitBuf: number;
  bitLen: number;
}

/** 从比特流按低位优先读取 n 比特。@param reader 读取器。@param count 比特数。@returns 读取值。 */
function readBits(reader: BitReader, count: number): number {
  while (reader.bitLen < count) {
    if (reader.pos >= reader.data.length) throw new Error('压缩流意外提前结束');
    reader.bitBuf |= reader.data[reader.pos++] << reader.bitLen;
    reader.bitLen += 8;
  }
  const value = reader.bitBuf & ((1 << count) - 1);
  reader.bitBuf >>>= count;
  reader.bitLen -= count;
  return value;
}

/** 构建规范哈夫曼解码树。@param lengths 每个符号的码长数组。@returns 解码树。 */
function buildHuffmanTree(lengths: readonly number[]): HuffmanTree {
  const counts = new Uint16Array(16);
  for (let i = 0; i < lengths.length; i++) {
    if (lengths[i] > 15) throw new Error('哈夫曼码长超出 RFC 1951 限制');
    counts[lengths[i]]++;
  }
  counts[0] = 0;
  const offsets = new Uint16Array(16);
  for (let len = 1; len < 15; len++) offsets[len + 1] = offsets[len] + counts[len];
  const symbols = new Uint16Array(lengths.length);
  for (let sym = 0; sym < lengths.length; sym++) {
    const len = lengths[sym];
    if (len !== 0) symbols[offsets[len]++] = sym;
  }
  return { counts, symbols };
}

/** 从比特流解码单个哈夫曼符号。@param reader 读取器。@param tree 解码树。@returns 符号值。 */
function decodeSymbol(reader: BitReader, tree: HuffmanTree): number {
  let code = 0;
  let first = 0;
  let index = 0;
  for (let len = 1; len <= 15; len++) {
    code |= readBits(reader, 1);
    const count = tree.counts[len];
    if (code - count < first) return tree.symbols[index + (code - first)];
    index += count;
    first = (first + count) << 1;
    code <<= 1;
  }
  throw new Error('无效的哈夫曼码字');
}

/** 构造 RFC 1951 固定哈夫曼树对。@returns 固定解码树对。 */
function buildFixedTrees(): { readonly litLen: HuffmanTree; readonly dist: HuffmanTree } {
  const litLengths = new Array<number>(288);
  for (let i = 0; i <= 143; i++) litLengths[i] = 8;
  for (let i = 144; i <= 255; i++) litLengths[i] = 9;
  for (let i = 256; i <= 279; i++) litLengths[i] = 7;
  for (let i = 280; i <= 287; i++) litLengths[i] = 8;
  return {
    litLen: buildHuffmanTree(litLengths),
    dist: buildHuffmanTree(new Array<number>(32).fill(5)),
  };
}

/** 固定哈夫曼树缓存，避免重复构造。 */
const FIXED_TREES = buildFixedTrees();

/** 解析动态哈夫曼块头部并构建解码树。@param reader 读取器。@returns 动态树对。 */
function readDynamicTrees(reader: BitReader): {
  readonly litLen: HuffmanTree;
  readonly dist: HuffmanTree;
} {
  const hlit = readBits(reader, 5) + 257;
  const hdist = readBits(reader, 5) + 1;
  const hclen = readBits(reader, 4) + 4;
  const codeLenLengths = new Array<number>(19).fill(0);
  for (let i = 0; i < hclen; i++) codeLenLengths[CODE_LENGTH_ORDER[i]] = readBits(reader, 3);
  const codeLenTree = buildHuffmanTree(codeLenLengths);
  const allLengths: number[] = [];
  while (allLengths.length < hlit + hdist) {
    const sym = decodeSymbol(reader, codeLenTree);
    if (sym < 16) {
      allLengths.push(sym);
    } else if (sym === 16) {
      if (allLengths.length === 0) throw new Error('动态哈夫曼重复码缺少前序码长');
      const repeat = readBits(reader, 2) + 3;
      const prev = allLengths[allLengths.length - 1];
      for (let r = 0; r < repeat; r++) allLengths.push(prev);
    } else {
      const repeat = sym === 17 ? readBits(reader, 3) + 3 : readBits(reader, 7) + 11;
      for (let r = 0; r < repeat; r++) allLengths.push(0);
    }
  }
  return {
    litLen: buildHuffmanTree(allLengths.slice(0, hlit)),
    dist: buildHuffmanTree(allLengths.slice(hlit, hlit + hdist)),
  };
}

/** 解码单个哈夫曼压缩块内容并写入输出数组。@param reader 读取器。@param litLen 字面长度树。@param dist 距离树。@param out 输出缓冲。 */
function decodeHuffmanBlock(
  reader: BitReader,
  litLen: HuffmanTree,
  dist: HuffmanTree,
  out: number[],
): void {
  while (true) {
    const sym = decodeSymbol(reader, litLen);
    if (sym < 256) {
      out.push(sym);
    } else if (sym === 256) {
      return;
    } else {
      const lenIdx = sym - 257;
      if (lenIdx >= LEN_BASE.length) throw new Error('无效的压缩长度符号');
      const length = LEN_BASE[lenIdx] + readBits(reader, LEN_EXTRA[lenIdx]);
      const distSym = decodeSymbol(reader, dist);
      if (distSym >= DIST_BASE.length) throw new Error('无效的压缩距离符号');
      const distance = DIST_BASE[distSym] + readBits(reader, DIST_EXTRA[distSym]);
      if (distance > out.length) throw new Error('压缩回溯距离越界');
      for (let i = 0; i < length; i++) out.push(out[out.length - distance]);
    }
    if (out.length > MAX_INFLATE_BYTES) throw new Error('解压数据超过安全体积限制');
  }
}

/** 解压 RFC 1951 原始 deflate 数据。@param input 原始 deflate 字节。@returns 解压后的明文字节。 */
export function inflateRaw(input: Uint8Array): Uint8Array {
  const reader: BitReader = { data: input, pos: 0, bitBuf: 0, bitLen: 0 };
  const out: number[] = [];
  let isFinal = 0;
  while (isFinal === 0) {
    isFinal = readBits(reader, 1);
    const blockType = readBits(reader, 2);
    if (blockType === 0) {
      reader.bitBuf = 0;
      reader.bitLen = 0;
      if (reader.pos + 4 > reader.data.length) throw new Error('非压缩块长度头不完整');
      const len = reader.data[reader.pos] | (reader.data[reader.pos + 1] << 8);
      const nlen = reader.data[reader.pos + 2] | (reader.data[reader.pos + 3] << 8);
      reader.pos += 4;
      if ((len ^ 0xffff) !== nlen || reader.pos + len > reader.data.length) {
        throw new Error('非压缩块校验失败');
      }
      if (out.length + len > MAX_INFLATE_BYTES) throw new Error('解压数据超过安全体积限制');
      for (let i = 0; i < len; i++) out.push(reader.data[reader.pos++]);
    } else if (blockType === 1) {
      decodeHuffmanBlock(reader, FIXED_TREES.litLen, FIXED_TREES.dist, out);
    } else if (blockType === 2) {
      const dynamic = readDynamicTrees(reader);
      decodeHuffmanBlock(reader, dynamic.litLen, dynamic.dist, out);
    } else {
      throw new Error('检测到保留的无效压缩块类型');
    }
  }
  return new Uint8Array(out);
}

/** 解压 RFC 1950 zlib 数据并校验 Adler-32。@param input zlib 压缩字节。@returns 解压后的明文字节。 */
export function inflateZlib(input: Uint8Array): Uint8Array {
  if (input.length < 6) throw new Error('zlib 数据长度不足');
  const cmf = input[0];
  const flg = input[1];
  if ((cmf & 0x0f) !== 8 || ((cmf << 8) | flg) % 31 !== 0) throw new Error('无效的 zlib 头部校验');
  if ((flg & 0x20) !== 0) throw new Error('不支持带预设字典的 zlib 流');
  const raw = inflateRaw(input.subarray(2, input.length - 4));
  const tail = input.length - 4;
  const expected =
    ((input[tail] << 24) | (input[tail + 1] << 16) | (input[tail + 2] << 8) | input[tail + 3]) >>>
    0;
  if (adler32(raw) !== expected) throw new Error('zlib Adler-32 校验失败');
  return raw;
}
