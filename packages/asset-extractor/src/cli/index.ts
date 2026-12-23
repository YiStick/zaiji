/** @file @zaiji/asset-extractor 开发态 CLI 内部入口（不暴露给运行态子包）。 */
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  executeSnapshotDiffCommand,
  parseExtractorCliArgs,
} from "./commands.ts";
import {
  CONSOLIDATED_EXTRACTOR_PIPELINES,
  auditConsolidatedAssets,
} from "./pipeline-registry.ts";

/** 离线资产提取与认领工作台包稳定标识。 */
export const ASSET_EXTRACTOR_PACKAGE_ID = "@zaiji/asset-extractor" as const;

export {
  executeSnapshotDiffCommand,
  parseExtractorCliArgs,
  type ExtractorCliMode,
  type ParsedExtractorCliArgs,
} from "./commands.ts";
export {
  CONSOLIDATED_EXTRACTOR_PIPELINES,
  auditConsolidatedAssets,
  type AssetCatalogAuditReport,
  type RegisteredAssetPipeline,
} from "./pipeline-registry.ts";

/**
 * 执行离线资产 CLI 命令并输出结构化 JSON 摘要。
 * @param argv 命令行参数切片（不含 node 与脚本路径）。
 * @param writeLine 输出写入回调，默认 console.info。
 */
export function runExtractorCli(
  argv: readonly string[],
  writeLine: (line: string) => void = console.info,
): void {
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
    return;
  }
  if (parsed.mode === "audit") {
    const report = auditConsolidatedAssets(
      parsed.gameDir ?? resolve("packages/game-assets/assets"),
    );
    writeLine(JSON.stringify({ mode: "audit", ...report }));
    return;
  }
  const diff = executeSnapshotDiffCommand(parsed.cacheDir, []);
  writeLine(JSON.stringify({ mode: parsed.mode, ...diff }));
}

/** 当作为 CLI 脚本直接启动时解析参数并输出 JSON 报告。 */
function runCliIfMain(): void {
  const entryArg = process.argv[1];
  if (!entryArg || import.meta.url !== pathToFileURL(entryArg).href) return;
  runExtractorCli(process.argv.slice(2));
}

runCliIfMain();
