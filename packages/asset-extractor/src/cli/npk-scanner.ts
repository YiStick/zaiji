/** @file 只读 NeoX `.npk` 静态资源包目录扫描器（对齐 unpacker-rs 64 MiB 索引上限与重叠偏移预算）。 */
import { createHash } from "node:crypto";
import {
  closeSync,
  fstatSync,
  lstatSync,
  openSync,
  readSync,
  readdirSync,
} from "node:fs";
import { relative, resolve, sep } from "node:path";
import type { SnapshotEntryRecord } from "../shared-schema/extractor-types.ts";

/** NXPK 标准四字节文件头魔数。 */
const NXPK_MAGIC = "NXPK";
/** 索引表最大允许字节数（64 MiB）。 */
const MAX_INDEX_TABLE_BYTES = 64 * 1024 * 1024;
/** 单条目允许计算内容哈希的最大压缩字节数（16 MiB）。 */
const MAX_ENTRY_HASH_BYTES = 16 * 1024 * 1024;
/** 单包累计实际读取哈希的绝对硬上限（4 GiB）。 */
const MAX_TOTAL_HASH_HARD_CAP_BYTES = 4 * 1024 * 1024 * 1024;
/** 相同 `(offset, compressedSize)` 区间指纹缓存容量上限。 */
const MAX_RANGE_CACHE_ENTRIES = 250_000;
/** 单条紧凑索引固定步长（28 字节）。 */
const INDEX_STRIDE = 28;

/** 从指定偏移精确读取固定长度切片，读不足预期字节时抛出异常。 */
export function readExactSlice(
  fd: number,
  length: number,
  position: number,
): Buffer {
  const buf = Buffer.alloc(length);
  if (length === 0) return buf;
  const got = readSync(fd, buf, 0, length, position);
  if (got !== length) {
    throw new Error(`静态包读取字节不足：expected=${length}, actual=${got}`);
  }
  return buf;
}

/**
 * 以严格只读文件描述符按需扫描单个 `.npk` 静态包的索引与条目指纹。
 * @param filePath `.npk` 静态包文件路径。
 * @param packagePrefix 可选相对包名前缀，用于多包合并快照键隔离。
 * @returns 静态包快照条目列表。
 */
export function scanNpkFileReadonly(
  filePath: string,
  packagePrefix?: string,
): SnapshotEntryRecord[] {
  const absPath = resolve(filePath);
  const linkStat = lstatSync(absPath);
  if (linkStat.isSymbolicLink() || !linkStat.isFile()) {
    throw new Error(`拒绝扫描符号链接或非普通文件：${absPath}`);
  }

  const fd = openSync(absPath, "r");
  try {
    const fileLen = fstatSync(fd).size;
    if (fileLen < 24) {
      throw new Error("文件长度不足 NXPK 最小头部 24 字节");
    }
    const header = readExactSlice(fd, 24, 0);
    if (header.toString("ascii", 0, 4) !== NXPK_MAGIC) {
      throw new Error("文件魔数不是 NXPK");
    }

    const entryCount = header.readUInt32LE(4);
    const indexOffset = header.readUInt32LE(20);
    const tableBytes = entryCount * INDEX_STRIDE;
    if (tableBytes > MAX_INDEX_TABLE_BYTES) {
      throw new Error("静态包索引表体积超出安全上限（64 MiB）");
    }
    if (indexOffset + tableBytes > fileLen) {
      throw new Error("文件长度不足以容纳声明的索引表");
    }

    const table = readExactSlice(fd, tableBytes, indexOffset);
    const maxBudget = Math.min(fileLen * 2, MAX_TOTAL_HASH_HARD_CAP_BYTES);
    let totalHashed = 0;
    const rangeCache = new Map<string, string>();
    const indexByKey = new Map<string, number>();
    const entries: SnapshotEntryRecord[] = [];

    for (let i = 0; i < entryCount; i += 1) {
      const base = i * INDEX_STRIDE;
      const keyHashNum = table.readUInt32LE(base);
      const offset = table.readUInt32LE(base + 4);
      const compressedSize = table.readUInt32LE(base + 8);
      const rawSize = table.readUInt32LE(base + 12);
      const expectedCrc = table.readUInt32LE(base + 16);
      const compressFlag = table.readUInt16LE(base + 24);
      const metaFallback = `meta:${expectedCrc.toString(16).padStart(8, "0")}:${compressedSize}:${rawSize}:${compressFlag}`;
      const cacheKey = `${offset}:${compressedSize}`;
      const validRange =
        compressedSize > 0 &&
        compressedSize <= MAX_ENTRY_HASH_BYTES &&
        offset + compressedSize <= fileLen;

      let sha256: string;
      const cached = validRange ? rangeCache.get(cacheKey) : undefined;
      if (!validRange) {
        sha256 = metaFallback;
      } else if (cached !== undefined) {
        sha256 = cached;
      } else if (totalHashed + compressedSize <= maxBudget) {
        const chunk = readExactSlice(fd, compressedSize, offset);
        sha256 = createHash("sha256").update(chunk).digest("hex");
        totalHashed += compressedSize;
        if (rangeCache.size < MAX_RANGE_CACHE_ENTRIES) {
          rangeCache.set(cacheKey, sha256);
        }
      } else {
        sha256 = metaFallback;
      }

      const keyHex = keyHashNum.toString(16).padStart(8, "0");
      const keyHash = packagePrefix ? `${packagePrefix}:${keyHex}` : keyHex;
      const record: SnapshotEntryRecord = { keyHash, rawSize, sha256 };
      const prevIdx = indexByKey.get(keyHash);
      if (prevIdx !== undefined) {
        entries[prevIdx] = record;
      } else {
        indexByKey.set(keyHash, entries.length);
        entries.push(record);
      }
    }
    return entries;
  } finally {
    closeSync(fd);
  }
}

/** 递归收集目录下非符号链接的 `.npk` 静态包文件绝对路径（按相对路径字典序稳定排序）。 */
function collectNpkFiles(currentDir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(currentDir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue;
    const full = resolve(currentDir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectNpkFiles(full));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".npk")) {
      out.push(full);
    }
  }
  return out;
}

/**
 * 只读扫描指定游戏资源目录下全部 `.npk` 静态包并汇总快照条目。
 * @param gameDir 本机静态包根目录。
 * @returns 扫描到的 `.npk` 包数量与汇总快照条目列表。
 */
export function scanGameDirectoryNpkEntries(gameDir: string): {
  readonly packageCount: number;
  readonly entries: readonly SnapshotEntryRecord[];
} {
  const absRoot = resolve(gameDir);
  const rootStat = lstatSync(absRoot, { throwIfNoEntry: false });
  if (!rootStat || rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
    return { packageCount: 0, entries: [] };
  }
  const files = collectNpkFiles(absRoot).sort();
  const entries: SnapshotEntryRecord[] = [];
  for (const file of files) {
    const relPkg = relative(absRoot, file).replaceAll(sep, "/");
    entries.push(...scanNpkFileReadonly(file, relPkg));
  }
  return { packageCount: files.length, entries };
}
