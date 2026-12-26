/** @file 使用 Node.js 内置 zlib 实现零依赖标准 ZIP 打包器，严格校验相对路径段、唯一性与 ZIP32 边界。 */
import { deflateRawSync } from 'node:zlib';

/** 待写入压缩包的单个文件条目。 */
export interface ZipEntryInput {
  /** 压缩包内使用正斜杠分隔的相对路径，禁止前导斜杠、盘符或上级目录段。 */
  name: string;
  /** 文件原始字节内容。 */
  data: Buffer;
}

const MAX_UINT16 = 0xffff;
const MAX_UINT32 = 0xffffffff;
const WINDOWS_RESERVED_SEGMENT_RE = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?$/i;

/** 预先生成的 IEEE 802.3 CRC-32 查找表。 */
const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let crc = i;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc & 1) !== 0 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    }
    table[i] = crc >>> 0;
  }
  return table;
})();

/**
 * 计算缓冲区内容的标准 CRC-32 校验值。
 * @param data 原始字节缓冲区。
 * @returns 无符号 32 位 CRC-32 数值。
 */
export function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = crcTable[(crc ^ data[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** 判断字符串是否含有 ASCII 控制字符（0x00–0x1F 或 0x7F）。 */
function hasAsciiControlChar(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/** 严格规范化并校验单条 ZIP 条目相对路径（允许合法双点文件名如 `a..b.png`，拦截 `/` 前缀、`..` 段与盘符）。 */
function validateZipEntryPath(rawName: string): string {
  if (
    !rawName ||
    rawName.startsWith('/') ||
    rawName.startsWith('\\') ||
    rawName.endsWith('/') ||
    rawName.endsWith('\\') ||
    rawName.includes(':') ||
    hasAsciiControlChar(rawName)
  ) {
    throw new Error(`非法 ZIP 相对路径：${rawName}`);
  }
  const normalized = rawName.replace(/\\/g, '/');
  const segments = normalized.split('/');
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..' || WINDOWS_RESERVED_SEGMENT_RE.test(seg)) {
      throw new Error(`非法 ZIP 路径段：${rawName}`);
    }
  }
  return normalized;
}

/**
 * 将多个文件打包为兼容 Rust `zip` 与标准解压工具的 PKZIP 2.0 缓冲区。
 * @param entries 按相对路径排序的待写入条目数组。
 * @returns 完整 ZIP 文件字节缓冲区。
 */
export function buildZipBuffer(entries: readonly ZipEntryInput[]): Buffer {
  if (entries.length > MAX_UINT16) {
    throw new Error(`ZIP 条目总数超出 ZIP32 上限（${entries.length} > ${MAX_UINT16}）。`);
  }
  const localChunks: Buffer[] = [];
  const centralChunks: Buffer[] = [];
  const seenLowerNames = new Set<string>();
  let offset = 0;

  for (const entry of entries) {
    const normalized = validateZipEntryPath(entry.name);
    const lowerKey = normalized.toLowerCase();
    if (seenLowerNames.has(lowerKey)) {
      throw new Error(`ZIP 存在重复条目路径：${normalized}`);
    }
    seenLowerNames.add(lowerKey);

    const nameBytes = Buffer.from(normalized, 'utf8');
    if (nameBytes.length > MAX_UINT16) {
      throw new Error(`ZIP 条目名 UTF-8 字节过长：${normalized}`);
    }
    if (entry.data.length > MAX_UINT32) {
      throw new Error(`单文件体积超出 ZIP32 4 GiB 上限：${normalized}`);
    }

    const checksum = crc32(entry.data);
    const deflated = deflateRawSync(entry.data, { level: 6 });
    const useDeflate = deflated.length < entry.data.length;
    const body = useDeflate ? deflated : entry.data;
    const method = useDeflate ? 8 : 0;

    if (offset > MAX_UINT32) {
      throw new Error('ZIP 本地记录偏移超出 ZIP32 4 GiB 上限。');
    }

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(body.length, 18);
    localHeader.writeUInt32LE(entry.data.length, 22);
    localHeader.writeUInt16LE(nameBytes.length, 26);
    localHeader.writeUInt16LE(0, 28);
    localChunks.push(localHeader, nameBytes, body);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(body.length, 20);
    centralHeader.writeUInt32LE(entry.data.length, 24);
    centralHeader.writeUInt16LE(nameBytes.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    centralChunks.push(centralHeader, nameBytes);

    offset += localHeader.length + nameBytes.length + body.length;
  }

  const centralDirectory = Buffer.concat(centralChunks);
  if (offset > MAX_UINT32 || centralDirectory.length > MAX_UINT32) {
    throw new Error('ZIP 中央目录偏移或大小超出 ZIP32 4 GiB 上限。');
  }
  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0);
  endRecord.writeUInt16LE(0, 4);
  endRecord.writeUInt16LE(0, 6);
  endRecord.writeUInt16LE(entries.length, 8);
  endRecord.writeUInt16LE(entries.length, 10);
  endRecord.writeUInt32LE(centralDirectory.length, 12);
  endRecord.writeUInt32LE(offset, 16);
  endRecord.writeUInt16LE(0, 20);

  return Buffer.concat([...localChunks, centralDirectory, endRecord]);
}
