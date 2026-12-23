/**
 * @file 永久 Tree Shaking 自动化门禁入口：核验子包 sideEffects、源码导入规范与三入口构建产物隔离。
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatKb } from './treeshake/budgets.ts';
import {
  auditBuildManifestTreeshake,
  type ManifestAuditReport,
} from './treeshake/manifest-audit.ts';
import {
  auditPackageSideEffects,
  auditSourceTreeshake,
  type SourceAuditSummary,
  type TreeshakeViolation,
} from './treeshake/source-audit.ts';

/** 全量 Tree Shaking 门禁结果。 */
export interface VerifyTreeshakeResult {
  /** 静态源码审计摘要。 */
  readonly source: SourceAuditSummary;
  /** 构建产物清单审计报告。 */
  readonly manifest: ManifestAuditReport;
  /** 汇总全部违规项。 */
  readonly violations: readonly TreeshakeViolation[];
}

/**
 * 执行完整的 Tree Shaking 三段式门禁校验（sideEffects 声明 + 源码 AST 扫描 + dist 清单隔离与预算）。
 * @param repoDir 仓库根目录绝对路径，缺省基于脚本位置自动定位。
 * @returns 结构化报告与违规汇总。
 */
export function verifyTreeshake(repoDir?: string): VerifyTreeshakeResult {
  const scriptDir = dirname(fileURLToPath(import.meta.url));
  const resolvedRepoDir = resolve(repoDir ?? resolve(scriptDir, '../../..'));
  const distDir = resolve(resolvedRepoDir, 'apps/desktop/dist');

  const sideEffectsViolations = auditPackageSideEffects(resolvedRepoDir);
  const source = auditSourceTreeshake(resolvedRepoDir);
  const manifest = auditBuildManifestTreeshake(distDir);
  const violations: TreeshakeViolation[] = [
    ...sideEffectsViolations,
    ...source.violations,
    ...manifest.violations,
  ];
  return { source, manifest, violations };
}

/**
 * 格式化输出三入口体积、动态分片与最大单包清单。
 * @param result 门禁校验结果。
 */
export function printTreeshakeSummary(result: VerifyTreeshakeResult): void {
  const { source, manifest } = result;
  console.info(
    `[verify:treeshake] 源码扫描：运行态子包 ${source.packageFiles} 文件 + 客户端 ${source.desktopFiles} 文件`,
  );
  console.info(
    `[verify:treeshake] 构建产物：总 JS ${manifest.totalJsFiles} 文件 / ${formatKb(manifest.totalJsBytes)}`,
  );
  for (const item of manifest.entries) {
    console.info(
      `  - ${item.entry.padEnd(15)} 静态 JS ${formatKb(item.staticJsBytes).padStart(8)} | 静态 CSS ${formatKb(item.staticCssBytes).padStart(8)} | 静态分片 ${String(item.staticChunks).padStart(2)} | 直属动态分片 ${String(item.directDynamicImports).padStart(2)}`,
    );
  }
  console.info('[verify:treeshake] 最大单包 Top 5：');
  for (const chunk of manifest.topChunks) {
    console.info(`  - ${chunk.file}: ${formatKb(chunk.bytes)}`);
  }
}

/**
 * 执行完整 Tree Shaking 门禁并输出摘要；存在任意违规时抛出带明细的错误。
 * @param repoDir 仓库根目录绝对路径，缺省基于脚本位置自动定位。
 * @returns 通过门禁的结构化报告。
 */
export function assertTreeshake(repoDir?: string): VerifyTreeshakeResult {
  const result = verifyTreeshake(repoDir);
  printTreeshakeSummary(result);
  if (result.violations.length === 0) {
    console.info('[verify:treeshake] Tree Shaking 门禁通过（0 违规）。');
    return result;
  }
  const details = result.violations
    .map((item) => `  [${item.category}] ${item.target}: ${item.message}`)
    .join('\n');
  throw new Error(
    `[verify:treeshake] Tree Shaking 门禁失败（共 ${result.violations.length} 处违规）：\n${details}`,
  );
}

/** CLI 入口：输出统计摘要并在存在违规时以非零退出码阻断。 */
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    assertTreeshake();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
