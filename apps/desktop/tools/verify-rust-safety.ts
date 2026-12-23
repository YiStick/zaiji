/** @file 静态门禁：校验 Rust 生产代码的 `// SAFETY:` 契约与禁止新增裸 `.unwrap()`，严格零新增回归。 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RUST_SAFETY_BASELINE, type RustSafetyQuota } from './rust-safety-baseline.ts';

/** 单条 Rust 安全违规记录。 */
export interface RustSafetyViolation {
  /** 相对仓库根目录的源码路径。 */
  readonly file: string;
  /** 违规原因。 */
  readonly reason: string;
}

/** 判定路径是否为受检的 Rust 生产源码（跳过独立测试文件与 test_window 辅助）。 */
function isProductionRustSource(normalizedPath: string): boolean {
  const inScope =
    normalizedPath.startsWith('crates/multi-launch/src/') ||
    normalizedPath.startsWith('apps/desktop/src-tauri/src/');
  if (!inScope || !normalizedPath.endsWith('.rs')) return false;
  return !/(?:^|\/|_)tests?\.rs$|_tests?_|test_window|fixture/i.test(normalizedPath);
}

/** 截断文件末尾的 `#[cfg(test)]` 模块与测试辅助段落，只保留生产编译行。 */
export function extractProductionRustLines(source: string): readonly string[] {
  const lines = source.split(/\r?\n/);
  const kept: string[] = [];
  for (const line of lines) {
    if (/^\s*#\[cfg\(test\)\]/.test(line)) break;
    kept.push(line);
  }
  return kept;
}

/** 统计单份生产 Rust 源码中未标注 SAFETY 的 unsafe 块数与裸 `.unwrap()` 数。 */
export function countProductionRustSafetyIssues(source: string): RustSafetyQuota {
  const lines = extractProductionRustLines(source);
  let undocumentedUnsafe = 0;
  let unwrapCalls = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i]!.trim();
    if (trimmed.startsWith('//')) continue;
    const codeOnly = trimmed.replace(/\/\/.*$/, '');
    if (/\bunsafe\s*\{/.test(codeOnly) || /\bunsafe\s+fn\b/.test(codeOnly)) {
      const windowStart = Math.max(0, i - 4);
      const hasSafety = lines
        .slice(windowStart, i + 1)
        .some((prev) => /\/\/\s*SAFETY\s*:/i.test(prev));
      if (!hasSafety) undocumentedUnsafe += 1;
    }
    const unwraps = codeOnly.match(/\.unwrap\(\s*\)/g);
    if (unwraps) unwrapCalls += unwraps.length;
  }
  return { undocumentedUnsafe, unwrapCalls };
}

/**
 * 审计全仓 Rust 生产源码的安全注释与零新增 `.unwrap()` 门禁。
 * @param root 仓库根目录绝对路径。
 * @param files 仓库文件相对路径列表。
 * @param baseline 可选覆盖基线（便于单元测试）。
 * @returns 扫描统计、实际计数与违规列表。
 */
export function auditRustSafety(
  root: string,
  files: readonly string[],
  baseline: Readonly<Record<string, RustSafetyQuota>> = RUST_SAFETY_BASELINE,
): {
  readonly scanned: number;
  readonly counts: Readonly<Record<string, RustSafetyQuota>>;
  readonly violations: readonly RustSafetyViolation[];
} {
  const targets = files
    .map((file) => file.replaceAll('\\', '/'))
    .filter(isProductionRustSource)
    .sort();
  const counts: Record<string, RustSafetyQuota> = {};
  const violations: RustSafetyViolation[] = [];

  for (const file of targets) {
    const abs = resolve(root, file);
    if (!existsSync(abs)) continue;
    const actual = countProductionRustSafetyIssues(readFileSync(abs, 'utf8'));
    if (actual.undocumentedUnsafe > 0 || actual.unwrapCalls > 0) {
      counts[file] = actual;
    }
    const quota = baseline[file] ?? { undocumentedUnsafe: 0, unwrapCalls: 0 };
    if (actual.undocumentedUnsafe > quota.undocumentedUnsafe) {
      violations.push({
        file,
        reason: `新增未标注 \`// SAFETY:\` 的 unsafe 块（当前 ${actual.undocumentedUnsafe}，基线上限 ${quota.undocumentedUnsafe}）。`,
      });
    }
    if (actual.unwrapCalls > quota.unwrapCalls) {
      violations.push({
        file,
        reason: `生产路径新增裸 \`.unwrap()\`（当前 ${actual.unwrapCalls}，基线上限 ${quota.unwrapCalls}）。`,
      });
    }
  }
  return { scanned: targets.length, counts, violations };
}

if (import.meta.main) {
  const root = fileURLToPath(new URL('../../../', import.meta.url));
  const listed = execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
    { cwd: root, encoding: 'utf8', maxBuffer: 8 * 1024 ** 2 },
  );
  const result = auditRustSafety(root, listed.split('\0').filter(Boolean));
  if (process.argv.includes('--print-baseline')) {
    console.info(JSON.stringify(result.counts, null, 2));
    process.exit(0);
  }
  if (result.violations.length > 0) {
    for (const v of result.violations) console.error(`[verify-rust-safety] ${v.file}: ${v.reason}`);
    process.exit(1);
  }
  console.info(
    `[verify-rust-safety] 通过（已扫描 ${result.scanned} 个生产 .rs 文件，0 新增违规）。`,
  );
}
