/**
 * @file Tree Shaking 产物防回退体积预算与字节格式化纯函数。
 */
import type { TreeshakeViolation } from './source-audit.ts';

/** 单个入口的静态与动态依赖指标。 */
export interface EntryBundleMetrics {
  /** HTML 入口路径（index.html / pet.html / pet-fengmo.html）。 */
  readonly entry: string;
  /** 入口首屏静态分片数。 */
  readonly staticChunks: number;
  /** 入口首屏静态 JS 总字节数（去重）。 */
  readonly staticJsBytes: number;
  /** 入口首屏静态 CSS 总字节数（去重）。 */
  readonly staticCssBytes: number;
  /** 入口直属动态分片数。 */
  readonly directDynamicImports: number;
  /** 入口全图谱（静态+动态）可达模块数。 */
  readonly totalReachableChunks: number;
}

/** 单分片文件体积记录。 */
export interface ChunkSizeRecord {
  /** 相对 dist 目录的 POSIX 文件路径。 */
  readonly file: string;
  /** 文件字节数。 */
  readonly bytes: number;
}

/** 防回退体积预算上限（字节，1024 B = 1 KB，留 ~6%–10% 合理演进余量且严防摇树回退）。 */
export const TREESHAKE_BUDGET_BYTES = {
  /** 适配全图冷转码基准（465.4 KB）并保留 ~6.4% 演进余量，仍严防重型页误入首屏。 */
  indexStaticJs: 495 * 1024,
  indexStaticCss: 128 * 1024,
  petStaticJs: 515 * 1024,
  petStaticCss: 25 * 1024,
  petFengmoStaticJs: 460 * 1024,
  petFengmoStaticCss: 35 * 1024,
  clientLoggerChunk: 300 * 1024,
  maxSingleJsChunk: 620 * 1024,
} as const;

/**
 * 格式化字节数为带一位小数的 KB 字符串。
 * @param bytes 字节数。
 * @returns KB 文本。
 */
export function formatKb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

/** 单条预算比较辅助函数。 */
function pushIfExceeded(
  violations: TreeshakeViolation[],
  target: string,
  actual: number,
  limit: number,
  label: string,
): void {
  if (actual > limit) {
    violations.push({
      category: 'size-budget',
      target,
      message: `${label} 为 ${formatKb(actual)}，超出防回退上限 ${formatKb(limit)}`,
    });
  }
}

/**
 * 校验三入口静态 JS/CSS、共享基础包 client-logger 及最大单包是否超出防回退预算上限。
 * @param entries 按 index / pet / pet-fengmo 顺序排列的入口指标。
 * @param allJsChunks 按字节降序排列的全部 JS 分片记录。
 * @returns 检出的预算超限违规列表。
 */
export function auditSizeBudgets(
  entries: readonly EntryBundleMetrics[],
  allJsChunks: readonly ChunkSizeRecord[],
): TreeshakeViolation[] {
  const violations: TreeshakeViolation[] = [];
  const byEntry = new Map(entries.map((item) => [item.entry, item]));
  const main = byEntry.get('index.html');
  const pet = byEntry.get('pet.html');
  const fengmo = byEntry.get('pet-fengmo.html');

  if (main) {
    pushIfExceeded(
      violations,
      'index.html',
      main.staticJsBytes,
      TREESHAKE_BUDGET_BYTES.indexStaticJs,
      '主窗首屏静态 JS',
    );
    pushIfExceeded(
      violations,
      'index.html',
      main.staticCssBytes,
      TREESHAKE_BUDGET_BYTES.indexStaticCss,
      '主窗首屏静态 CSS',
    );
  }
  if (pet) {
    pushIfExceeded(
      violations,
      'pet.html',
      pet.staticJsBytes,
      TREESHAKE_BUDGET_BYTES.petStaticJs,
      '桌宠首屏静态 JS',
    );
    pushIfExceeded(
      violations,
      'pet.html',
      pet.staticCssBytes,
      TREESHAKE_BUDGET_BYTES.petStaticCss,
      '桌宠首屏静态 CSS',
    );
  }
  if (fengmo) {
    pushIfExceeded(
      violations,
      'pet-fengmo.html',
      fengmo.staticJsBytes,
      TREESHAKE_BUDGET_BYTES.petFengmoStaticJs,
      '逢魔浮窗首屏静态 JS',
    );
    pushIfExceeded(
      violations,
      'pet-fengmo.html',
      fengmo.staticCssBytes,
      TREESHAKE_BUDGET_BYTES.petFengmoStaticCss,
      '逢魔浮窗首屏静态 CSS',
    );
  }
  const clientLogger = allJsChunks.find((item) => item.file.includes('/client-logger-'));
  if (clientLogger) {
    pushIfExceeded(
      violations,
      clientLogger.file,
      clientLogger.bytes,
      TREESHAKE_BUDGET_BYTES.clientLoggerChunk,
      '共享基础包 client-logger',
    );
  }
  if (allJsChunks[0]) {
    pushIfExceeded(
      violations,
      allJsChunks[0].file,
      allJsChunks[0].bytes,
      TREESHAKE_BUDGET_BYTES.maxSingleJsChunk,
      `最大单包 ${allJsChunks[0].file}`,
    );
  }
  return violations;
}
