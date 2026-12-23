/** @file 离线提取 CLI 参数解析与无头批处理命令编排。 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createLogger } from "@zaiji/logger";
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

/** 解析命令行传入的动作模式与本机静态包路径（禁止硬编码游戏安装路径）。 */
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
    } else if (arg === "--game-dir" && argv[i + 1]) {
      gameDir = argv[i + 1];
      i += 1;
    } else if (arg === "--cache-dir" && argv[i + 1]) {
      cacheDir = argv[i + 1]!;
      i += 1;
    }
  }
  return { mode, ...(gameDir ? { gameDir } : {}), cacheDir };
}

function readSnapshotFile(filePath: string): readonly SnapshotEntryRecord[] {
  if (!existsSync(filePath)) return [];
  const raw: unknown = JSON.parse(readFileSync(filePath, "utf8"));
  return Array.isArray(raw) ? (raw as SnapshotEntryRecord[]) : [];
}

/** 执行静态包快照差集比对并将最新快照写入本机 .extractor-cache。 */
export function executeSnapshotDiffCommand(
  cacheDir: string,
  currentEntries: readonly SnapshotEntryRecord[],
): SnapshotDiffResult {
  const logger = createLogger().category("storage");
  const absCache = resolve(cacheDir);
  mkdirSync(absCache, { recursive: true });
  const snapPath = resolve(absCache, "index-snapshot.json");
  const prev = readSnapshotFile(snapPath);
  const diff = diffSnapshotEntries(prev, currentEntries);
  writeFileSync(snapPath, JSON.stringify(currentEntries, null, 2), "utf8");
  logger.info("静态包索引差集比对完成", {
    context: {
      added: diff.added.length,
      changed: diff.changed.length,
      unchanged: diff.unchangedCount,
    },
  });
  return diff;
}
