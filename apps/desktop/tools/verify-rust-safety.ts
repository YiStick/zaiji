/** @file 静态门禁：校验全仓 Rust 生产代码的 `// SAFETY:` / `# Safety` 契约与禁止新增裸 `.unwrap()`。 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanProductionRustLines } from './rust-production-scanner.ts';
import { RUST_SAFETY_BASELINE, type RustSafetyQuota } from './rust-safety-baseline.ts';
import { auditTauriStaticGuards } from './verify-tauri-guards.ts';
import {
  DEFAULT_TAURI_GUARDS_BASELINE,
  type TauriGuardsBaseline,
} from './verify-tauri-guards-baseline.ts';

/** 单条 Rust 安全违规记录。 */
export interface RustSafetyViolation {
  /** 相对仓库根目录的源码路径。 */
  readonly file: string;
  /** 违规原因。 */
  readonly reason: string;
}

/** 匹配 unsafe 函数定义（`fn <ident>`）、extern 块（`extern {`）、impl 或 trait 声明（天然排除 `fn(...)` 函数指针类型）。 */
const UNSAFE_ITEM_DECL_RE =
  /\bunsafe\s+(?:(?:extern\s+)?fn\s+[A-Za-z_]|extern\s*\{|impl\b|trait\b)/;

/** 判定路径是否为受检的 Rust 生产源码（覆盖多开核心库、Tauri 原生壳与随包交付的 live-reader）。 */
export function isProductionRustSource(normalizedPath: string): boolean {
  if (!normalizedPath.endsWith('.rs')) return false;
  const inScope =
    normalizedPath.startsWith('crates/multi-launch/src/') ||
    normalizedPath.startsWith('apps/desktop/src-tauri/src/') ||
    (normalizedPath.startsWith('crates/live-reader/') &&
      !normalizedPath.startsWith('crates/live-reader/tests/') &&
      !normalizedPath.startsWith('crates/live-reader/mock/'));
  if (!inScope) return false;
  return !/(?:^|\/|[_-])tests?\.rs$|_tests?_|test_window|fixture/i.test(normalizedPath);
}

/** 提取非 `#[cfg(test)]` 的生产编译源码行（保留完整词法跳过能力，绝不因顶部测试导入截断后续代码）。 */
export function extractProductionRustLines(source: string): readonly string[] {
  return scanProductionRustLines(source).map((item) => item.raw);
}

/** 判断指定 1-based 行号上方邻近注释窗口内是否声明了 `// SAFETY:` 或 `/// # Safety` 契约。 */
function hasNearbySafetyDoc(rawLines: readonly string[], lineNo: number): boolean {
  const endIdx = lineNo - 1;
  const startIdx = Math.max(0, endIdx - 6);
  return rawLines
    .slice(startIdx, endIdx + 1)
    .some((prev) => /\/\/\s*SAFETY\s*:|\/\/\/\s*#\s*Safety\b/i.test(prev));
}

/** 统计单份生产 Rust 源码中未标注 SAFETY 的 unsafe 块/声明数与裸 `.unwrap()` 数。 */
export function countProductionRustSafetyIssues(source: string): RustSafetyQuota {
  const rawLines = source.split(/\r?\n/);
  const prodLines = scanProductionRustLines(source);
  let undocumentedUnsafe = 0;
  let unwrapCalls = 0;

  for (let idx = 0; idx < prodLines.length; idx += 1) {
    const { lineNo, code } = prodLines[idx]!;
    if (!code) continue;
    const nextCode = prodLines[idx + 1]?.code ?? '';
    const hasInlineUnsafeBlock = /\bunsafe\s*\{/.test(code);
    const hasSplitLineUnsafeBlock = /\bunsafe$/.test(code) && nextCode.startsWith('{');
    const hasUnsafeItemDecl = UNSAFE_ITEM_DECL_RE.test(code);

    if (hasInlineUnsafeBlock || hasSplitLineUnsafeBlock || hasUnsafeItemDecl) {
      if (!hasNearbySafetyDoc(rawLines, lineNo)) {
        undocumentedUnsafe += 1;
      }
    }
    const unwraps = code.match(/\.unwrap\(\s*\)/g);
    if (unwraps) unwrapCalls += unwraps.length;
  }
  return { undocumentedUnsafe, unwrapCalls };
}

/**
 * 审计全仓 Rust 生产源码的安全注释、零新增 `.unwrap()` 与 Tauri 宿主三大物理护栏门禁。
 * @param root 仓库根目录绝对路径。
 * @param files 仓库文件相对路径列表。
 * @param baseline 可选覆盖安全基线（便于单元测试）。
 * @param tauriGuardsBaseline 可选覆盖 Tauri 宿主静态护栏基线（便于单元测试）。
 * @returns 扫描统计、实际计数与违规列表。
 */
export function auditRustSafety(
  root: string,
  files: readonly string[],
  baseline: Readonly<Record<string, RustSafetyQuota>> = RUST_SAFETY_BASELINE,
  tauriGuardsBaseline: TauriGuardsBaseline = DEFAULT_TAURI_GUARDS_BASELINE,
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
        reason: `新增未标注 \`// SAFETY:\` 的 unsafe 块或声明（当前 ${actual.undocumentedUnsafe}，基线上限 ${quota.undocumentedUnsafe}）。`,
      });
    }
    if (actual.unwrapCalls > quota.unwrapCalls) {
      violations.push({
        file,
        reason: `生产路径新增裸 \`.unwrap()\`（当前 ${actual.unwrapCalls}，基线上限 ${quota.unwrapCalls}）。`,
      });
    }
  }
  violations.push(...auditTauriStaticGuards(root, targets, tauriGuardsBaseline));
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
