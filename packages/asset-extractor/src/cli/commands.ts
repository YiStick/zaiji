/** @file 离线提取 CLI 参数解析、快照结构校验与原子快照差集编排。 */
import { existsSync, lstatSync, mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createLogger } from "@zaiji/logger";
import { writeFileAtomically } from "../server/studio-claim-commit.ts";
import {
  diffSnapshotEntries,
  type SnapshotDiffResult,
  type SnapshotEntryRecord,
} from "../shared-schema/extractor-types.ts";

/** 支持的 5 类命令行动作模式。 */
export type ExtractorCliMode =
  "diff" | "extract" | "convert-3d" | "audit" | "help";

/** 解析后的命令行参数契约。 */
export interface ParsedExtractorCliArgs {
  readonly mode: ExtractorCliMode;
  readonly gameDir?: string;
  readonly cacheDir: string;
}

/** 快照指纹允许 64 位十六进制 SHA-256 或超限降级元信息指纹（兼容可选压缩标志后缀）。 */
const SNAPSHOT_FINGERPRINT_RE =
  /^(?:[a-f0-9]{64}|meta:[a-f0-9]{8}:\d+:\d+(?::\d+)?)$/i;

/** 解析命令行传入的动作模式与本机静态包路径（禁止硬编码游戏安装路径，拦截空值与吞噬相邻标志）。 */
export function parseExtractorCliArgs(
  argv: readonly string[],
): ParsedExtractorCliArgs {
  let mode: ExtractorCliMode = "help";
  let gameDir: string | undefined = process.env.YYS_STATIC_GAME_DIR;
  let cacheDir = ".extractor-cache";

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (
      arg === "diff" ||
      arg === "extract" ||
      arg === "convert-3d" ||
      arg === "audit" ||
      arg === "help"
    ) {
      mode = arg;
    } else if (arg === "--game-dir" || arg === "--cache-dir") {
      const nextVal = argv[i + 1];
      if (!nextVal || !nextVal.trim() || nextVal.startsWith("-")) {
        throw new Error(`命令行标志 ${arg} 缺少有效路径值`);
      }
      if (arg === "--game-dir") gameDir = nextVal;
      else cacheDir = nextVal;
      i += 1;
    }
  }
  return { mode, ...(gameDir ? { gameDir } : {}), cacheDir };
}

/** 校验单条反序列化快照记录是否符合契约结构。 */
function isValidSnapshotEntryRecord(raw: unknown): raw is SnapshotEntryRecord {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const r = raw as Record<string, unknown>;
  return (
    typeof r.keyHash === "string" &&
    r.keyHash.trim().length > 0 &&
    typeof r.rawSize === "number" &&
    Number.isInteger(r.rawSize) &&
    r.rawSize >= 0 &&
    typeof r.sha256 === "string" &&
    SNAPSHOT_FINGERPRINT_RE.test(r.sha256)
  );
}

/**
 * 安全读取并过滤校验历史索引快照文件；文件缺失、损坏或结构非法时返回空列表。
 * @param filePath `index-snapshot.json` 绝对或相对路径。
 * @returns 经过元素级校验的快照记录列表。
 */
export function readSnapshotFile(
  filePath: string,
): readonly SnapshotEntryRecord[] {
  if (!existsSync(filePath)) return [];
  try {
    const stat = lstatSync(filePath);
    if (stat.isSymbolicLink() || !stat.isFile()) return [];
    const raw: unknown = JSON.parse(readFileSync(filePath, "utf8"));
    return Array.isArray(raw) ? raw.filter(isValidSnapshotEntryRecord) : [];
  } catch {
    return [];
  }
}

/**
 * 执行静态包快照差集比对并将最新快照原子写入本机 `.extractor-cache`。
 * @param cacheDir 快照缓存目录。
 * @param currentEntries 当前扫描得到的快照条目列表。
 * @param options 可选控制项（默认禁止以空数组覆盖已有非空历史快照）。
 * @returns 差集比对统计结果。
 */
export function executeSnapshotDiffCommand(
  cacheDir: string,
  currentEntries: readonly SnapshotEntryRecord[],
  options?: { readonly allowEmptyOverwrite?: boolean },
): SnapshotDiffResult {
  const logger = createLogger().category("storage");
  const absCache = resolve(cacheDir);
  const existingCache = lstatSync(absCache, { throwIfNoEntry: false });
  if (!existingCache) {
    mkdirSync(absCache, { recursive: true });
  }
  const cacheStat = existingCache ?? lstatSync(absCache);
  if (cacheStat.isSymbolicLink() || !cacheStat.isDirectory()) {
    throw new Error("快照缓存目录不可为符号链接或非目录节点");
  }
  const snapPath = resolve(absCache, "index-snapshot.json");
  const prev = readSnapshotFile(snapPath);
  if (
    currentEntries.length === 0 &&
    prev.length > 0 &&
    !options?.allowEmptyOverwrite
  ) {
    throw new Error("拒绝以空条目列表覆盖非空历史索引快照");
  }
  const diff = diffSnapshotEntries(prev, currentEntries);
  writeFileAtomically(snapPath, JSON.stringify(currentEntries, null, 2));
  logger.info("静态包索引差集比对完成", {
    context: {
      added: diff.added.length,
      changed: diff.changed.length,
      unchanged: diff.unchangedCount,
    },
  });
  return diff;
}
