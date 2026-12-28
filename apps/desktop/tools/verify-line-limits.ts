/** @file 零第三方依赖的非 TS 维护源码（Rust、Python、PowerShell、CSS）200 行上限单一真源，供前置守卫与 check:static 共用。 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** 维护源码允许的最大非纯注释行数。 */
export const MAX_MAINTAINED_SOURCE_LINES = 200;

/** 单条源码行数超限违规记录。 */
export interface LineLimitViolation {
  /** 相对仓库根目录的文件路径。 */
  readonly file: string;
  /** 实际统计的非纯注释行数（含空行）。 */
  readonly lines: number;
}

/** 判断相对仓库根的 POSIX 路径是否处于自动生成、构建缓存或外部参考豁免目录内。 */
export function isExcludedMaintainedSourcePath(normalizedPath: string): boolean {
  if (
    /(?:^|\/)(?:node_modules|target(?:-[^/]*)?|gen|__pycache__|coverage|dist|\.git|\.ruff_cache|\.asset-cache)\//i.test(
      normalizedPath,
    )
  ) {
    return true;
  }
  return (
    normalizedPath.startsWith('apps/desktop/references/') ||
    normalizedPath.startsWith('apps/desktop/src/shared/catalog/data/')
  );
}

/** 判断相对仓库根路径是否属于需在前置守卫核验 200 行上限的非 TS 维护源码（大小写不敏感，默认全仓覆盖）。 */
export function isGuardedNonTsSourceFile(normalizedPath: string): boolean {
  if (!/\.(?:rs|py|ps1|css)$/i.test(normalizedPath)) return false;
  return !isExcludedMaintainedSourcePath(normalizedPath);
}

/**
 * 统计非 TS 维护源码（`.rs` / `.py` / `.ps1` / `.css`）的非纯注释行数（唯一权威实现）。
 * - `.ps1` 识别 `<# ... #>` 块注释与 `#` 行注释；
 * - `.rs` 识别 `/* ... *\/` 块注释、`//` 行注释，并将外层 `#[...]` 与内层 `#![...]` 属性计为代码；
 * - `.py` 识别 `#` 行注释；`.css` 识别 `/* ... *\/` 块注释。
 * @param source 源文件 UTF-8 文本。
 * @param filePath 文件路径（用于按扩展名精确匹配语言注释语法）。
 * @returns 实际维护行数。
 */
export function countNonTsMaintainedLines(source: string, filePath = ''): number {
  const lower = filePath.toLowerCase();
  const isPs1 = lower.endsWith('.ps1');
  const isRust = lower.endsWith('.rs');
  const isPy = lower.endsWith('.py');
  const hasBlockComment = !isPy;
  const openBlock = isPs1 ? '<#' : '/*';
  const closeBlock = isPs1 ? '#>' : '*/';
  const lines = source.replaceAll('\r\n', '\n').split('\n');
  let blockComment = false;

  return lines.filter((line) => {
    let value = line.trim();
    if (!value) return true;
    if (hasBlockComment && blockComment) {
      const end = value.indexOf(closeBlock);
      if (end < 0) return false;
      blockComment = false;
      value = value.slice(end + 2).trim();
      if (!value) return false;
    }
    if (hasBlockComment && value.startsWith(openBlock)) {
      const end = value.indexOf(closeBlock, 2);
      blockComment = end < 0;
      return end >= 0 && Boolean(value.slice(end + 2).trim());
    }
    if (isRust) {
      return !value.startsWith('//');
    }
    if (isPy || isPs1) {
      return !value.startsWith('#');
    }
    return !value.startsWith('//');
  }).length;
}

/**
 * 审计全仓受管 `.rs` / `.py` / `.ps1` / `.css` 文件的 200 行上限，无需 `pnpm install` 即可在 CI 首阶段拦截超长文件。
 * @param root 仓库根目录绝对路径。
 * @param files 仓库受管文件相对路径列表。
 * @returns 行数超限违规列表。
 */
export function auditNonTsLineLimits(
  root: string,
  files: readonly string[],
): readonly LineLimitViolation[] {
  const violations: LineLimitViolation[] = [];
  for (const rawFile of files) {
    const file = rawFile.replaceAll('\\', '/');
    if (!isGuardedNonTsSourceFile(file)) continue;
    const abs = resolve(root, file);
    if (!existsSync(abs)) continue;
    const count = countNonTsMaintainedLines(readFileSync(abs, 'utf8'), file);
    if (count > MAX_MAINTAINED_SOURCE_LINES) {
      violations.push({ file, lines: count });
    }
  }
  return violations;
}
