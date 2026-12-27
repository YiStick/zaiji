/** @file @zaiji/asset-extractor 开发态 CLI 内部入口（不暴露给运行态子包）。 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { diffSnapshotEntries } from "../shared-schema/extractor-types.ts";
import {
  executeSnapshotDiffCommand,
  parseExtractorCliArgs,
  readSnapshotFile,
} from "./commands.ts";
import { scanGameDirectoryNpkEntries } from "./npk-scanner.ts";
import {
  CONSOLIDATED_EXTRACTOR_PIPELINES,
  auditConsolidatedAssets,
} from "./pipeline-registry.ts";

/** 离线资产提取与认领工作台包稳定标识。 */
export const ASSET_EXTRACTOR_PACKAGE_ID = "@zaiji/asset-extractor" as const;

export {
  executeSnapshotDiffCommand,
  parseExtractorCliArgs,
  readSnapshotFile,
  type ExtractorCliMode,
  type ParsedExtractorCliArgs,
} from "./commands.ts";
export {
  scanGameDirectoryNpkEntries,
  scanNpkFileReadonly,
} from "./npk-scanner.ts";
export {
  CONSOLIDATED_EXTRACTOR_PIPELINES,
  auditConsolidatedAssets,
  type AssetCatalogAuditReport,
  type RegisteredAssetPipeline,
} from "./pipeline-registry.ts";

/**
 * 执行离线资产 CLI 命令并输出结构化 JSON 摘要（绝不用硬编码空数组覆盖历史快照）。
 * @param argv 命令行参数切片（不含 node 与脚本路径）。
 * @param writeLine 输出写入回调，默认 console.info。
 * @returns 进程退出状态码（0 表示成功，非 0 表示参数缺失或子管线未就绪）。
 */
export function runExtractorCli(
  argv: readonly string[],
  writeLine: (line: string) => void = console.info,
): number {
  try {
    const parsed = parseExtractorCliArgs(argv);
    if (parsed.mode === "help") {
      writeLine(
        JSON.stringify({
          package: ASSET_EXTRACTOR_PACKAGE_ID,
          modes: ["diff", "extract", "convert-3d", "audit"],
          pipelines: CONSOLIDATED_EXTRACTOR_PIPELINES.map((p) => p.id),
          cacheDir: parsed.cacheDir,
        }),
      );
      return 0;
    }
    if (parsed.mode === "audit") {
      const report = auditConsolidatedAssets(
        parsed.gameDir ?? resolve("packages/game-assets/assets"),
      );
      writeLine(JSON.stringify({ mode: "audit", ...report }));
      return 0;
    }
    if (parsed.mode === "diff") {
      if (!parsed.gameDir || !existsSync(parsed.gameDir)) {
        writeLine(
          JSON.stringify({
            ok: false,
            mode: "diff",
            code: "MISSING_GAME_DIR",
            error: "未指定有效的 --game-dir 静态包目录，已拒绝覆盖现有快照",
          }),
        );
        return 1;
      }
      const scanned = scanGameDirectoryNpkEntries(parsed.gameDir);
      if (scanned.packageCount === 0 || scanned.entries.length === 0) {
        writeLine(
          JSON.stringify({
            ok: false,
            mode: "diff",
            code:
              scanned.packageCount === 0
                ? "NO_NPK_PACKAGES_FOUND"
                : "EMPTY_NPK_ENTRIES",
            error:
              "目标目录下未发现有效 .npk 静态包条目，已保护现有快照不被清空",
          }),
        );
        return 1;
      }
      const diff = executeSnapshotDiffCommand(parsed.cacheDir, scanned.entries);
      writeLine(
        JSON.stringify({
          ok: true,
          mode: "diff",
          packageCount: scanned.packageCount,
          ...diff,
        }),
      );
      return 0;
    }

    // extract / convert-3d 需配合本地 Studio 人工核验编号归档，仅执行只读预检，绝不清空历史快照。
    let candidateCount = 0;
    if (parsed.gameDir && existsSync(parsed.gameDir)) {
      const scanned = scanGameDirectoryNpkEntries(parsed.gameDir);
      const prev = readSnapshotFile(
        resolve(parsed.cacheDir, "index-snapshot.json"),
      );
      const preview = diffSnapshotEntries(prev, scanned.entries);
      candidateCount = preview.added.length + preview.changed.length;
    }
    writeLine(
      JSON.stringify({
        ok: false,
        mode: parsed.mode,
        code: "PIPELINE_ACTION_NOT_READY",
        candidateCount,
        error:
          "无头物理提取子命令尚未启用自动落盘，请启动 Studio 人工核验游戏编号归档",
      }),
    );
    return 2;
  } catch (err: unknown) {
    writeLine(
      JSON.stringify({
        ok: false,
        code: "RUNTIME_ERROR",
        error: err instanceof Error ? err.message : String(err),
      }),
    );
    return 1;
  }
}

/** 当作为 CLI 脚本直接启动时解析参数并输出 JSON 报告。 */
function runCliIfMain(): void {
  const entryArg = process.argv[1];
  if (!entryArg || import.meta.url !== pathToFileURL(entryArg).href) return;
  process.exitCode = runExtractorCli(process.argv.slice(2));
}

runCliIfMain();
